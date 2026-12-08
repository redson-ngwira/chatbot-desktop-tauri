# Integration tests

`live.rs` exercises the crate against a real `git` binary in a
unique temp repository (status, numstat, file diff, log, worktree
add/list, not-a-repo classification). When `git` is unavailable the
live tests return early as a pass with an `eprintln!`; pure-parser
and argv tests live beside each module under `src/`.
