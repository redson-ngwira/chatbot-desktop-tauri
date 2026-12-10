use serde::Serialize;

/// `code_open_preview` result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewOpenedDto {
    pub id: String,
    pub origin: String,
    pub address: String,
}
/// `code_control_preview` result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewControlDto {
    pub action: &'static str,
}
/// `code_close_preview` result.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewCloseDto {
    pub closed: bool,
}
