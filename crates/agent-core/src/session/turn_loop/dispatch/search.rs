use std::fmt::Write;

use redchats_code_search::{IncludeFilter, LimitReason, SearchMode, SearchOutcome};
use serde_json::Value;

use super::{DispatchOutcome, ToolHandlers, TurnCancel};

pub(super) fn dispatch(
    handlers: &ToolHandlers,
    query: &str,
    scope: Option<&str>,
    args: &Value,
    cancel: &TurnCancel,
) -> DispatchOutcome {
    let mode = match args.get("mode").and_then(Value::as_str) {
        None | Some("literal") => SearchMode::Literal,
        Some("regex") => SearchMode::Regex,
        Some(other) => return DispatchOutcome::Error(format!("Unknown search mode {other:?}. Use literal or regex.")),
    };
    let mut patterns = Vec::new();
    if let Some(include) = args.get("include") {
        let Some(items) = include.as_array() else {
            return DispatchOutcome::Error("Search include must be an array of file patterns.".to_owned());
        };
        for item in items {
            let Some(pattern) = item.as_str() else {
                return DispatchOutcome::Error("Search include patterns must be strings.".to_owned());
            };
            patterns.push(pattern);
        }
    }
    let include = match IncludeFilter::new(&patterns) {
        Ok(include) => include,
        Err(error) => return DispatchOutcome::Error(error.to_string()),
    };
    match handlers.search_directory(query, scope, mode, &include, cancel.flag()) {
        Ok(result) => DispatchOutcome::Done(format_matches(&result)),
        Err(error) => DispatchOutcome::Error(error.to_string()),
    }
}

fn format_matches(result: &SearchOutcome) -> String {
    let mut output = String::new();
    if result.limited {
        let reasons: Vec<_> = result.limit_reasons.iter().map(|reason| match reason {
            LimitReason::EntryCap => "file count limit",
            LimitReason::TotalBytesCap => "total read limit",
            LimitReason::FileBytesCap => "per-file read limit",
            LimitReason::PerFileCap => "per-file match limit",
            LimitReason::RetainedPage => "result page limit",
            LimitReason::Timeout => "time limit",
            LimitReason::PartialFiles => "partially scanned files",
        }).collect();
        let _ = writeln!(output, "(partial search: {}; {} matches found, {} omitted. Narrow the folder or include pattern and retry.)",
            reasons.join(", "), result.total_matches, result.omitted_count);
    }
    if result.matches.is_empty() {
        output.push_str("(no matches in scanned files)");
    }
    for hit in &result.matches {
        let _ = writeln!(output, "{}:{}:{}: {}", hit.path, hit.line, hit.column, hit.excerpt);
    }
    output
}
