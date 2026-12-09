//! thread_processor — `thread/list`, `thread/create`, `thread/messages`
//! over the [`SessionService`].
//!
//! Payloads: list is `{"threads": [SessionItem...]}`, create (from an
//! optional string `title` param, blank/missing falls back inside the
//! engine) is `{"thread": SessionItem}`, messages is
//! `{"messages": [Message...]}` for the thread named by the required
//! string param `threadId`. A missing/non-string `threadId` is
//! [`ERROR_INVALID_PARAMS`]; a well-formed but unknown id is
//! [`ERROR_THREAD_NOT_FOUND`] (the engine's `messages()` alone would
//! return empty for both, so existence is checked here).

use redchats_agent_core::session::SessionService;
use redchats_host_protocol::{ERROR_INVALID_PARAMS, ERROR_THREAD_NOT_FOUND, RpcError};
use serde_json::{Value, json};

/// `thread/list` result: `{"threads": [...]}` (newest-first).
pub fn list_result(service: &SessionService) -> Value {
    json!({"threads": service.list()})
}

/// `thread/create` result: `{"thread": {...}}` for the new thread.
/// An optional string `root` param binds the thread to a workspace
/// folder (sidebar grouping); absent/blank stays rootless. Folder
/// existence is the caller's concern on this surface (the desktop
/// host validates via `validate_root_dir` before binding).
pub fn create_result(service: &mut SessionService, params: &Value) -> Value {
    let title = params.get("title").and_then(Value::as_str).unwrap_or("");
    let root = params
        .get("root")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let thread = service.create(title, "now", root);
    json!({"thread": thread})
}

/// `thread/messages` result: `{"messages": [...]}` for `threadId`.
///
/// # Errors
/// [`ERROR_INVALID_PARAMS`] when `threadId` is missing or not a
/// string; [`ERROR_THREAD_NOT_FOUND`] when no such thread exists.
pub fn messages_result(service: &SessionService, params: &Value) -> Result<Value, RpcError> {
    let thread_id = params
        .get("threadId")
        .and_then(Value::as_str)
        .ok_or_else(|| RpcError::new(ERROR_INVALID_PARAMS, "missing required param: threadId"))?;
    if service.engine().get(thread_id).is_none() {
        return Err(RpcError::new(
            ERROR_THREAD_NOT_FOUND,
            format!("thread not found: {thread_id}"),
        ));
    }
    Ok(json!({"messages": service.messages(thread_id)}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_then_list_then_messages() {
        let mut service = SessionService::new();
        let created = create_result(&mut service, &json!({"title": "Alpha"}));
        let id = created["thread"]["id"].as_str().unwrap().to_owned();
        assert_eq!(created["thread"]["title"], "Alpha");

        let listed = list_result(&service);
        assert_eq!(listed["threads"].as_array().unwrap().len(), 1);
        assert_eq!(listed["threads"][0]["id"], id);

        let messages = messages_result(&service, &json!({"threadId": id})).unwrap();
        assert_eq!(messages, json!({"messages": []}));
    }

    #[test]
    fn messages_param_and_existence_errors() {
        let service = SessionService::new();
        let missing = messages_result(&service, &json!({})).unwrap_err();
        assert_eq!(missing.code, ERROR_INVALID_PARAMS);

        let wrong_type = messages_result(&service, &json!({"threadId": 7})).unwrap_err();
        assert_eq!(wrong_type.code, ERROR_INVALID_PARAMS);

        let unknown = messages_result(&service, &json!({"threadId": "nope"})).unwrap_err();
        assert_eq!(unknown.code, ERROR_THREAD_NOT_FOUND);
    }
}
