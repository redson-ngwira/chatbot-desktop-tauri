use reqwest::Url;
use std::process::{Command, Stdio};

fn app_connection_url(origin: &str, app_id: &str) -> Result<Url, String> {
    let mut url = Url::parse(origin).map_err(|_| "Invalid Redchats website address.")?;
    let secure = url.scheme() == "https"
        || (url.scheme() == "http"
            && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]")));
    if !secure
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
        || app_id.is_empty()
        || app_id.len() > 100
        || !app_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return Err("Invalid Redchats account connection address.".into());
    }
    url.set_path("/apps");
    url.query_pairs_mut().append_pair("app", app_id);
    Ok(url)
}

#[tauri::command]
pub fn open_app_connection(origin: String, app_id: String) -> Result<(), String> {
    let url = app_connection_url(&origin, &app_id)?;
    open_url(&url)
        .map_err(|_| "Could not open your browser. Open Apps on the Redchats website.".into())
}

#[tauri::command]
pub fn open_google_sign_in(url: String) -> Result<(), String> {
    let url = Url::parse(&url).map_err(|_| "Invalid sign-in address.")?;
    let mut query = url.query_pairs();
    let ticket = query.next();
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || url.path() != "/api/auth/google/desktop/open"
        || !ticket.is_some_and(|(key, value)| {
            key == "ticket"
                && value.len() == 64
                && value.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
        || query.next().is_some()
    {
        return Err("Invalid Redchats sign-in address.".into());
    }
    open_url(&url).map_err(|_| "Could not open your browser for Google sign-in.".into())
}

pub(crate) fn open_url(url: &Url) -> std::io::Result<()> {
    #[cfg(target_os = "macos")]
    let executable = "/usr/bin/open";
    #[cfg(target_os = "windows")]
    let executable = "explorer.exe";
    #[cfg(target_os = "linux")]
    let executable = "xdg-open";

    Command::new(executable)
        .arg(url.as_str())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|mut child| {
            std::thread::spawn(move || {
                let _ = child.wait();
            });
        })
}

#[cfg(test)]
mod tests {
    use super::app_connection_url;

    #[test]
    fn builds_a_scoped_apps_link() {
        let url = app_connection_url("https://redchats.example", "gmail-connection").unwrap();
        assert_eq!(
            url.as_str(),
            "https://redchats.example/apps?app=gmail-connection"
        );
    }

    #[test]
    fn rejects_non_web_schemes_and_parameters() {
        for origin in [
            "file:///tmp",
            "http://redchats.example",
            "https://u@redchats.example",
            "https://redchats.example/?path=/",
        ] {
            assert!(app_connection_url(origin, "app").is_err());
        }
        assert!(app_connection_url("https://redchats.example", "app&another=1").is_err());
    }
}
