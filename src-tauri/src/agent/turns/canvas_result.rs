//! Document canvas instructions and cards for actual workspace writes.
//!
//! The default canvas is a single live `.canvas.tsx` (compiled and
//! rendered beside the chat against the `cursor/canvas` SDK, alias
//! `redchats/canvas`), mirroring Cursor's model: one file, all data
//! inline, no network, every plot labelled. `.canvas.html` remains
//! for rich custom layout and `.canvas.json` for simple typed docs.

use std::{collections::HashSet, path::Path};
use redchats_agent_core::session::{SessionService, convert::protocol_message_to_record};
use redchats_protocol::Message;

const GUIDANCE: &str = r#"

Create the visual artifact with write_file; report it only after it is written, with a concise description — never paste TSX source or JSON into the reply, and never show raw source as the artifact.

Default: ONE live canvas at a project-relative path canvases/<kebab-name>.canvas.tsx (default-export the top-level component). The desktop compiles and renders it beside the chat.
- Import ONLY from 'cursor/canvas' (alias 'redchats/canvas' also works), plus react hooks (useState/useMemo) if needed. No relative imports, no npm packages, no Node built-ins.
- Embed ALL data inline in the file. No fetch(), no network calls, no empty states: omit any section/chart/table that has no data instead of rendering placeholders.
- Label every plot: a specific metric title (not "Metrics"), axis labels with units, a legend when more than one series is shown, and a small source + time-range caption (e.g. "Source: Datadog · last 7 days").
- Flat design only: no gradients, box-shadows, emojis, or hardcoded hex colors (use useHostTheme() tokens). Mix open sections (H1/H2/Text) with cards; do not wrap everything in identical cards.
- SDK surface: Stack Row Grid Card CardHeader CardBody H1 H2 H3 Text Code Link Divider Spacer Button Pill Stat Callout Table TodoList DiffView DiffStats CollapsibleSection UsageBar Swatch Checkbox TextInput TextArea Select Toggle; charts BarChart LineChart PieChart with categories + series [{name, data, tone}] and referenceLines [{value, label}] for targets/SLOs; hooks useHostTheme useCanvasState useCanvasAction; computeDAGLayout. Prefer these built-ins over hand-rolled markup.
- For an existing canvas keep its exact path on edit and preserve content the user asked to keep; fix invalid documents in the file instead of recreating under a new name.

Alternatives when they fit better:
- .canvas.html: a complete self-contained HTML document (meaningful <title>, inline CSS, semantic text/tables/inline SVG, native interactions like details/summary). Scripts and network are unavailable in its preview.
- .canvas.json: {"version":1,"title":"...","blocks":[...]} with blocks text|heading|divider|callout|stat|stats|table|bar|line|area|donut|list|todo; charts take labels + series [{name, values}] (legacy values also accepted), optional unit/source/referenceLines. Use only for simple typed reports."#;

const CANVAS_HINTS: &[&str] = &["canvas", "dashboard", "chart", "visualiz", "visualis", "plot"];

pub(super) fn prepare(history: &mut [Message]) {
    if let Some(Message::User { text, .. }) = history.iter_mut().rev()
        .find(|message| matches!(message, Message::User { .. }))
        && !text.contains("cursor/canvas")
        && (text.starts_with("/canvas ")
            || CANVAS_HINTS.iter().any(|hint| text.to_ascii_lowercase().contains(hint)))
    {
        text.push_str(GUIDANCE);
    }
}

fn canvas_title(path: &str, source: &[u8]) -> Option<String> {
    if path.ends_with(".canvas.html") {
        redchats_agent_canvas::registry::html_title(source)
    } else if path.ends_with(".canvas.json") {
        redchats_agent_canvas::registry::document_title(source)
    } else {
        let text = std::str::from_utf8(source).ok()?;
        redchats_agent_canvas::registry::parse_title(text)
            .or_else(|| redchats_agent_canvas::registry::parse_component(text))
            .or_else(|| {
                let stem = path.rsplit('/').next()?.strip_suffix(".canvas.tsx")?;
                let human = stem.replace('-', " ").trim().to_owned();
                (!human.is_empty()).then_some(human)
            })
    }
}

pub(super) fn record(
    sessions: &mut SessionService, session_id: &str, root: &Path, new_messages: &[Message],
) {
    let mut seen = HashSet::new();
    for message in new_messages.iter().rev() {
        let Message::Tool { id, name: Some(name), stat: Some(stat), args_json: Some(args), .. } = message else { continue };
        if stat != "done" || !matches!(name.as_str(), "write_file" | "edit_file") {
            continue;
        }
        let Ok(args) = serde_json::from_str::<serde_json::Value>(args) else { continue };
        let Some(path) = args["path"].as_str().filter(|path| {
            path.ends_with(".canvas.json") || path.ends_with(".canvas.html") || path.ends_with(".canvas.tsx")
        }) else { continue };
        if !seen.insert(path.to_owned()) {
            continue;
        }
        let Ok(target) = redchats_code_core::resolve(root, Path::new(path)) else { continue };
        let Ok(Some(source)) = redchats_code_core::snapshot(&target) else { continue };
        let Some(title) = canvas_title(path, source.as_bytes()) else { continue };
        sessions.engine_mut().append_message(session_id, protocol_message_to_record(Message::CanvasArtifact {
            id: format!("canvas-{id}"), title, file: path.replace('\\', "/"),
        }), "now");
    }
}
