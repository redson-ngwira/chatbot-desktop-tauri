//! Live Chromium tests. Each test launches a real headless browser
//! when one is locatable on this host; when none is, it reports a
//! skip and passes. When a binary *is* present, launch must succeed.

use super::*;
use crate::capture::BrowserError;
use crate::devices::device_by_name;

/// Percent-encoded data URL: `<title>PickTest</title>`, a
/// `<div id="target">` at left:100px, top:50px, 200x80, text
/// `HelloPick`, body margin 0. The meta viewport matters for
/// mobile emulation: without it Chromium lays mobile pages out
/// at the default 980px width.
const DATA_URL: &str = "data:text/html,%3Chtml%3E%3Ctitle%3EPickTest%3C/title%3E%3Cmeta%20name=%22viewport%22%20content=%22width%3Ddevice-width%2C%20initial-scale%3D1%22%3E%3Cbody%20style=%22margin%3A0%22%3E%3Cdiv%20id=%22target%22%20style=%22position%3Aabsolute%3Bleft%3A100px%3Btop%3A50px%3Bwidth%3A200px%3Bheight%3A80px%22%3EHelloPick%3C/div%3E%3C/body%3E%3C/html%3E";

fn launch_or_skip() -> Option<ChromiumDriver> {
    match ChromiumDriver::locate_binary() {
        None => {
            eprintln!("skip: no chromium/google-chrome binary locatable on PATH");
            None
        }
        Some(binary) => {
            eprintln!("using chromium binary: {}", binary.display());
            Some(ChromiumDriver::launch().expect("chromium binary present, so launch must succeed"))
        }
    }
}

fn png_dimensions(png: &[u8]) -> (u32, u32) {
    assert!(png.len() >= 24, "PNG too short: {} bytes", png.len());
    assert_eq!(
        &png[..8],
        &[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a],
        "PNG magic"
    );
    assert_eq!(&png[12..16], b"IHDR", "first chunk must be IHDR");
    let width = u32::from_be_bytes(png[16..20].try_into().expect("width bytes"));
    let height = u32::from_be_bytes(png[20..24].try_into().expect("height bytes"));
    (width, height)
}

fn assert_png(png: &[u8]) -> (u32, u32) {
    let dims = png_dimensions(png);
    eprintln!("screenshot: {} bytes, {}x{}", png.len(), dims.0, dims.1);
    dims
}

#[test]
fn locate_finds_chromium_on_this_host() {
    match ChromiumDriver::locate_binary() {
        Some(path) => {
            eprintln!("located chromium binary: {}", path.display());
            assert!(path.is_file(), "located binary is not a file: {path:?}");
            assert!(ChromiumDriver::is_available());
        }
        None => {
            eprintln!("skip: no chromium binary locatable, is_available=false");
            assert!(!ChromiumDriver::is_available());
        }
    }
}

#[test]
fn launch_and_pick_element() {
    let Some(mut driver) = launch_or_skip() else {
        return;
    };
    driver.navigate(DATA_URL).expect("navigate data URL");

    assert_eq!(driver.title().expect("title"), "PickTest");
    let url = driver.current_url().expect("current_url");
    assert!(
        url.starts_with("data:"),
        "current_url should be the data URL, got: {url}"
    );

    let picked = driver.pick_at(150.0, 80.0).expect("pick inside #target");
    eprintln!("picked: {picked:?}");
    assert!(
        picked.selector.contains("target"),
        "selector should contain target: {}",
        picked.selector
    );
    assert_eq!(picked.tag, "div");
    assert!(
        picked.text.contains("HelloPick"),
        "text should contain HelloPick: {:?}",
        picked.text
    );
    assert!(
        (picked.rect.x - 100.0).abs() <= 2.0,
        "rect.x {} not within 2 of 100",
        picked.rect.x
    );
    assert!(
        (picked.rect.y - 50.0).abs() <= 2.0,
        "rect.y {} not within 2 of 50",
        picked.rect.y
    );
    assert!(
        (picked.rect.w - 200.0).abs() <= 2.0,
        "rect.w {} not within 2 of 200",
        picked.rect.w
    );
    assert!(
        (picked.rect.h - 80.0).abs() <= 2.0,
        "rect.h {} not within 2 of 80",
        picked.rect.h
    );

    // Far outside the viewport there is no element to pick.
    let miss = driver.pick_at(5000.0, 5000.0);
    assert!(
        matches!(miss, Err(BrowserError::NoElementAt { .. })),
        "expected NoElementAt for off-page point, got: {miss:?}"
    );
}

#[test]
fn screenshot_desktop_matches_preset() {
    let Some(mut driver) = launch_or_skip() else {
        return;
    };
    driver.navigate(DATA_URL).expect("navigate data URL");
    let desktop = device_by_name("Desktop").expect("Desktop preset");

    let png = driver.screenshot(&desktop).expect("desktop screenshot");
    // Desktop preset: 1440x900 CSS px at dpr 1.0, so the PNG
    // surface is exactly 1440x900 device pixels.
    assert_eq!(assert_png(&png), (1440, 900));

    let inner_width = driver
        .evaluate_value("window.innerWidth")
        .expect("evaluate innerWidth after emulation");
    assert_eq!(inner_width.as_f64(), Some(1440.0));
}

#[test]
fn screenshot_iphone_matches_preset_css_and_dpr_pixels() {
    let Some(mut driver) = launch_or_skip() else {
        return;
    };
    driver.navigate(DATA_URL).expect("navigate data URL");
    let iphone = device_by_name("iPhone 14").expect("iPhone 14 preset");

    let png = driver.screenshot(&iphone).expect("iphone screenshot");
    // The 390 in the brief is the *CSS* viewport width (asserted
    // below via innerWidth). The driver applies deviceScaleFactor
    // = dpr (3.0), so the PNG surface is 390*3 x 844*3 device px.
    assert_eq!(assert_png(&png), (1170, 2532));

    let inner_width = driver
        .evaluate_value("window.innerWidth")
        .expect("evaluate innerWidth after emulation");
    assert_eq!(inner_width.as_f64(), Some(390.0));
}
