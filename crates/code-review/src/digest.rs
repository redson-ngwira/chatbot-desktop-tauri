//! Content-digest CAS upgrade (RP-J3, PLAN F21-T3): an additive
//! optional `beforeDigest` (hex SHA-256 of the `before` bytes) per
//! journal record. `VERSION` stays 1; records written before this
//! change have no digest and fall back to plaintext snapshot equality
//! (the ≤64 KiB digest-equivalent check that predates this module).
//! New records write the digest, and the apply CAS checks digest
//! equality under the journal lock **in addition to** snapshot
//! equality — never instead of it, and mtime is never used.
//!
//! Honesty (RP-J3): this content digest is not `scope_digest`.
//! `scope_digest`/`root_digest` (in `redchats-code-core`) are *naming*
//! digests for journal/lock file names; `beforeDigest` binds one
//! record to the exact baseline bytes it was staged against. A
//! well-formed-but-wrong digest (or one that no longer matches the
//! baseline) fails the CAS closed; a malformed one is rejected at
//! journal parse. Digest computation reuses code-core's pinned
//! `sha256_hex` — never reimplemented here.

use crate::journal::JournalError;
use redchats_code_core::paths::sha256_hex;

/// The recorded content digest for a baseline side: `Some(hex)` when
/// the baseline exists, `None` for an absent file (creation). Absence
/// CAS stays snapshot equality over `None`, which is exact.
pub fn before_digest_of(before: Option<&str>) -> Option<String> {
    before.map(|text| sha256_hex(text.as_bytes()))
}

/// A well-formed content digest is exactly 64 lowercase hex chars —
/// the shape `before_digest_of` writes. Anything else at parse/append
/// time is corruption, refused loudly instead of trusted.
pub fn is_well_formed_digest(digest: &str) -> bool {
    digest.len() == 64
        && digest
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Validate one record's digest at load/append (RP-J3): absent is a
/// legacy record (Ok); present-but-malformed is corruption.
pub fn validate_record_digest(digest: Option<&str>) -> Result<(), JournalError> {
    match digest {
        Some(digest) if !is_well_formed_digest(digest) => Err(JournalError::Invalid {
            field: "beforeDigest",
        }),
        _ => Ok(()),
    }
}

/// Digest side of the CAS: no recorded digest (legacy record, or a
/// creation baseline) imposes no digest constraint; a recorded digest
/// must equal the digest of the disk side exactly (absent disk fails).
pub fn digest_matches(record_digest: Option<&str>, disk: Option<&str>) -> bool {
    match record_digest {
        None => true,
        Some(expected) => disk.is_some_and(|text| sha256_hex(text.as_bytes()) == expected),
    }
}

/// Full baseline CAS (RP-J3): plaintext snapshot equality **and**,
/// when the record carries a digest, digest equality. Both halves are
/// cheap at ≤64 KiB; the digest is insurance against a baseline whose
/// bytes were touched under a snapshot-equal disguise (and against a
/// corrupted recorded digest), not a downgrade of the snapshot check.
pub fn cas_matches(before: Option<&str>, before_digest: Option<&str>, disk: Option<&str>) -> bool {
    before == disk && digest_matches(before_digest, disk)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn digest_of_known_vector_and_absence() {
        // SHA-256("abc") — the FIPS 180 example vector.
        assert_eq!(
            before_digest_of(Some("abc")).as_deref(),
            Some("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        );
        assert_eq!(before_digest_of(None), None);
    }

    #[test]
    fn legacy_records_fall_back_to_snapshot_equality() {
        assert!(cas_matches(Some("a\n"), None, Some("a\n")));
        assert!(!cas_matches(Some("a\n"), None, Some("b\n")));
        assert!(cas_matches(None, None, None));
        assert!(!cas_matches(None, None, Some("x")));
    }

    #[test]
    fn recorded_digest_must_match_disk_exactly() {
        let digest = before_digest_of(Some("base\n")).unwrap();
        assert!(cas_matches(Some("base\n"), Some(&digest), Some("base\n")));
        assert!(!cas_matches(Some("base\n"), Some(&digest), Some("base2\n")));
        assert!(!cas_matches(Some("base\n"), Some(&digest), None));
        // A well-formed but wrong digest fails closed even when the
        // snapshot side matches (tampered/corrupt recorded digest).
        let wrong = "0".repeat(64);
        assert!(!cas_matches(Some("base\n"), Some(&wrong), Some("base\n")));
    }

    #[test]
    fn well_formed_digest_shape_is_64_lowercase_hex() {
        let digest = before_digest_of(Some("x")).unwrap();
        assert!(is_well_formed_digest(&digest));
        assert!(!is_well_formed_digest("xyz"));
        assert!(!is_well_formed_digest(&"A".repeat(64)));
        assert!(!is_well_formed_digest(&"a".repeat(63)));
        assert!(!is_well_formed_digest(&"g".repeat(64)));
    }
}
