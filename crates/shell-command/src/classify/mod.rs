//! Conservative classification of a split shell command.
//!
//! [`classify`] maps a word list (from [`crate::parse::split_words`])
//! to a [`CommandClass`]. The rules, in order:
//!
//! * No words (or an empty first word) → [`CommandClass::Empty`].
//! * Any redirection token (see [`has_redirect`]) →
//!   [`CommandClass::Mutating`]. This is deliberately conservative:
//!   even an input-only redirection (`cat < file`) counts as
//!   mutating until a later execpolicy layer refines it.
//! * `git` is classified by subcommand (after skipping common
//!   global options such as `-C <dir>`): `status`/`log`/`diff`/`show`
//!   are read-only; mutating subcommands such as `commit`/`push`/
//!   `add`/`checkout`/`reset` are mutating; anything else is unknown.
//! * `sed` is mutating only with an in-place flag (`-i`,
//!   `--in-place`, or a short-option cluster containing `i`); a plain
//!   filter invocation is read-only, matching `sed -i` in the
//!   mutating table. `find` is read-only unless a mutating action
//!   (`-delete`, `-exec`, `-fprint`, ...) is present.
//! * Built-in program tables for common read-only and mutating
//!   programs. `echo` (and `printf`) count as read-only here — they
//!   do not modify anything unless redirected, which the redirection
//!   rule catches.
//! * Everything else → [`CommandClass::Unknown`]. Unknown is the
//!   safe default: callers (execpolicy/approval) must not treat an
//!   unrecognised program as read-only.
//!
//! The `program` carried in every non-empty variant is the basename
//! of the first word (`/usr/bin/ls` → `ls`, `./tool` → `tool`).

/// Read-only / mutating / unknown classification of a shell command.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CommandClass {
    /// Recognised read-only program (e.g. `ls`, `git status`).
    ReadOnly {
        /// Basename of the program word.
        program: String,
    },
    /// Recognised mutating program, a mutating `git` subcommand, an
    /// in-place `sed`, a `find` with a mutating action, or any
    /// command carrying a redirection.
    Mutating {
        /// Basename of the program word.
        program: String,
    },
    /// Program (or `git` subcommand) not in any built-in table.
    Unknown {
        /// Basename of the program word.
        program: String,
    },
    /// No words at all.
    Empty,
}

/// Programs that only read (given no redirection, per rule 2) and
/// have no mutating modes worth modelling here. `find` and `sed` are
/// handled by dedicated arms in [`classify`] because some of their
/// flags mutate; `git` is handled by subcommand.
const READ_ONLY_PROGRAMS: &[&str] = &[
    "cat", "echo", "grep", "head", "ls", "printf", "pwd", "rg", "tail", "wc",
];

/// Programs whose normal invocation modifies files or system state.
const MUTATING_PROGRAMS: &[&str] = &[
    "chmod", "chown", "cp", "dd", "install", "ln", "mkdir", "mv", "rm", "rmdir", "tee", "touch",
    "truncate",
];

/// `git` subcommands that only inspect the repository.
const READ_ONLY_GIT_SUBCOMMANDS: &[&str] = &["diff", "log", "show", "status"];

/// `git` subcommands that modify the repository, index, or remotes.
const MUTATING_GIT_SUBCOMMANDS: &[&str] = &[
    "add",
    "am",
    "apply",
    "checkout",
    "cherry-pick",
    "clean",
    "clone",
    "commit",
    "init",
    "merge",
    "mv",
    "pull",
    "push",
    "rebase",
    "reset",
    "revert",
    "rm",
    "stash",
    "switch",
    "tag",
];

/// `find` actions that write files or execute programs.
const MUTATING_FIND_ACTIONS: &[&str] = &[
    "-delete", "-exec", "-execdir", "-fls", "-fprint", "-fprintf", "-ok", "-okdir",
];

fn basename(program: &str) -> String {
    program
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(program)
        .to_owned()
}

fn is_redirect_token(token: &str) -> bool {
    if matches!(token, ">" | ">>" | "<" | "<<" | "<<<" | "&>" | "&>>") {
        return true;
    }
    // Attached forms: `>out`, `>>out`, `<in`, `&>out`, `<&2`.
    if token.starts_with('>') || token.starts_with('<') || token.starts_with("&>") {
        return true;
    }
    // File-descriptor forms: `2>err`, `2>>err`, `0<in`, `2>&1`.
    let rest = token.trim_start_matches(|c: char| c.is_ascii_digit());
    rest.len() != token.len() && (rest.starts_with('>') || rest.starts_with('<'))
}

/// Whether any word is a redirection operator/prefix.
///
/// Detects standalone `>` / `>>` / `<` tokens, attached forms such as
/// `>out` and `>>out`, and file-descriptor forms such as `2>err` and
/// `2>&1`. A `>` embedded mid-word (e.g. the argument `a>b` produced
/// by `echo "a>b"`, quoted or not) is not treated as a redirection
/// token: [`crate::parse::split_words`] does not tokenize operators
/// inside a word, and flagging embedded `>` would misclassify quoted
/// arguments. Unquoted `echo a>b` therefore also escapes detection —
/// a known limitation of word-level classification that the later
/// execpolicy layer must handle if it needs operator-accurate
/// parsing.
pub fn has_redirect(words: &[String]) -> bool {
    words.iter().any(|w| is_redirect_token(w))
}

/// First non-option word after `git`, skipping global options.
/// Options that take a separate value (`-C`, `-c`, `--git-dir`, ...)
/// consume the following word; `--opt=value` forms and boolean
/// options are skipped alone.
fn git_subcommand(words: &[String]) -> Option<&str> {
    let mut i = 1;
    while i < words.len() {
        let word = words[i].as_str();
        if matches!(
            word,
            "-C" | "-c" | "--git-dir" | "--work-tree" | "--namespace" | "--exec-path"
        ) {
            i += 2;
            continue;
        }
        if word.starts_with('-') {
            i += 1;
            continue;
        }
        return Some(word);
    }
    None
}

fn sed_in_place(words: &[String]) -> bool {
    words[1..].iter().any(|w| {
        w.starts_with("--in-place")
            || (w.starts_with('-') && !w.starts_with("--") && w[1..].chars().any(|c| c == 'i'))
    })
}

fn find_mutates(words: &[String]) -> bool {
    words[1..].iter().any(|w| {
        MUTATING_FIND_ACTIONS.contains(&w.as_str())
            || w.starts_with("-fprint=")
            || w.starts_with("-fprintf=")
            || w.starts_with("-fls=")
    })
}

/// Classify a split shell command. See the module docs for the rules.
pub fn classify(words: &[String]) -> CommandClass {
    let Some(first) = words.first() else {
        return CommandClass::Empty;
    };
    if first.trim().is_empty() {
        return CommandClass::Empty;
    }
    let program = basename(first);
    if has_redirect(words) {
        return CommandClass::Mutating { program };
    }
    match program.as_str() {
        "git" => match git_subcommand(words) {
            Some(sub) if READ_ONLY_GIT_SUBCOMMANDS.contains(&sub) => {
                CommandClass::ReadOnly { program }
            }
            Some(sub) if MUTATING_GIT_SUBCOMMANDS.contains(&sub) => {
                CommandClass::Mutating { program }
            }
            _ => CommandClass::Unknown { program },
        },
        "sed" => {
            if sed_in_place(words) {
                CommandClass::Mutating { program }
            } else {
                CommandClass::ReadOnly { program }
            }
        }
        "find" => {
            if find_mutates(words) {
                CommandClass::Mutating { program }
            } else {
                CommandClass::ReadOnly { program }
            }
        }
        _ if READ_ONLY_PROGRAMS.contains(&program.as_str()) => CommandClass::ReadOnly { program },
        _ if MUTATING_PROGRAMS.contains(&program.as_str()) => CommandClass::Mutating { program },
        _ => CommandClass::Unknown { program },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn w(words: &[&str]) -> Vec<String> {
        words.iter().map(|s| (*s).to_owned()).collect()
    }

    fn ro(program: &str) -> CommandClass {
        CommandClass::ReadOnly {
            program: program.to_owned(),
        }
    }

    fn mu(program: &str) -> CommandClass {
        CommandClass::Mutating {
            program: program.to_owned(),
        }
    }

    fn un(program: &str) -> CommandClass {
        CommandClass::Unknown {
            program: program.to_owned(),
        }
    }

    #[test]
    fn empty_words_are_empty() {
        assert_eq!(classify(&[]), CommandClass::Empty);
        assert_eq!(classify(&w(&[""])), CommandClass::Empty);
    }

    #[test]
    fn read_only_programs() {
        for prog in [
            "ls", "cat", "head", "tail", "wc", "grep", "rg", "pwd", "echo", "printf",
        ] {
            assert_eq!(classify(&w(&[prog, "x"])), ro(prog), "{prog}");
        }
        assert_eq!(classify(&w(&["ls", "-la", "/tmp"])), ro("ls"));
        assert_eq!(classify(&w(&["grep", "-rn", "needle", "."])), ro("grep"));
    }

    #[test]
    fn program_is_basename() {
        assert_eq!(classify(&w(&["/usr/bin/ls", "-la"])), ro("ls"));
        assert_eq!(classify(&w(&["/bin/rm", "x"])), mu("rm"));
    }

    #[test]
    fn mutating_programs() {
        for prog in ["rm", "mv", "cp", "mkdir", "touch", "rmdir", "tee", "ln"] {
            assert_eq!(classify(&w(&[prog, "x"])), mu(prog), "{prog}");
        }
    }

    #[test]
    fn git_read_only_subcommands() {
        for sub in ["status", "log", "diff", "show"] {
            assert_eq!(classify(&w(&["git", sub])), ro("git"), "git {sub}");
        }
        assert_eq!(classify(&w(&["git", "log", "--oneline", "-5"])), ro("git"));
        assert_eq!(classify(&w(&["git", "status", "--short"])), ro("git"));
    }

    #[test]
    fn git_mutating_subcommands() {
        for sub in ["commit", "push", "add", "checkout", "reset"] {
            assert_eq!(classify(&w(&["git", sub, "x"])), mu("git"), "git {sub}");
        }
        assert_eq!(classify(&w(&["git", "commit", "-m", "msg"])), mu("git"));
    }

    #[test]
    fn git_global_options_are_skipped() {
        assert_eq!(classify(&w(&["git", "-C", "/repo", "status"])), ro("git"));
        assert_eq!(
            classify(&w(&["git", "--no-pager", "-C", "/repo", "log"])),
            ro("git")
        );
        assert_eq!(classify(&w(&["git", "-C", "/repo", "push"])), mu("git"));
        assert_eq!(
            classify(&w(&["git", "--git-dir=/r/.git", "diff"])),
            ro("git")
        );
    }

    #[test]
    fn git_unknown_subcommand_and_bare_git_are_unknown() {
        assert_eq!(classify(&w(&["git", "frobnicate"])), un("git"));
        assert_eq!(classify(&w(&["git"])), un("git"));
        assert_eq!(classify(&w(&["git", "-C", "/repo"])), un("git"));
    }

    #[test]
    fn redirects_are_mutating_even_for_read_only_programs() {
        assert_eq!(classify(&w(&["echo", "hi", ">", "out"])), mu("echo"));
        assert_eq!(classify(&w(&["echo", "hi", ">out"])), mu("echo"));
        assert_eq!(classify(&w(&["ls", ">>", "log"])), mu("ls"));
        assert_eq!(classify(&w(&["git", "status", ">", "out"])), mu("git"));
        assert_eq!(classify(&w(&["cat", "<", "in"])), mu("cat"));
        assert_eq!(classify(&w(&["grep", "x", "f", "2>", "err"])), mu("grep"));
    }

    #[test]
    fn embedded_redirect_char_in_word_is_not_a_token() {
        assert_eq!(classify(&w(&["echo", "a>b"])), ro("echo"));
        assert!(!has_redirect(&w(&["echo", "a>b"])));
    }

    #[test]
    fn unknown_programs_are_unknown() {
        assert_eq!(classify(&w(&["frobnicate", "--flag"])), un("frobnicate"));
        assert_eq!(classify(&w(&["python3", "-c", "x"])), un("python3"));
        assert_eq!(classify(&w(&["sudo", "ls"])), un("sudo"));
        assert_eq!(classify(&w(&["./script.sh"])), un("script.sh"));
    }

    #[test]
    fn sed_in_place_mutates_plain_sed_reads() {
        assert_eq!(classify(&w(&["sed", "-i", "s/a/b/", "f"])), mu("sed"));
        assert_eq!(classify(&w(&["sed", "-i.bak", "s/a/b/", "f"])), mu("sed"));
        assert_eq!(
            classify(&w(&["sed", "--in-place", "s/a/b/", "f"])),
            mu("sed")
        );
        assert_eq!(classify(&w(&["sed", "-n", "s/a/b/p", "f"])), ro("sed"));
        assert_eq!(classify(&w(&["sed", "s/a/b/", "f"])), ro("sed"));
    }

    #[test]
    fn find_with_mutating_action_mutates() {
        assert_eq!(classify(&w(&["find", ".", "-name", "*.rs"])), ro("find"));
        assert_eq!(classify(&w(&["find", ".", "-delete"])), mu("find"));
        assert_eq!(
            classify(&w(&["find", ".", "-exec", "rm", "{}", ";"])),
            mu("find")
        );
    }

    #[test]
    fn has_redirect_token_forms() {
        for tok in [">", ">>", "<", "<<", "<<<", "&>", "&>>"] {
            assert!(has_redirect(&w(&["echo", "x", tok])), "{tok}");
        }
        for tok in [
            ">out", ">>log", "<in", "&>all", "2>err", "2>>err", "2>&1", "0<in",
        ] {
            assert!(has_redirect(&w(&["echo", tok])), "{tok}");
        }
        assert!(!has_redirect(&w(&["echo", "hello"])));
        assert!(!has_redirect(&w(&["ls", "-la"])));
        assert!(!has_redirect(&[]));
    }
}
