use super::error::{
    BlockedReason, MAX_CONSOLE_ENTRIES, MAX_CONSOLE_MESSAGE_CHARS, MAX_OVERFLOW_SHOWN, MAX_SCAN,
    MAX_TAG_CHARS, PreviewError,
};
use super::report::{RawConsoleEntry, RawOverflow, RawPageReport, ValidatedReport};

fn positive_finite(value: f64) -> bool {
    value.is_finite() && value > 0.0
}
fn non_negative_finite(value: f64) -> bool {
    value.is_finite() && value >= 0.0
}
fn clean_tag(tag: &str) -> Result<String, PreviewError> {
    let chars: Vec<char> = tag.chars().collect();
    if chars.is_empty() || chars.len() > MAX_TAG_CHARS || chars.iter().any(|c| c.is_control()) {
        return Err(PreviewError::InvalidReport("overflow tag is invalid"));
    }
    Ok(tag.to_owned())
}
fn clean_message(message: &str) -> Result<String, PreviewError> {
    let bad_control = message
        .chars()
        .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'));
    if message.chars().count() > MAX_CONSOLE_MESSAGE_CHARS || bad_control {
        return Err(PreviewError::InvalidReport("console message is invalid"));
    }
    Ok(message.to_owned())
}
/// Semantic re-validation of a page report against the locked origin
/// and the path pinned before injection (eng-12a layer 5). The page
/// is a hostile witness: every count is re-bounded and cross-checked,
/// including honest console totals (`total == dropped + retained`).
pub fn validate_report(
    raw: &RawPageReport,
    locked_origin: &str,
    pinned_path: &str,
) -> Result<ValidatedReport, PreviewError> {
    if raw.origin != locked_origin {
        return Err(PreviewError::Blocked(BlockedReason::OffOrigin));
    }
    if raw.path != pinned_path {
        return Err(PreviewError::InvalidReport(
            "page changed during inspection; inspect again",
        ));
    }
    for value in [
        raw.width,
        raw.height,
        raw.document_width,
        raw.document_height,
        raw.dpr,
    ] {
        if !positive_finite(value) {
            return Err(PreviewError::InvalidReport("page size is invalid"));
        }
    }
    for value in [raw.dom_ready_ms, raw.load_ms] {
        if !non_negative_finite(value) {
            return Err(PreviewError::InvalidReport("timing is invalid"));
        }
    }
    if raw.scan_count > MAX_SCAN
        || raw.overflow_total > MAX_SCAN
        || raw.overflow.len() > MAX_OVERFLOW_SHOWN
        || raw.overflow_total < raw.overflow.len() as u32
    {
        return Err(PreviewError::InvalidReport("overflow counts are invalid"));
    }
    if raw.console_entries.len() > MAX_CONSOLE_ENTRIES
        || raw
            .console_dropped
            .saturating_add(raw.console_entries.len() as u32)
            != raw.console_total
    {
        return Err(PreviewError::InvalidReport("console totals are invalid"));
    }
    let mut overflow = Vec::with_capacity(raw.overflow.len());
    for item in &raw.overflow {
        if !non_negative_finite(item.left)
            || !non_negative_finite(item.right)
            || item.left > item.right
            || !non_negative_finite(item.width)
        {
            return Err(PreviewError::InvalidReport("overflow geometry is invalid"));
        }
        overflow.push(RawOverflow {
            tag: clean_tag(&item.tag)?,
            left: item.left,
            right: item.right,
            width: item.width,
        });
    }
    let mut console_entries = Vec::with_capacity(raw.console_entries.len());
    for entry in &raw.console_entries {
        if !matches!(entry.level.as_str(), "error" | "unhandledrejection") {
            return Err(PreviewError::InvalidReport("console level is invalid"));
        }
        console_entries.push(RawConsoleEntry {
            level: entry.level.clone(),
            message: clean_message(&entry.message)?,
        });
    }
    Ok(ValidatedReport {
        width: raw.width,
        height: raw.height,
        document_width: raw.document_width,
        document_height: raw.document_height,
        dpr: raw.dpr,
        dom_ready_ms: raw.dom_ready_ms,
        load_ms: raw.load_ms,
        scan_count: raw.scan_count,
        overflow_total: raw.overflow_total,
        overflow,
        console_entries,
        console_total: raw.console_total,
        console_dropped: raw.console_dropped,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::preview::enrich_with_host_size;
    const ORIGIN: &str = "http://localhost:5173";

    fn valid_raw() -> RawPageReport {
        RawPageReport {
            origin: ORIGIN.into(),
            path: "/index.html?x=1".into(),
            width: 1200.0,
            height: 800.0,
            document_width: 1200.0,
            document_height: 900.0,
            dpr: 2.0,
            dom_ready_ms: 40.0,
            load_ms: 90.0,
            scan_count: 120,
            overflow_total: 3,
            overflow: vec![RawOverflow {
                tag: "DIV".into(),
                left: 0.0,
                right: 1300.0,
                width: 200.0,
            }],
            console_entries: vec![RawConsoleEntry {
                level: "error".into(),
                message: "boom".into(),
            }],
            console_total: 1,
            console_dropped: 0,
        }
    }
    #[test]
    fn report_validation_honest_counts_and_pins() {
        let pinned = "/index.html?x=1";
        let ok = validate_report(&valid_raw(), ORIGIN, pinned).unwrap();
        assert_eq!(ok.overflow_total, 3);
        let bad_with = |f: &dyn Fn(&mut RawPageReport)| {
            let mut r = valid_raw();
            f(&mut r);
            r
        };
        assert!(
            validate_report(&bad_with(&|r| r.overflow_total = 0), ORIGIN, pinned).is_err(),
            "understated overflow refused"
        );
        assert!(
            validate_report(&bad_with(&|r| r.console_total = 99), ORIGIN, pinned).is_err(),
            "console totals must account"
        );
        assert!(
            validate_report(
                &bad_with(&|r| r.console_entries[0].level = "log".into()),
                ORIGIN,
                pinned
            )
            .is_err(),
            "closed level set"
        );
        assert_eq!(
            validate_report(
                &bad_with(&|r| r.origin = "http://localhost:9999".into()),
                ORIGIN,
                pinned
            ),
            Err(PreviewError::Blocked(BlockedReason::OffOrigin))
        );
        assert!(validate_report(&bad_with(&|r| r.path = "/other".into()), ORIGIN, pinned).is_err());
        assert!(serde_json::from_str::<RawPageReport>(r#"{"origin":"x","path":"/","width":1.0,"height":1.0,"documentWidth":1.0,"documentHeight":1.0,"dpr":1.0,"domReadyMs":0.0,"loadMs":0.0,"scanCount":0,"overflowTotal":0,"overflow":[],"consoleEntries":[],"consoleTotal":0,"consoleDropped":0,"extra":1}"#).is_err(), "unknown fields never decode");
    }
    #[test]
    fn host_size_cross_check_names_mismatch() {
        let page = validate_report(&valid_raw(), ORIGIN, "/index.html?x=1").unwrap();
        assert!(
            !enrich_with_host_size(
                ORIGIN,
                "/index.html?x=1",
                page.clone(),
                Some(1200.0),
                Some(800.0)
            )
            .size_mismatch
        );
        assert!(
            enrich_with_host_size(ORIGIN, "/index.html?x=1", page, Some(600.0), Some(800.0))
                .size_mismatch
        );
    }
}
