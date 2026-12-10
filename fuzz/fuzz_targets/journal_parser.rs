#![no_main]
//! RP-U13 journal-parser fuzz target: arbitrary bytes into
//! `EditJournal::parse` (size/version/record/digest gates). Logic in
//! `redchats_code_fuzz::journal_probe`; smoke-tested over the seed
//! corpus by tests/smoke.rs under plain cargo.
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = redchats_code_fuzz::journal_probe(data);
});
