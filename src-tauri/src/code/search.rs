use std::path::Path;

pub(super) use redchats_code_search::{relative, source, walk};

pub(super) fn read_range(
    root: &Path,
    target: &Path,
    start: Option<usize>,
    count: Option<usize>,
) -> Result<String, String> {
    let (text, partial) = redchats_code_search::read_prefix(root, target)?;
    let mut result = super::files::read_lines(&text, start, count)?;
    if partial {
        result.push_str("\nThis file exceeds 4 MiB. Only its first 4 MiB were available.");
    }
    Ok(result)
}
