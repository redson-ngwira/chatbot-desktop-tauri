# Integration tests

`file_search.rs` covers the crate behaviour end to end through the
public API with unique temp-dir fixtures (`std::env::temp_dir()`,
pid + nanos + counter, removed on drop): nested walks excluding
`target`/`.git`/`node_modules`/hidden entries, case-insensitive
file-name search, result/match caps, substring and regex grep with
line numbers, binary (NUL in the first 8 KiB) and >1 MiB skips,
typed `InvalidRegex`/`RootMissing` errors, symlink
non-following (unix), and `GrepMatch` serialization.
