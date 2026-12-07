use std::{
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use base64::Engine;
use futures_util::StreamExt;
use tauri::ipc::Channel;

use super::error_classify::{self, ClassifiedError};
use super::events::ApiEvent;
use super::headers;
use crate::cookies::{self, CookieJar};

/// Send one request and stream the response body to the webview.
pub(crate) async fn stream(
    request: reqwest::RequestBuilder,
    jar: CookieJar,
    cookie_file: PathBuf,
    channel: Channel<ApiEvent>,
    cancelled: Arc<AtomicBool>,
) {
    if cancelled.load(Ordering::Relaxed) {
        return;
    }
    let response = match request.send().await {
        Ok(response) => response,
        Err(error) => {
            let classified =
                error_classify::from_reqwest_send(&error, cancelled.load(Ordering::Relaxed));
            let _ = channel.send(error_event(
                &classified,
                format!("The Redchats API could not be reached: {error}"),
            ));
            return;
        }
    };
    let status = response.status();
    let status_text = status.canonical_reason().unwrap_or("").to_string();
    let forwarded = headers::response_headers(response.headers());
    cookies::apply(&jar, response.headers()).await;
    cookies::save(&jar, &cookie_file).await;
    let _ = channel.send(ApiEvent::Status {
        status: status.as_u16(),
        status_text,
        headers: forwarded,
    });

    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        match chunk {
            Ok(bytes) => {
                let data = base64::engine::general_purpose::STANDARD.encode(&bytes);
                if channel.send(ApiEvent::Chunk { data }).is_err() {
                    break;
                }
            }
            Err(error) => {
                let classified = error_classify::from_reqwest_stream(
                    &error,
                    cancelled.load(Ordering::Relaxed),
                );
                let _ = channel.send(error_event(&classified, error.to_string()));
                return;
            }
        }
    }
    let _ = channel.send(ApiEvent::End);
}

/// Build the typed wire error (E1): classified code/phase, prose kept
/// for compat but capped at 2 KiB. HTTP status failures are NOT emitted
/// here -- every response still travels as `Status` so existing
/// Chat/Work callers keep their `Response` handling; TS classifies the
/// status it received (see `classifyResponseFailure` in `retry.ts`).
fn error_event(classified: &ClassifiedError, message: String) -> ApiEvent {
    ApiEvent::Error {
        code: classified.code.as_str(),
        message: error_classify::cap_message(message),
        phase: classified.phase.as_str(),
        status: classified.status,
        retry_after_ms: classified.retry_after_ms,
    }
}
