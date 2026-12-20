//! Validate the displayed URL before approval. Resolve only after the user
//! agrees, then pin the complete validated answer set for one direct request.
use std::net::{IpAddr, Ipv4Addr, SocketAddr, ToSocketAddrs};
use url::{Host, Url};

const INVALID: &str = "Use a complete HTTP or HTTPS URL without credentials.";
const PRIVATE: &str =
    "Only public websites and explicit localhost development pages are supported.";

fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, c, _] = v4.octets();
            !v4.is_private()
                && !v4.is_link_local()
                && !v4.is_loopback()
                && !v4.is_documentation()
                && a != 0
                && a < 224
                && !(a == 100 && (64..=127).contains(&b))
                && !(a == 192 && b == 0 && c == 0)
                && !(a == 192 && b == 88 && c == 99)
                && !(a == 198 && (18..=19).contains(&b))
        }
        IpAddr::V6(v6) => {
            let [first, second, ..] = v6.segments();
            // Ordinary global unicast only. Exclude transition, special-use
            // and documentation prefixes within that allocation.
            (0x2000..=0x3fff).contains(&first)
                && first != 0x2002
                && !(first == 0x2001 && (second < 0x200 || second == 0xdb8))
                && !(first == 0x3fff && second < 0x1000)
        }
    }
}

pub(super) fn local(url: &Url) -> bool {
    match url.host() {
        Some(Host::Domain(name)) => name == "localhost",
        Some(Host::Ipv4(ip)) => ip == Ipv4Addr::LOCALHOST,
        Some(Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

pub(super) fn parse(input: &str) -> Result<Url, String> {
    if input.len() > super::super::MAX_ADDRESS_BYTES || input.chars().any(char::is_control) {
        return Err(INVALID.into());
    }
    let mut url = Url::parse(input).map_err(|_| INVALID)?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port_or_known_default().unwrap_or_default() == 0
    {
        return Err(INVALID.into());
    }
    url.set_fragment(None);
    if url.as_str().len() > super::super::MAX_ADDRESS_BYTES {
        return Err(INVALID.into());
    }
    if !local(&url) {
        match url.host() {
            Some(Host::Domain(name)) => {
                let name = name.trim_end_matches('.');
                if !name.contains('.')
                    || name.ends_with(".local")
                    || name.ends_with(".internal")
                    || name.ends_with(".localhost")
                    || name.ends_with(".home.arpa")
                {
                    return Err(PRIVATE.into());
                }
            }
            Some(Host::Ipv4(ip)) if public(ip.into()) => {}
            Some(Host::Ipv6(ip)) if public(ip.into()) => {}
            _ => return Err(PRIVATE.into()),
        }
    }
    Ok(url)
}

pub(super) fn client(url: &Url) -> Result<reqwest::blocking::Client, String> {
    let mut builder = reqwest::blocking::Client::builder()
        .no_proxy()
        .timeout(super::TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Redchats-Agent/1.0");
    if let Some(Host::Domain(name)) = url.host() {
        let port = url.port_or_known_default().ok_or(INVALID)?;
        let addresses = if name == "localhost" {
            vec![SocketAddr::from((Ipv4Addr::LOCALHOST, port))]
        } else {
            let resolved: Vec<_> = (name, port)
                .to_socket_addrs()
                .map_err(|_| "Could not resolve the website address.")?
                .collect();
            if resolved.is_empty() || resolved.iter().any(|address| !public(address.ip())) {
                return Err(PRIVATE.into());
            }
            resolved
        };
        builder = builder.resolve_to_addrs(name, &addresses);
    }
    builder
        .build()
        .map_err(|_| "Could not prepare the page request.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_before_display_and_limits_local_scope() {
        assert_eq!(
            parse("https://example.org/docs?a=1#heading")
                .unwrap()
                .as_str(),
            "https://example.org/docs?a=1"
        );
        for raw in [
            "http://localhost:3000/",
            "http://127.0.0.1/",
            "http://[::1]/",
        ] {
            assert!(local(&parse(raw).unwrap()));
        }
        for raw in [
            "file:///tmp/page",
            "https://account@example.org/",
            "http://10.0.0.1/",
            "http://[::ffff:127.0.0.1]/",
            "http://[fd00::1]/",
            "http://printer.local/",
            "http://192.168.1.30/",
            "http://169.254.1.1/",
            "https://example.org:0/",
        ] {
            assert!(parse(raw).is_err(), "{raw}");
        }
    }
}
