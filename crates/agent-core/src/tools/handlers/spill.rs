//! Whole-text spiller for over-cap tool outputs: with a spiller
//! attached, [`super::ToolHandlers::spill_or_truncate`] stores the
//! full text host-side and caps the detail with a
//! `[truncated: N bytes omitted; source <locator>]` marker.

use std::sync::Arc;

use super::ToolHandlers;
/// Turn-loop tool-detail cap (chars). Over-long outputs are
/// spilled whole via the handlers' spiller (when configured) and
/// shown as a `[truncated: N bytes omitted; source <locator>]`
/// marker; otherwise ellipsis-truncated to this cap.
pub const MAX_TOOL_DETAIL_CHARS: usize = 2_000;


/// Host-provided whole-text spiller: persists text, returns locator.
pub type Spiller = Arc<dyn Fn(&str) -> String + Send + Sync>;

impl ToolHandlers {
    /// Attach a whole-text spiller for over-cap tool outputs. The
    /// closure persists `text` host-side and returns its locator;
    /// [`ToolHandlers::spill_or_truncate`] then emits the
    /// `[truncated: N bytes omitted; source <locator>]` marker the
    /// frontend spill consumer parses (`spillAccess.ts`).
    pub fn with_spiller(
        mut self,
        spiller: impl Fn(&str) -> String + Send + Sync + 'static,
    ) -> Self {
        self.spiller = Some(std::sync::Arc::new(spiller));
        self
    }

    /// Truncate `text` to [`MAX_TOOL_DETAIL_CHARS`] chars, spilling
    /// the whole text first when a spiller is configured. Without
    /// a spiller this is the historical ellipsis truncation.
    pub fn spill_or_truncate(&self, text: &str) -> String {
        if text.chars().count() <= MAX_TOOL_DETAIL_CHARS {
            return text.to_owned();
        }
        let Some(spiller) = &self.spiller else {
            let mut out: String = text.chars().take(MAX_TOOL_DETAIL_CHARS - 1).collect();
            out.push('…');
            return out;
        };
        let locator = spiller(text);
        // Marker length depends on the omitted-byte count, which
        // depends on the kept prefix — iterate to a fixed point
        // (two passes always converge: digit counts stabilize).
        let mut kept_chars = MAX_TOOL_DETAIL_CHARS - 1;
        let mut marker = String::new();
        for _ in 0..3 {
            let kept: String = text.chars().take(kept_chars).collect();
            let omitted = text.len() - kept.len();
            marker = format!("[truncated: {omitted} bytes omitted; source {locator}]");
            let total = kept_chars + 1 + marker.chars().count();
            if total <= MAX_TOOL_DETAIL_CHARS {
                break;
            }
            kept_chars = kept_chars.saturating_sub(total - MAX_TOOL_DETAIL_CHARS);
        }
        let kept: String = text.chars().take(kept_chars).collect();
        format!("{kept}…{marker}")
    }

}
