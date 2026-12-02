use reqwest::Url;

pub(super) fn parse(address: &str) -> Result<Url, String> {
    let address = address.trim();
    if address.is_empty() || address.len() > 4096 {
        return Err("Enter a local development address.".into());
    }
    let prefixed;
    let explicit_scheme = address
        .split_once("://")
        .is_some_and(|(scheme, _)| !scheme.contains(['/', '?', '#']));
    let input = if explicit_scheme {
        address
    } else {
        prefixed = format!("http://{address}");
        &prefixed
    };
    let url = Url::parse(input).map_err(|_| "Enter a valid local development address.")?;
    if !local(&url) {
        return Err("Use an HTTP or HTTPS address on localhost, 127.0.0.1, or [::1].".into());
    }
    Ok(url)
}

pub(super) fn local(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
        && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
        && url.username().is_empty()
        && url.password().is_none()
}
