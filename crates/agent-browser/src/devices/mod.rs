//! Device emulation presets (viewport size, pixel ratio, mobile).

use serde::{Deserialize, Serialize};

/// A named viewport emulation profile handed to a browser driver.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct DeviceProfile {
    /// Display name, e.g. `"iPhone 14"`.
    pub name: String,
    /// Viewport width in CSS pixels.
    pub width: u32,
    /// Viewport height in CSS pixels.
    pub height: u32,
    /// Device pixel ratio (CSS px → device px scale).
    pub dpr: f32,
    /// Whether this is a mobile-class viewport (touch/small screen
    /// framing) as opposed to a desktop window.
    pub mobile: bool,
}

/// Built-in device presets.
///
/// | name       | width | height | dpr | mobile |
/// |------------|-------|--------|-----|--------|
/// | iPhone 14  | 390   | 844    | 3.0 | true   |
/// | Pixel 7    | 412   | 915    | 2.6 | true   |
/// | iPad       | 820   | 1180   | 2.0 | true   |
/// | Desktop    | 1440  | 900    | 1.0 | false  |
///
/// Pixel 7's real ratio is 2.625; stored as `2.6` f32 per spec.
/// iPad is a touch tablet viewport, hence `mobile: true`.
pub fn preset_devices() -> Vec<DeviceProfile> {
    vec![
        DeviceProfile {
            name: "iPhone 14".into(),
            width: 390,
            height: 844,
            dpr: 3.0,
            mobile: true,
        },
        DeviceProfile {
            name: "Pixel 7".into(),
            width: 412,
            height: 915,
            dpr: 2.6,
            mobile: true,
        },
        DeviceProfile {
            name: "iPad".into(),
            width: 820,
            height: 1180,
            dpr: 2.0,
            mobile: true,
        },
        DeviceProfile {
            name: "Desktop".into(),
            width: 1440,
            height: 900,
            dpr: 1.0,
            mobile: false,
        },
    ]
}

/// Look up a preset by exact name (`"iPhone 14"`, `"Pixel 7"`,
/// `"iPad"`, `"Desktop"`).
pub fn device_by_name(name: &str) -> Option<DeviceProfile> {
    preset_devices().into_iter().find(|d| d.name == name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn presets_have_exact_dimensions() {
        let devices = preset_devices();

        let iphone = device_by_name("iPhone 14").expect("iPhone 14 preset");
        assert_eq!((iphone.width, iphone.height), (390, 844));
        assert_eq!(iphone.dpr, 3.0);
        assert!(iphone.mobile);

        let pixel = device_by_name("Pixel 7").expect("Pixel 7 preset");
        assert_eq!((pixel.width, pixel.height), (412, 915));
        assert_eq!(pixel.dpr, 2.6);
        assert!(pixel.mobile);

        let ipad = device_by_name("iPad").expect("iPad preset");
        assert_eq!((ipad.width, ipad.height), (820, 1180));
        assert_eq!(ipad.dpr, 2.0);
        assert!(ipad.mobile);

        let desktop = device_by_name("Desktop").expect("Desktop preset");
        assert_eq!((desktop.width, desktop.height), (1440, 900));
        assert_eq!(desktop.dpr, 1.0);
        assert!(!desktop.mobile);

        assert_eq!(devices.len(), 4);
        assert_eq!(device_by_name("nope"), None);
    }

    #[test]
    fn preset_order_is_stable() {
        let names: Vec<String> = preset_devices().into_iter().map(|d| d.name).collect();
        assert_eq!(names, ["iPhone 14", "Pixel 7", "iPad", "Desktop"]);
    }

    #[test]
    fn device_profile_serde_round_trips() {
        let device = device_by_name("Pixel 7").expect("preset");
        let json = serde_json::to_string(&device).expect("serialize");
        let back: DeviceProfile = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, device);
        assert!(json.contains("\"width\":412"), "json: {json}");
    }
}
