//! Canvas SDK surface names.
//!
//! Types/names only: the actual hooks and props are implemented by
//! the host's canvas runtime. This list is the registry-side record
//! of which export names a canvas file may import from the SDK, so
//! tooling can recognise (and lint) them without executing canvas
//! code.

/// Names exported by the canvas SDK surface.
///
/// - Hooks: `useCanvasState`, `useCanvasAction`
/// - Props/context types: `CanvasProps`, `CanvasState`,
///   `CanvasAction`, `CanvasContext`
///
/// This is a name list only — no implementations live here.
pub const SDK_EXPORTS: &[&str] = &[
    "useCanvasState",
    "useCanvasAction",
    "CanvasProps",
    "CanvasState",
    "CanvasAction",
    "CanvasContext",
];

/// Whether `name` is a canvas SDK export (exact, case-sensitive).
pub fn is_sdk_export(name: &str) -> bool {
    SDK_EXPORTS.contains(&name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_exports_are_recognised() {
        assert!(is_sdk_export("useCanvasState"));
        assert!(is_sdk_export("useCanvasAction"));
        assert!(is_sdk_export("CanvasProps"));
        assert!(is_sdk_export("CanvasState"));
        assert!(is_sdk_export("CanvasAction"));
        assert!(is_sdk_export("CanvasContext"));
    }

    #[test]
    fn unknown_and_near_miss_names_are_rejected() {
        assert!(!is_sdk_export("useState"));
        assert!(!is_sdk_export("canvasProps"));
        assert!(!is_sdk_export("Canvasprops"));
        assert!(!is_sdk_export(""));
        assert!(!is_sdk_export(" useCanvasState"));
    }

    #[test]
    fn export_list_has_no_duplicates() {
        let mut sorted: Vec<&&str> = SDK_EXPORTS.iter().collect();
        sorted.sort();
        sorted.dedup();
        assert_eq!(sorted.len(), SDK_EXPORTS.len());
        // The three names the SDK surface is defined around.
        for required in ["useCanvasState", "useCanvasAction", "CanvasProps"] {
            assert!(SDK_EXPORTS.contains(&required), "missing {required}");
        }
    }
}
