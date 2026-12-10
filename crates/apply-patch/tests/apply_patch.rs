//! Integration tests for `redchats-apply-patch`, exercising only the
//! public API.

use redchats_apply_patch::{PatchError, apply_search_replace, apply_unified_diff};

#[test]
fn single_hunk_adds_lines() {
    let original = "one\ntwo\nthree\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,3 +1,4 @@
 one
+inserted
 two
 three
";
    assert_eq!(
        apply_unified_diff(original, patch).unwrap(),
        "one\ninserted\ntwo\nthree\n"
    );
}

#[test]
fn single_hunk_removes_and_changes_lines() {
    let original = "alpha\nbeta\ngamma\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,3 +1,2 @@
 alpha
-beta
-gamma
+delta
";
    assert_eq!(
        apply_unified_diff(original, patch).unwrap(),
        "alpha\ndelta\n"
    );
}

#[test]
fn context_lines_are_checked_and_kept() {
    let original = "keep\nchange me\nkeep too\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -2,1 +2,1 @@
-change me
+changed
";
    assert_eq!(
        apply_unified_diff(original, patch).unwrap(),
        "keep\nchanged\nkeep too\n"
    );
}

#[test]
fn multi_hunk_applies_with_drift() {
    let original = "l1\nl2\nl3\nl4\nl5\nl6\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,2 +1,3 @@
 l1
+new
 l2
@@ -5,2 +6,2 @@
 l5
-l6
+l6 changed
";
    assert_eq!(
        apply_unified_diff(original, patch).unwrap(),
        "l1\nnew\nl2\nl3\nl4\nl5\nl6 changed\n"
    );
}

#[test]
fn multi_hunk_net_removal_drift() {
    let original = "a\nb\nc\nd\ne\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,3 +1,1 @@
 a
-b
-c
@@ -5,1 +3,1 @@
-e
+E
";
    assert_eq!(apply_unified_diff(original, patch).unwrap(), "a\nd\nE\n");
}

#[test]
fn offset_drift_mismatch_is_context_error() {
    let original = "one\ntwo\nthree\n";
    // Claims original line 2 but context says "one": exact matching
    // refuses instead of fuzzing to wherever "one" is.
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -2,2 +2,2 @@
 one
 two
";
    assert_eq!(
        apply_unified_diff(original, patch),
        Err(PatchError::ContextMismatch {
            hunk: 0,
            line: 2,
            expected: "one".to_owned(),
            found: Some("two".to_owned()),
        })
    );
}

#[test]
fn inconsistent_new_start_is_out_of_range() {
    let original = "one\ntwo\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,1 +5,1 @@
-one
+1
";
    assert_eq!(
        apply_unified_diff(original, patch),
        Err(PatchError::HunkOutOfRange { hunk: 0, line: 1 })
    );
}

#[test]
fn hunk_beyond_eof_is_out_of_range() {
    let original = "one\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -9,1 +9,1 @@
-nine
+9
";
    assert_eq!(
        apply_unified_diff(original, patch),
        Err(PatchError::HunkOutOfRange { hunk: 0, line: 9 })
    );
}

#[test]
fn removed_line_mismatch_reports_found_text() {
    let original = "one\ntwo\n";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,2 +1,1 @@
 one
-WRONG
";
    assert_eq!(
        apply_unified_diff(original, patch),
        Err(PatchError::ContextMismatch {
            hunk: 0,
            line: 2,
            expected: "WRONG".to_owned(),
            found: Some("two".to_owned()),
        })
    );
}

#[test]
fn no_newline_marker_preserves_missing_trailing_newline() {
    let original = "one\ntwo";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,2 +1,2 @@
 one
-two
\\ No newline at end of file
+TWO
\\ No newline at end of file
";
    assert_eq!(apply_unified_diff(original, patch).unwrap(), "one\nTWO");
}

#[test]
fn no_newline_marker_on_non_final_line_is_malformed() {
    let original = "one\ntwo";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,2 +1,3 @@
 one
 two
\\ No newline at end of file
+three
";
    // A no-newline marker is only meaningful on the final line; here
    // `three` would follow the marked line, so the patch is rejected
    // instead of silently joining the two lines.
    assert!(matches!(
        apply_unified_diff(original, patch),
        Err(PatchError::MalformedPatch { .. })
    ));
}

#[test]
fn adding_trailing_newline_removes_marker() {
    // Original lacks the trailing newline; the patch removes the
    // marked last line and adds it back unmarked, gaining `\n`.
    let original = "one\ntwo";
    let patch = "\
--- a/file.txt
+++ b/file.txt
@@ -1,2 +1,2 @@
 one
-two
\\ No newline at end of file
+two
";
    assert_eq!(apply_unified_diff(original, patch).unwrap(), "one\ntwo\n");
}

#[test]
fn malformed_hunk_header_is_error() {
    let original = "one\n";
    for bad in [
        "@@ -x,1 +1,1 @@",
        "@@ -1,1 +1,1,1 @@",
        "@@ -1,1 +1,1",
        "@ -1,1 +1,1 @@",
        "@@ 1,1 1,1 @@",
    ] {
        let patch = format!("--- a/f.txt\n+++ b/f.txt\n{bad}\n one\n");
        assert!(
            matches!(
                apply_unified_diff(original, &patch),
                Err(PatchError::MalformedPatch { .. })
            ),
            "header {bad:?} should be malformed"
        );
    }
}

#[test]
fn missing_file_headers_are_malformed() {
    let patch = "@@ -1,1 +1,1 @@\n-one\n+1\n";
    assert!(matches!(
        apply_unified_diff("one\n", patch),
        Err(PatchError::MalformedPatch { .. })
    ));
}

#[test]
fn missing_plus_header_is_malformed() {
    let patch = "--- a/f.txt\n one\n";
    assert!(matches!(
        apply_unified_diff("one\n", patch),
        Err(PatchError::MalformedPatch { .. })
    ));
}

#[test]
fn empty_patch_is_error() {
    assert_eq!(apply_unified_diff("one\n", ""), Err(PatchError::EmptyPatch));
    assert_eq!(
        apply_unified_diff("one\n", "  \n\t\n"),
        Err(PatchError::EmptyPatch)
    );
    // Headers but no hunks.
    assert_eq!(
        apply_unified_diff("one\n", "--- a/f.txt\n+++ b/f.txt\n"),
        Err(PatchError::EmptyPatch)
    );
}

#[test]
fn multiple_distinct_files_are_rejected() {
    let original = "one\n";
    let patch = "\
--- a/one.txt
+++ b/one.txt
@@ -1,1 +1,1 @@
-one
+1
--- a/two.txt
+++ b/two.txt
@@ -1,1 +1,1 @@
-one
+1
";
    assert_eq!(
        apply_unified_diff(original, patch),
        Err(PatchError::MultipleFiles {
            first: "one.txt".to_owned(),
            second: "two.txt".to_owned(),
        })
    );
}

#[test]
fn repeated_sections_for_same_file_apply_sequentially() {
    let original = "one\ntwo\n";
    let patch = "\
--- a/f.txt
+++ b/f.txt
@@ -1,1 +1,1 @@
-one
+ONE
--- a/f.txt
+++ b/f.txt
@@ -2,1 +2,1 @@
-two
+TWO
";
    assert_eq!(apply_unified_diff(original, patch).unwrap(), "ONE\nTWO\n");
}

#[test]
fn git_preamble_lines_are_tolerated() {
    let original = "one\n";
    let patch = "\
diff --git a/f.txt b/f.txt
index 1234567..89abcde 100644
--- a/f.txt
+++ b/f.txt
@@ -1,1 +1,1 @@
-one
+1
";
    assert_eq!(apply_unified_diff(original, patch).unwrap(), "1\n");
}

#[test]
fn new_file_from_empty_content() {
    let patch = "\
--- /dev/null
+++ b/new.txt
@@ -0,0 +1,2 @@
+hello
+world
";
    assert_eq!(apply_unified_diff("", patch).unwrap(), "hello\nworld\n");
}

#[test]
fn delete_all_lines() {
    let original = "hello\nworld\n";
    let patch = "\
--- a/f.txt
+++ /dev/null
@@ -1,2 +0,0 @@
-hello
-world
";
    assert_eq!(apply_unified_diff(original, patch).unwrap(), "");
}

#[test]
fn pure_insertion_after_line() {
    let original = "one\nthree\n";
    let patch = "\
--- a/f.txt
+++ b/f.txt
@@ -1,0 +2,1 @@
+two
";
    assert_eq!(
        apply_unified_diff(original, patch).unwrap(),
        "one\ntwo\nthree\n"
    );
}

#[test]
fn omitted_counts_default_to_one() {
    let original = "one\ntwo\n";
    let patch = "\
--- a/f.txt
+++ b/f.txt
@@ -2 +2 @@
-two
+TWO
";
    assert_eq!(apply_unified_diff(original, patch).unwrap(), "one\nTWO\n");
}

#[test]
fn hunk_count_mismatch_is_malformed() {
    let original = "one\ntwo\n";
    // Header promises two old lines but the hunk ends after one.
    let patch = "\
--- a/f.txt
+++ b/f.txt
@@ -1,2 +1,1 @@
 one
";
    assert!(matches!(
        apply_unified_diff(original, patch),
        Err(PatchError::MalformedPatch { .. })
    ));
}

#[test]
fn search_replace_unique_occurrence() {
    assert_eq!(
        apply_search_replace("hello world\n", "world", "there").unwrap(),
        "hello there\n"
    );
    // Non-overlapping counting: "aa" occurs once in "aaa".
    assert_eq!(apply_search_replace("aaa", "aa", "b").unwrap(), "ba");
}

#[test]
fn search_replace_not_found() {
    assert_eq!(
        apply_search_replace("hello\n", "missing", "x"),
        Err(PatchError::NotFound)
    );
}

#[test]
fn search_replace_multiple_occurrences_reports_count() {
    assert_eq!(
        apply_search_replace("x and x and x", "x", "y"),
        Err(PatchError::MultipleOccurrences { count: 3 })
    );
}

#[test]
fn search_replace_empty_find_is_error() {
    assert_eq!(
        apply_search_replace("hello", "", "x"),
        Err(PatchError::EmptyFind)
    );
}

#[test]
fn search_replace_with_empty_replacement_deletes() {
    assert_eq!(
        apply_search_replace("hello world", " world", "").unwrap(),
        "hello"
    );
}
