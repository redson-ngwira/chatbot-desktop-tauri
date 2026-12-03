use std::{sync::Mutex, time::Duration};

use reqwest::Url;
use serde::{Deserialize, Serialize};
use tauri::WebviewWindow;
use tokio::{sync::oneshot, time::timeout};

use super::address;

const MAX_RESULT_BYTES: usize = 16_384;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageReport {
    origin: String,
    path: String,
    width: u32,
    height: u32,
    document_width: u32,
    document_height: u32,
    pixel_ratio: f64,
    scanned: u16,
    truncated: bool,
    overflow: Vec<Overflow>,
    dom_ready_ms: Option<u32>,
    load_ms: Option<u32>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Overflow {
    tag: String,
    left: i32,
    right: i32,
}

pub(super) async fn capture(window: &WebviewWindow, origin: &str) -> Result<PageReport, String> {
    let before = current_url(window, origin)?;
    let (sender, receiver) = oneshot::channel();
    let sender = Mutex::new(Some(sender));
    window
        .eval_with_callback(include_str!("inspect.js"), move |result| {
            if let Ok(mut pending) = sender.lock()
                && let Some(sender) = pending.take()
            {
                let _ = sender.send((result.len() <= MAX_RESULT_BYTES).then_some(result));
            }
        })
        .map_err(|_| "The preview window is unavailable.")?;

    let result = timeout(Duration::from_secs(4), receiver)
        .await
        .map_err(|_| "The preview did not respond. Try again after the page loads.")?
        .map_err(|_| "The preview window is unavailable.")?
        .ok_or("The page report exceeded its size limit.")?;
    let report: PageReport =
        serde_json::from_str(&result).map_err(|_| "The page did not return a layout report.")?;

    if before != current_url(window, origin)?
        || report.origin != origin
        || report.path != before.path()
    {
        return Err("The page changed during inspection. Inspect the current page again.".into());
    }

    if report.scanned > 750
        || report.overflow.len() > 12
        || !report.pixel_ratio.is_finite()
        || report.pixel_ratio <= 0.0
        || report.overflow.iter().any(|item| {
            item.tag.is_empty()
                || item.tag.len() > 64
                || item.tag.chars().any(char::is_control)
                || item.left > item.right
        })
    {
        return Err("The preview returned an invalid layout report.".into());
    }

    Ok(report)
}

fn current_url(window: &WebviewWindow, origin: &str) -> Result<Url, String> {
    let url = window
        .url()
        .map_err(|_| "The preview window is unavailable.")?;
    if !address::local(&url) || url.origin().ascii_serialization() != origin {
        return Err("Wait for the local development page to load before inspecting it.".into());
    }
    Ok(url)
}
