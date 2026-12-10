use super::error::{BlockedReason, MAX_ADDRESS_BYTES, PreviewError};
use serde::{Deserialize, Serialize};
use url::{Host, Url};

fn is_local_host(url: &Url) -> bool {
    match url.host() {
        Some(Host::Domain(domain)) => domain.eq_ignore_ascii_case("localhost"),
        Some(Host::Ipv4(ip)) => ip.octets() == [127, 0, 0, 1] || ip.octets() == [0, 0, 0, 0],
        Some(Host::Ipv6(ip)) => ip.is_loopback() || ip.is_unspecified(),
        None => false,
    }
}

/// Bare-host scheme choice: loopback/dev-bind hosts keep `http://`
/// (plain-HTTP dev servers); every other bare host gets `https://`.
fn bare_host_is_local(input: &str) -> bool {
    let host = input.split('/').next().unwrap_or("");
    let host = host.rsplit('@').next().unwrap_or(host);
    let host = if let Some(rest) = host.strip_prefix('[') {
        rest.split(']').next().unwrap_or(rest)
    } else {
        host.split(':').next().unwrap_or(host)
    };
    host.eq_ignore_ascii_case("localhost")
        || host == "127.0.0.1"
        || host == "0.0.0.0"
        || host == "::1"
        || host == "::"
        || host.starts_with("127.")
}

/// Admit a MANUALLY entered browser address: any http/https host is
/// allowed (manual browsing is unrestricted — Cursor browser docs:
/// users can manually navigate anywhere, even off an agent allowlist).
/// Bare hosts get a scheme (`http://` for loopback/dev binds,
/// `https://` otherwise); never URL credentials; ≤4096 chars;
/// fragments are dropped (they never reach a server).
pub fn parse_address(input: &str) -> Result<Url, PreviewError> {
    let input = input.trim();
    if input.is_empty() {
        return Err(PreviewError::InvalidAddress("address is empty"));
    }
    if input.len() > MAX_ADDRESS_BYTES {
        return Err(PreviewError::InvalidAddress("address too long"));
    }
    let text = if input.contains("://") {
        input.to_owned()
    } else if bare_host_is_local(input) {
        format!("http://{input}")
    } else {
        format!("https://{input}")
    };
    let mut url =
        Url::parse(&text).map_err(|_| PreviewError::InvalidAddress("address is unparseable"))?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err(PreviewError::InvalidAddress("scheme must be http or https"));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(PreviewError::InvalidAddress(
            "credentials are not allowed in a preview address",
        ));
    }
    if url.host_str().is_none_or(|h| h.is_empty()) {
        return Err(PreviewError::InvalidAddress("address has no host"));
    }
    url.set_fragment(None);
    Ok(url)
}

/// Manual-navigation verdict for the embedded browser pane: http/https
/// to any host (no credentials, host present); `about:blank` is
/// allowed (sites open blank popup targets). Everything else —
/// `data:`, `file:`, `javascript:` — is refused.
pub fn classify_manual_navigation(url: &Url) -> Result<(), BlockedReason> {
    if url.as_str() == "about:blank" {
        return Ok(());
    }
    if !matches!(url.scheme(), "http" | "https") {
        return Err(BlockedReason::BadScheme);
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(BlockedReason::Credentials);
    }
    if url.host_str().is_none_or(|h| h.is_empty()) {
        return Err(BlockedReason::BadScheme);
    }
    Ok(())
}

/// Sanitized pane bounds in logical pixels relative to the main
/// window's client area: non-finite values fall back to 0, sizes
/// clamp to [0, 10000] and round. Pure math (unit-tested); the
/// caller turns the tuple into a `tauri::Rect`.
pub fn sanitize_bounds(
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> (f64, f64, f64, f64) {
    let clean = |v: f64, fallback: f64| if v.is_finite() { v } else { fallback };
    let size = |v: f64| clean(v, 0.0).clamp(0.0, 10_000.0).round();
    (
        clean(x, 0.0).round(),
        clean(y, 0.0).round(),
        size(width),
        size(height),
    )
}
/// Serialized origin (`scheme://host:port`) — the lock unit.
pub fn origin_of(url: &Url) -> String {
    url.origin().ascii_serialization()
}
/// Path + query pin used across an inspection (eng-12a double-pin).
pub fn path_pin(url: &Url) -> String {
    match url.query() {
        Some(query) => format!("{}?{query}", url.path()),
        None => url.path().to_owned(),
    }
}
/// Navigation verdict against the locked origin (eng-12a layer 2):
/// every attempted top-level navigation is re-classified here.
pub fn classify_navigation(locked_origin: &str, url: &Url) -> Result<(), BlockedReason> {
    if !matches!(url.scheme(), "http" | "https") {
        return Err(BlockedReason::BadScheme);
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(BlockedReason::Credentials);
    }
    if !is_local_host(url) {
        return Err(BlockedReason::NonLocal);
    }
    if origin_of(url) != locked_origin {
        return Err(BlockedReason::OffOrigin);
    }
    Ok(())
}

/// Preview session ids: the old 36-char hex/`-` UUID shape (eng-12a).
pub fn valid_preview_id(id: &str) -> bool {
    id.len() == 36 && id.chars().all(|c| c == '-' || c.is_ascii_hexdigit())
}
/// Closed caller action surface (eng-12a right 2): no variant carries
/// a script, selector, or form data — ever. `SetBounds` carries pane
/// geometry only; `Xray`/`Rulers` toggle host-fixed overlay scripts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum PreviewAction {
    Navigate { address: String },
    Back,
    Forward,
    Reload,
    Focus,
    Viewport { width: f64, height: f64 },
    SetBounds {
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        visible: bool,
    },
    ClearData,
    Xray { on: bool },
    Rulers { on: bool },
}
impl PreviewAction {
    pub const fn wire_name(&self) -> &'static str {
        match self {
            Self::Navigate { .. } => "navigate",
            Self::Back => "back",
            Self::Forward => "forward",
            Self::Reload => "reload",
            Self::Focus => "focus",
            Self::Viewport { .. } => "viewport",
            Self::SetBounds { .. } => "setBounds",
            Self::ClearData => "clearData",
            Self::Xray { .. } => "xray",
            Self::Rulers { .. } => "rulers",
        }
    }
}
/// Clamp a requested window size to logical pixels (eng-12a
/// improvement 4: custom width 320–2560; height bounded likewise).
/// Presets are naming only — UA/DPR emulation is deliberately absent.
pub fn clamp_viewport(width: f64, height: f64) -> Result<(u32, u32), PreviewError> {
    if !width.is_finite() || !height.is_finite() {
        return Err(PreviewError::InvalidViewport);
    }
    Ok((
        width.clamp(320.0, 2560.0).round() as u32,
        height.clamp(240.0, 1600.0).round() as u32,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn address_admission_table() {
        assert_eq!(
            origin_of(&parse_address("localhost:3000/app").unwrap()),
            "http://localhost:3000"
        );
        assert!(parse_address("http://127.0.0.1:5173").is_ok());
        assert!(parse_address("http://[::1]:5173").is_ok());
        assert!(
            parse_address("http://0.0.0.0:3000").is_ok(),
            "dev-server bind class"
        );
        assert!(parse_address("https://user:pw@localhost:3000").is_err());
        assert!(parse_address("ftp://localhost:3000").is_err());
        assert!(parse_address(&format!("http://localhost:3000/{}", "x".repeat(5000))).is_err());
        assert_eq!(
            parse_address("http://localhost:3000/app#section")
                .unwrap()
                .fragment(),
            None
        );
        // Manual browsing anywhere: bare remote hosts get https://,
        // LAN hosts are admitted, Google search URLs pass through.
        assert_eq!(
            parse_address("google.com/search?q=hhhh").unwrap().as_str(),
            "https://google.com/search?q=hhhh"
        );
        assert_eq!(
            parse_address("example.com/docs").unwrap().as_str(),
            "https://example.com/docs"
        );
        assert!(parse_address("http://192.168.1.5:3000").is_ok());
        assert!(parse_address("https://example.com:3000").is_ok());
        assert!(parse_address("ftp://example.com").is_err());
        assert!(parse_address("").is_err());
    }
    #[test]
    fn manual_navigation_and_bounds_helpers() {
        let google = Url::parse("https://www.google.com/search?q=hhhh").unwrap();
        assert_eq!(classify_manual_navigation(&google), Ok(()));
        assert_eq!(
            classify_manual_navigation(&Url::parse("https://user:pw@example.com/").unwrap()),
            Err(BlockedReason::Credentials)
        );
        assert_eq!(
            classify_manual_navigation(&Url::parse("data:text/html,hi").unwrap()),
            Err(BlockedReason::BadScheme)
        );
        assert_eq!(classify_manual_navigation(&Url::parse("about:blank").unwrap()), Ok(()));
        assert_eq!(sanitize_bounds(10.4, 20.6, 800.2, 600.7), (10.0, 21.0, 800.0, 601.0));
        assert_eq!(sanitize_bounds(f64::NAN, f64::INFINITY, -5.0, 99_999.0), (0.0, 0.0, 0.0, 10_000.0));
        // Origin-locked classifier is retained for the agent seam.
        let origin = origin_of(&parse_address("http://localhost:5173/app").unwrap());
        assert_eq!(
            classify_navigation(&origin, &Url::parse("https://www.google.com/").unwrap()),
            Err(BlockedReason::NonLocal)
        );
    }
    #[test]
    fn navigation_verdict_categories() {
        let origin = origin_of(&parse_address("http://localhost:5173/app").unwrap());
        let same = parse_address("http://localhost:5173/other").unwrap();
        assert_eq!(classify_navigation(&origin, &same), Ok(()));
        let other_port = parse_address("http://localhost:3000/app").unwrap();
        assert_eq!(
            classify_navigation(&origin, &other_port),
            Err(BlockedReason::OffOrigin)
        );
        assert_eq!(
            classify_navigation(&origin, &Url::parse("https://example.com/").unwrap()),
            Err(BlockedReason::NonLocal)
        );
        assert_eq!(
            classify_navigation(&origin, &Url::parse("http://user@localhost:5173/").unwrap()),
            Err(BlockedReason::Credentials)
        );
        assert_eq!(
            classify_navigation(&origin, &Url::parse("data:text/html,hi").unwrap()),
            Err(BlockedReason::BadScheme)
        );
    }
    #[test]
    fn viewport_clamp_and_id_shape() {
        assert_eq!(clamp_viewport(390.0, 700.0).unwrap(), (390, 700));
        assert_eq!(clamp_viewport(10.0, 99_999.0).unwrap(), (320, 1600));
        assert!(clamp_viewport(f64::NAN, 700.0).is_err());
        assert!(valid_preview_id("550e8400-e29b-41d4-a716-446655440000"));
        assert!(!valid_preview_id("short"));
        assert!(!valid_preview_id("550e8400-e29b-41d4-a716-44665544000g"));
    }
}
