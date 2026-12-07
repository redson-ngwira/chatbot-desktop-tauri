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

/// Admit a preview address (eng-12a layer 1): bare `localhost:3000`
/// gets `http://` prefixed; only http/https, only local hosts
/// (`localhost`, `127.0.0.1`, `[::1]`, plus the `0.0.0.0`/`[::]`
/// dev-server binds), never URL credentials, ≤4096 chars. Fragments
/// are dropped (they never reach a server and would desync path pins).
pub fn parse_address(input: &str) -> Result<Url, PreviewError> {
    if input.is_empty() {
        return Err(PreviewError::InvalidAddress("address is empty"));
    }
    if input.len() > MAX_ADDRESS_BYTES {
        return Err(PreviewError::InvalidAddress("address too long"));
    }
    let text = if input.contains("://") {
        input.to_owned()
    } else {
        format!("http://{input}")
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
    if !is_local_host(&url) {
        return Err(PreviewError::InvalidAddress(
            "only local addresses can be previewed",
        ));
    }
    url.set_fragment(None);
    Ok(url)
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
/// a script, selector, coordinate, or form data — ever.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum PreviewAction {
    Navigate { address: String },
    Back,
    Forward,
    Reload,
    Focus,
    Viewport { width: f64, height: f64 },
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
        assert!(parse_address("http://example.com:3000").is_err());
        assert!(parse_address("ftp://localhost:3000").is_err());
        assert!(parse_address("http://192.168.1.5:3000").is_err());
        assert!(parse_address(&format!("http://localhost:3000/{}", "x".repeat(5000))).is_err());
        assert_eq!(
            parse_address("http://localhost:3000/app#section")
                .unwrap()
                .fragment(),
            None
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
