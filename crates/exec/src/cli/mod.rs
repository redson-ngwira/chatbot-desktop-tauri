//! Command-line word parsing for exec requests.
//!
//! [`parse_words`] is a thin, fallible wrapper over
//! `redchats-shell-command`'s splitter: quotes and backslash escapes
//! are honoured, but shell operators (`>`, `|`, `;`, ...) are *not*
//! tokenized specially — they come back as ordinary words for the
//! policy/classification layer to reject or prompt on.

use crate::ExecError;

pub use redchats_shell_command::split_words;

/// Split a command string into words ready for
/// [`crate::run_noninteractive`].
///
/// An empty or whitespace-only command yields an empty word list
/// (which `run_noninteractive` then rejects as
/// [`ExecError::EmptyCommand`]). An unmatched quote yields
/// [`ExecError::Parse`].
pub fn parse_words(command: &str) -> Result<Vec<String>, ExecError> {
    Ok(split_words(command)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_plain_and_quoted_words() {
        assert_eq!(
            parse_words("echo hello world").expect("plain words"),
            vec!["echo".to_owned(), "hello".to_owned(), "world".to_owned()]
        );
        assert_eq!(
            parse_words(r#"echo "hello world""#).expect("quoted words"),
            vec!["echo".to_owned(), "hello world".to_owned()]
        );
    }

    #[test]
    fn empty_command_is_empty_word_list() {
        assert_eq!(parse_words("  ").expect("blank"), Vec::<String>::new());
    }

    #[test]
    fn unmatched_quote_is_parse_error() {
        assert!(matches!(
            parse_words(r#"echo "unterminated"#),
            Err(ExecError::Parse(_))
        ));
    }
}
