//! Pure OAuth2 login helpers: Authorization Code + PKCE.
//!
//! Nothing here opens a browser or touches the network. Callers build
//! the authorization URL with [`flows::google_auth_url`], derive the
//! PKCE pair with [`flows::generate_verifier`] /
//! [`flows::challenge_s256`], check the returned `state` with
//! [`flows::validate_state`], and parse the token response with
//! [`tokens::TokenSet::parse`].
//!
//! Token values are credentials: never log a `TokenSet`, its tokens,
//! or [`tokens::TokenSet::auth_header`] output. `TokenSet`'s `Debug`
//! output redacts token material for exactly this reason.

pub mod flows;
pub mod tokens;

pub use flows::{
    FlowError, GOOGLE_SCOPES, challenge_s256, generate_verifier, google_auth_url, percent_encode,
    url_encode, validate_state,
};
pub use tokens::{TokenError, TokenSet, is_expired};
