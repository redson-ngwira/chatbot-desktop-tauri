//! AST/structural search for exactly one pinned grammar (RP-U21,
//! SE-11): bash invocation shapes via tree-sitter. The F22 experiment
//! (starting point per spec: invocation parsing for bash/PowerShell,
//! eng-02's verified Codex use) parsed fixtures with this pin —
//! `program > pipeline > command(command_name, args…)` with
//! `has_error == false` — proving the occasion for *structural
//! parsing*, not code understanding. Versions pinned together:
//! `tree-sitter` 0.25 (lock 0.25.10) + `tree-sitter-bash` 0.25
//! (lock 0.25.1). No second grammar joins without a new experiment.

use crate::search::{MAX_EXCERPT_CHARS, SearchError};
use std::fmt;

/// The one advertised grammar id (SE-11 capability advertisement).
pub const STRUCTURAL_GRAMMAR: &str = "bash";
/// Structural pattern bound, symmetric with the regex bound (SE-10).
pub const MAX_STRUCTURAL_PATTERN_CHARS: usize = 512;
const MAX_STRUCTURAL_REASON_CHARS: usize = 256;

#[derive(Debug, Clone, PartialEq, Eq)]
enum Token {
    Literal(String),
    Wildcard,
}

fn classify(text: &str) -> Token {
    let rest = text.strip_prefix('$');
    let is_wild = rest.is_some_and(|name| {
        !name.is_empty()
            && name
                .chars()
                .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
            && name
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_uppercase() || c == '_')
    });
    if is_wild {
        Token::Wildcard
    } else {
        Token::Literal(text.to_owned())
    }
}

impl Token {
    fn matches(&self, actual: &str) -> bool {
        match self {
            Token::Wildcard => true,
            Token::Literal(literal) => literal == actual,
        }
    }
}

/// One structural hit inside a source text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StructuralHit {
    pub line: usize,
    pub column: usize,
    pub excerpt: String,
}

/// A parsed structural template: the first bash `command` node of the
/// pattern. `$NAME` tokens (uppercase metavariables) match any single
/// argument node; literal tokens must equal the argument source text.
/// Template arguments match a prefix of the invocation's arguments:
/// template arg *i* must match invocation arg *i*, and extra invocation
/// args beyond the template are ignored.
pub struct StructuralTemplate {
    name: Token,
    args: Vec<Token>,
    parser: tree_sitter::Parser,
}

#[derive(Debug)]
pub struct StructuralPatternError {
    reason: String,
}

impl fmt::Display for StructuralPatternError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "invalid structural pattern: {}", self.reason)
    }
}

impl std::error::Error for StructuralPatternError {}

fn invalid(reason: &str) -> SearchError {
    SearchError::InvalidStructuralPattern {
        reason: reason.chars().take(MAX_STRUCTURAL_REASON_CHARS).collect(),
    }
}

fn first_command<'tree>(node: tree_sitter::Node<'tree>) -> Option<tree_sitter::Node<'tree>> {
    if node.kind() == "command" {
        return Some(node);
    }
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        if let Some(found) = first_command(child) {
            return Some(found);
        }
    }
    None
}

/// Source texts of a command node's name + argument tokens, in order.
/// Non-name named children are the arguments (words, strings,
/// expansions); redirections live outside `command` (under
/// `redirected_statement`) in this grammar.
fn command_tokens(node: tree_sitter::Node<'_>, source: &[u8]) -> Vec<String> {
    let mut cursor = node.walk();
    node.named_children(&mut cursor)
        .filter_map(|child| child.utf8_text(source).ok().map(ToOwned::to_owned))
        .collect()
}

fn bash_parser() -> Result<tree_sitter::Parser, SearchError> {
    let mut parser = tree_sitter::Parser::new();
    parser
        .set_language(&tree_sitter_bash::LANGUAGE.into())
        .map_err(|_| invalid("pinned bash grammar failed to load"))?;
    Ok(parser)
}

impl StructuralTemplate {
    /// Parse a structural pattern (a bash snippet holding at least one
    /// command invocation). Named errors only — never a literal
    /// fallback, never a fake AST result (SE-11).
    pub fn parse(pattern: &str) -> Result<Self, SearchError> {
        if pattern.is_empty() {
            return Err(invalid("structural pattern is empty"));
        }
        let chars = pattern.chars().count();
        if chars > MAX_STRUCTURAL_PATTERN_CHARS {
            return Err(SearchError::StructuralPatternTooLong {
                chars,
                max: MAX_STRUCTURAL_PATTERN_CHARS,
            });
        }
        if pattern.contains(['\n', '\r']) {
            return Err(SearchError::InvalidQuery {
                reason: "line breaks cannot match within a line",
            });
        }
        let mut parser = bash_parser()?;
        let tree = parser
            .parse(pattern, None)
            .ok_or_else(|| invalid("pattern did not parse"))?;
        let root = tree.root_node();
        if root.has_error() {
            return Err(invalid("pattern does not parse as bash"));
        }
        let command =
            first_command(root).ok_or_else(|| invalid("pattern holds no command invocation"))?;
        let tokens = command_tokens(command, pattern.as_bytes());
        let (name, args) = tokens
            .split_first()
            .ok_or_else(|| invalid("pattern command has no name"))?;
        Ok(Self {
            name: classify(name),
            args: args.iter().map(|arg| classify(arg)).collect(),
            parser,
        })
    }

    fn command_matches(&self, tokens: &[String]) -> bool {
        let Some((name, args)) = tokens.split_first() else {
            return false;
        };
        self.name.matches(name)
            && self.args.len() <= args.len()
            && self
                .args
                .iter()
                .zip(args)
                .all(|(template, actual)| template.matches(actual))
    }

    /// Every matching invocation in `text`, in source order.
    pub fn matches_in(&mut self, text: &str) -> Vec<StructuralHit> {
        let Some(tree) = self.parser.parse(text, None) else {
            return Vec::new();
        };
        let mut hits = Vec::new();
        collect_commands(tree.root_node(), text, self, &mut hits);
        hits
    }
}

fn collect_commands(
    node: tree_sitter::Node<'_>,
    text: &str,
    template: &StructuralTemplate,
    hits: &mut Vec<StructuralHit>,
) {
    if node.kind() == "command" && template.command_matches(&command_tokens(node, text.as_bytes()))
    {
        hits.push(hit_at(text, node.start_byte()));
    }
    let mut cursor = node.walk();
    for child in node.children(&mut cursor) {
        collect_commands(child, text, template, hits);
    }
}

fn hit_at(text: &str, byte: usize) -> StructuralHit {
    let before = &text[..byte.min(text.len())];
    let line_start = before.rfind('\n').map_or(0, |index| index + 1);
    let line_end = text[byte..]
        .find('\n')
        .map_or(text.len(), |index| byte + index);
    let line_text = &text[line_start..line_end];
    let column = before[line_start..].chars().count() + 1;
    let line = before.matches('\n').count() + 1;
    let excerpt: String = line_text
        .trim()
        .chars()
        .take(MAX_EXCERPT_CHARS)
        .collect::<String>()
        .trim()
        .to_owned();
    StructuralHit {
        line,
        column,
        excerpt,
    }
}

/// True when `posix` names a bash source the pinned grammar claims.
pub fn is_bash_path(posix: &str) -> bool {
    posix.ends_with(".sh") || posix.ends_with(".bash")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn template_matches_invocations_by_shape() {
        let mut template = StructuralTemplate::parse("curl $URL").unwrap();
        let hits = template.matches_in("curl -s https://example.test\ncurl $OTHER\ntar xz\n");
        // Prefix rule: `curl $URL` matches `curl $OTHER` (one arg);
        // `curl -s https://…` has first arg `-s`, which the wildcard
        // also matches — both are invocation-shape hits, stated.
        assert_eq!(hits.len(), 2);
        assert_eq!((hits[0].line, hits[0].column), (1, 1));
        assert_eq!(hits[1].line, 2);
    }

    #[test]
    fn literal_args_must_match_and_name_wildcard_works() {
        let mut template = StructuralTemplate::parse("$CMD -s").unwrap();
        assert_eq!(
            template.matches_in("curl -s x\ncurl -v x\n").len(),
            1,
            "literal -s arg only"
        );
        let mut by_name = StructuralTemplate::parse("tar xz").unwrap();
        assert_eq!(by_name.matches_in("tar xz\ntar -tv\n").len(), 1);
    }

    #[test]
    fn invalid_patterns_are_named_never_literal() {
        assert!(matches!(
            StructuralTemplate::parse(""),
            Err(SearchError::InvalidStructuralPattern { .. })
        ));
        assert!(matches!(
            StructuralTemplate::parse("just words here"),
            Ok(_) | Err(SearchError::InvalidStructuralPattern { .. })
        ));
        let long = "curl ".to_owned() + &"a".repeat(600);
        assert!(matches!(
            StructuralTemplate::parse(&long),
            Err(SearchError::StructuralPatternTooLong { .. })
        ));
    }
}
