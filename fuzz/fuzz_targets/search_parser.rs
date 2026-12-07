#![no_main]
//! RP-U13 search-parser fuzz target: first line is the literal query,
//! remaining lines are include patterns — into `IncludeFilter::new`,
//! glob matching, and `find_paths` query validation. Logic in
//! `redchats_code_fuzz::search_probe`.
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = redchats_code_fuzz::search_probe(data);
});
