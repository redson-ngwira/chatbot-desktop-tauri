use super::*;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};

fn response(headers: &[&str]) -> HeaderMap {
    let mut map = HeaderMap::new();
    for value in headers {
        map.append(
            HeaderName::from_static("set-cookie"),
            HeaderValue::from_str(value).unwrap(),
        );
    }
    map
}

#[tokio::test]
async fn stores_and_removes_session_cookies() {
    let jar = CookieJar::default();
    apply(
        &jar,
        &response(&["chat_session=abc123; Path=/; HttpOnly; Max-Age=2592000"]),
    )
    .await;
    assert_eq!(
        header(&jar, "/api/session").await.as_deref(),
        Some("chat_session=abc123")
    );

    apply(&jar, &response(&["chat_session=; Path=/; Max-Age=0"])).await;
    assert_eq!(header(&jar, "/api/session").await, None);
}

#[tokio::test]
async fn respects_cookie_path_scope() {
    let jar = CookieJar::default();
    apply(
        &jar,
        &response(&[
            "chat_session=abc; Path=/",
            "redchats_guest=guest; Path=/api/chat/ephemeral; Max-Age=86400",
        ]),
    )
    .await;
    assert_eq!(
        header(&jar, "/api/session").await.as_deref(),
        Some("chat_session=abc")
    );
    assert_eq!(
        header(&jar, "/api/chat/ephemeral").await.as_deref(),
        Some("chat_session=abc; redchats_guest=guest")
    );
}

#[tokio::test]
async fn drops_expired_cookies() {
    let jar = CookieJar::default();
    apply(
        &jar,
        &response(&[
            "old=expired; Path=/; Expires=Wed, 01 Jan 2020 00:00:00 GMT",
            "fresh=ok; Path=/; Expires=Wed, 01 Jan 2099 00:00:00 GMT",
        ]),
    )
    .await;
    assert_eq!(
        header(&jar, "/api/session").await.as_deref(),
        Some("fresh=ok")
    );
}
