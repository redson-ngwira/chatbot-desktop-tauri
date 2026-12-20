//! `GatewayConversationClient` agent-turn round implementation.

use super::*;

impl GatewayConversationClient {
    async fn resolve_agent_model(&mut self, cookie: &reqwest::header::HeaderValue) -> Option<String> {
        if let Some(model) = self.model.clone().or_else(|| self.resolved_model.clone()) {
            return Some(model);
        }
        let response = self.agent_http.get(format!("{}/api/session", self.backend))
            .header(reqwest::header::COOKIE, cookie.clone()).send().await.ok()?;
        if !response.status().is_success() {
            return None;
        }
        let bytes = read_bounded_body(response, MAX_FRAME_BYTES + 1).await.ok()?;
        if bytes.len() > MAX_FRAME_BYTES {
            return None;
        }
        let session: Value = serde_json::from_slice(&bytes).ok()?;
        self.resolved_model = crate::agent::sessions::models_from_session_value(&session)
            .into_iter().find(|model| model.unavailable.is_none()).map(|model| model.id);
        self.resolved_model.clone()
    }

    /// One signed-in agent-turn round. Any backend rejection
    /// (including HTTP 400 transcript validation) surfaces as the
    /// model's error string — the turn loop records it as a model
    /// error row. There is deliberately no ephemeral/conversation
    /// fallback here (that path cannot run tools) and no retry
    /// beyond bounded retries for transient failures and short throttling.
    pub(crate) async fn agent_turn_round(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        cookie: &reqwest::header::HeaderValue,
        on_delta: &mut dyn FnMut(String),
        on_reasoning: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        let model = self.resolve_agent_model(cookie).await
            .ok_or("No configured coding model is available. Sign in or choose a model.")?;
        let create_directory = tools.iter().any(|tool| tool.name == "create_directory");
        let read_only = !tools.iter().any(|tool| tool.name == "edit_file");
        let worktree_worker = self.mode == redchats_agent_core::session::TurnMode::WorktreeWorker;
        let delegation = tools.iter().any(|tool| tool.name == "task");
        let preview_inspection = tools.iter().any(|tool| tool.name == "inspect_browser_preview");
        let preview_interaction = tools.iter().any(|tool| tool.name == "interact_with_browser_preview");
        let dev_server = tools.iter().any(|tool| tool.name == "start_dev_server");
        let project_context = self.project_context.as_deref();
        let model_budget = self.model_input_limits.transcript_budget(&model, project_context.map_or(0, ProjectContext::input_bytes));
        let (body, compaction) = agent_turn_request(&model, history, create_directory, project_context, model_budget)
            .map_err(|error| format!("gateway agent turn error: {error}"))?;
        if compaction != ContextCompaction::default()
            && let Some(observe) = self.context_observer.as_mut()
        {
            observe(compaction);
        }
        let url = format!("{}/api/agent/turn", self.backend);
        let mut attempt = 0u32;
        let mut retried_throttle = false;
        loop {
            attempt += 1;
            let mut request = self
                .agent_http
                .post(&url)
                .header(reqwest::header::COOKIE, cookie.clone())
                .header(reqwest::header::ACCEPT, MEDIA_TYPE)
                .header("X-Redchats-Desktop-Web-Fetch", if tools.iter().any(|tool| tool.name == "web_fetch") { "review" } else { "off" })
                .json(&body);
            if read_only {
                request = request.header("X-Redchats-Desktop-Tool-Mode", "read-only");
            }
            if worktree_worker {
                request = request.header("X-Redchats-Desktop-Tool-Mode", "worktree");
            }
            if delegation {
                let mode = if self.mode == redchats_agent_core::session::TurnMode::Multitask { "worktrees" } else { "1" };
                request = request.header("X-Redchats-Desktop-Delegation", mode);
            }
            if preview_interaction {
                request = request.header("X-Redchats-Desktop-Preview", "interact");
            } else if preview_inspection {
                request = request.header("X-Redchats-Desktop-Preview", "1");
            }
            if dev_server {
                request = request.header("X-Redchats-Desktop-Dev-Server", "1");
            }
            let response = match request.send().await {
                Ok(response) => response,
                Err(error) => {
                    // Nothing consumed yet: retry connection-level
                    // failures on the cold-start backoff schedule.
                    if let Some(delay) = super::super::helpers::retry_backoff(attempt) {
                        tokio::time::sleep(delay).await;
                        continue;
                    }
                    if error.is_connect() || error.is_timeout() {
                        return Err(format!(
                            "gateway agent turn failed: could not reach the agent server after retries. Check your connection, then send again."
                        ));
                    }
                    return Err(format!(
                        "gateway agent turn request failed: {}",
                        super::super::helpers::friendly_transport_error(&error)
                    ));
                }
            };
            let status = response.status();
            let is_stream = response.headers().get(reqwest::header::CONTENT_TYPE)
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.split(';').next())
                .is_some_and(|value| value.trim().eq_ignore_ascii_case(MEDIA_TYPE));
            if !status.is_success() {
                if status == reqwest::StatusCode::TOO_MANY_REQUESTS && !retried_throttle
                    && let Some(seconds) = response.headers().get(reqwest::header::RETRY_AFTER)
                        .and_then(|value| value.to_str().ok())
                        .and_then(|value| value.parse::<u64>().ok())
                        .filter(|seconds| (1..=60).contains(seconds))
                {
                    retried_throttle = true;
                    drop(response);
                    tokio::time::sleep(Duration::from_secs(seconds)).await;
                    continue;
                }
                if status != reqwest::StatusCode::TOO_MANY_REQUESTS
                    && (retryable(status) || status == reqwest::StatusCode::CONFLICT)
                    && let Some(delay) = super::super::helpers::retry_backoff(attempt)
                {
                    tokio::time::sleep(delay).await;
                    continue;
                }
                let bytes = read_bounded_body(response, 8_192).await.unwrap_or_default();
                let value: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
                let detail = error_detail(&value, &String::from_utf8_lossy(&bytes));
                return Err(format!(
                    "gateway agent turn failed: HTTP {status}: {detail}"
                ));
            }
            if is_stream {
                // Once the server starts a stream, never replay the round.
                return read_turn_stream(response, on_delta, on_reasoning).await;
            }
            let bytes = read_bounded_body(response, MAX_FRAME_BYTES + 1).await
                .map_err(|error| format!("gateway agent turn reply read failed: {error}"))?;
            if bytes.len() > MAX_FRAME_BYTES {
                return Err("The Agent response exceeded the frame size limit.".to_owned());
            }
            let value: Value = serde_json::from_slice(&bytes)
                .map_err(|error| format!("gateway agent turn error: reply is not JSON: {error}"))?;
            let reply = parse_agent_turn_response(&value)?;
            // Non-streaming reply: the tap pattern emits the whole
            // content as a single delta, exactly as the
            // conversation JSON path does. Honest, not fake-live.
            if !reply.text.is_empty() {
                on_delta(reply.text.clone());
            }
            if !reply.reasoning.is_empty() {
                on_reasoning(reply.reasoning.clone());
            }
            return Ok(reply);
        }
    }
}
