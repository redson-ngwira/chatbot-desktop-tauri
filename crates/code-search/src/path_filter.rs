const GENERATED: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    "build",
    "vendor",
    "__pycache__",
];

const CREDENTIAL_NAMES: &[&str] = &["id_rsa", "id_ed25519", "credentials", "service-account"];

pub fn excluded(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    GENERATED.contains(&lower.as_str())
        || CREDENTIAL_NAMES.iter().any(|part| lower.contains(part))
        || (lower.starts_with('.') && lower != ".env.example")
        || lower.ends_with(".pem")
        || lower.ends_with(".key")
        || lower.ends_with(".p12")
}
