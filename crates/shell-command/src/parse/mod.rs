//! Splitting a shell command string into words.

/// Errors returned by [`split_words`].
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum ParseError {
    /// A single or double quote was never closed.
    #[error("unmatched quote in shell command")]
    UnmatchedQuote,
}

/// Split `command` into shell words, respecting single/double quotes
/// and backslash escapes. This is word splitting only: shell
/// operators (`>`, `|`, `;`, `&`, ...) are *not* tokenized specially
/// — they appear as words (or parts of words) exactly as written.
/// As in POSIX shells (and `shlex`), a `#` at the start of a word
/// begins a comment that discards the rest of the line, while a `#`
/// inside a word is literal. Classification of operators lives in
/// the `classify` module.
///
/// An empty or whitespace-only command yields `Ok(vec![])`.
/// An unmatched quote yields [`ParseError::UnmatchedQuote`].
pub fn split_words(command: &str) -> Result<Vec<String>, ParseError> {
    if command.trim().is_empty() {
        return Ok(Vec::new());
    }
    // shlex 1.x `split` returns `None` for an unmatched quote;
    // that is the only parse failure mode.
    shlex::split(command).ok_or(ParseError::UnmatchedQuote)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_command_is_empty_vec() {
        assert_eq!(split_words("").unwrap(), Vec::<String>::new());
        assert_eq!(split_words("  \t ").unwrap(), Vec::<String>::new());
    }

    #[test]
    fn splits_plain_words() {
        assert_eq!(
            split_words("ls -la /tmp").unwrap(),
            vec!["ls", "-la", "/tmp"]
        );
    }

    #[test]
    fn respects_double_quotes() {
        assert_eq!(
            split_words(r#"echo "hello world" there"#).unwrap(),
            vec!["echo", "hello world", "there"]
        );
    }

    #[test]
    fn respects_single_quotes() {
        assert_eq!(
            split_words("echo 'a  b' c").unwrap(),
            vec!["echo", "a  b", "c"]
        );
        // Inside single quotes, double quotes are literal.
        assert_eq!(
            split_words(r#"echo 'say "hi"'"#).unwrap(),
            vec!["echo", r#"say "hi""#]
        );
    }

    #[test]
    fn respects_backslash_escapes() {
        assert_eq!(split_words(r"echo a\ b").unwrap(), vec!["echo", "a b"]);
        assert_eq!(split_words(r#"echo \"x\""#).unwrap(), vec!["echo", "\"x\""]);
    }

    #[test]
    fn quoted_empty_string_is_a_word() {
        assert_eq!(split_words(r#"echo "" x"#).unwrap(), vec!["echo", "", "x"]);
    }

    #[test]
    fn hash_at_word_start_is_comment_hash_inside_word_is_literal() {
        assert_eq!(
            split_words("echo hi # comment").unwrap(),
            vec!["echo", "hi"]
        );
        assert_eq!(split_words("echo a#b").unwrap(), vec!["echo", "a#b"]);
    }

    #[test]
    fn unmatched_quote_is_error() {
        assert_eq!(
            split_words("echo \"unterminated"),
            Err(ParseError::UnmatchedQuote)
        );
        assert_eq!(
            split_words("echo 'unterminated"),
            Err(ParseError::UnmatchedQuote)
        );
    }
}
