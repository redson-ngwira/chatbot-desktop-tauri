#![no_main]
//! RP-U13 path-parser fuzz target: arbitrary text as a
//! project-relative path into the code-core fence (`resolve`).
//! Logic in `redchats_code_fuzz::path_probe`.
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = redchats_code_fuzz::path_probe(data);
});
