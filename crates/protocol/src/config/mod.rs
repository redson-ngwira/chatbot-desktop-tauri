//! Agent configuration DTOs — reserved seam.
//!
//! No `AgentConfig` shape exists in `bridge/shapes` yet. The mode and
//! permission toggles a config would carry (`AgentMode`,
//! `Permissions`, `Preset`) already have a single home in the
//! `code-core` policy types, so they are not duplicated here; a
//! config DTO lands in this module only when a wire shape names one.
