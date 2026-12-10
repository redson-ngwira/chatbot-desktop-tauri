//! Session rollout recording and replay.
//!
//! A rollout is an append-only JSON Lines log of one session: each line
//! is a [`RolloutEvent`] with a monotonically increasing `seq` assigned
//! by [`RolloutWriter`]. [`RolloutReader`] reads the log back and
//! [`replay`] reduces events to their kinds in order. This crate is the
//! on-disk record/replay seam only; it does not execute events.

pub mod recorder;
pub mod replay;

pub use recorder::{Result, RolloutError, RolloutEvent, RolloutWriter};
pub use replay::{RolloutReader, replay};

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::path::{Path, PathBuf};

    fn temp_rollout(tag: &str) -> PathBuf {
        let unique = format!(
            "redchats-rollout-{tag}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("clock after epoch")
                .as_nanos()
        );
        let dir = std::env::temp_dir().join(unique);
        std::fs::create_dir_all(&dir).expect("create temp dir");
        dir.join("rollout.jsonl")
    }

    fn cleanup(path: &Path) {
        if let Some(dir) = path.parent() {
            let _ = std::fs::remove_dir_all(dir);
        }
    }

    #[test]
    fn writes_three_events_and_reads_back_seqs_1_to_3() {
        let path = temp_rollout("write3");
        let mut writer = RolloutWriter::open(&path).expect("open writer");
        assert_eq!(writer.append("started", json!({"id": 1})).unwrap(), 1);
        assert_eq!(writer.append("thought", json!({"text": "hi"})).unwrap(), 2);
        assert_eq!(writer.append("finished", json!({"ok": true})).unwrap(), 3);
        drop(writer);

        let events = RolloutReader::read(&path).expect("read back");
        assert_eq!(events.len(), 3);
        assert_eq!(
            events.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![1, 2, 3]
        );
        assert_eq!(
            events.iter().map(|e| e.kind.as_str()).collect::<Vec<_>>(),
            vec!["started", "thought", "finished"]
        );
        assert_eq!(events[1].payload, json!({"text": "hi"}));
        assert_eq!(replay(&events), vec!["started", "thought", "finished"]);
        cleanup(&path);
    }

    #[test]
    fn reopening_continues_the_sequence() {
        let path = temp_rollout("reopen");
        {
            let mut writer = RolloutWriter::open(&path).expect("open writer");
            assert_eq!(writer.append("a", json!(null)).unwrap(), 1);
            assert_eq!(writer.append("b", json!(null)).unwrap(), 2);
        }
        {
            let mut writer = RolloutWriter::open(&path).expect("reopen writer");
            assert_eq!(writer.next_seq(), 3);
            assert_eq!(writer.append("c", json!(null)).unwrap(), 3);
        }
        let events = RolloutReader::read(&path).expect("read back");
        assert_eq!(
            events.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![1, 2, 3]
        );
        cleanup(&path);
    }

    #[test]
    fn malformed_middle_line_is_a_loud_error_with_line_number() {
        let path = temp_rollout("malformed");
        let good = serde_json::to_string(&RolloutEvent {
            seq: 1,
            kind: "started".to_owned(),
            payload: json!(null),
        })
        .unwrap();
        std::fs::write(&path, format!("{good}\nnot json\n{good}\n")).expect("seed file");

        let err = RolloutReader::read(&path).expect_err("malformed line must fail");
        match err {
            RolloutError::MalformedLine { line, .. } => assert_eq!(line, 2),
            other => panic!("expected MalformedLine, got {other:?}"),
        }
        cleanup(&path);
    }

    #[test]
    fn trailing_empty_lines_are_tolerated() {
        let path = temp_rollout("trailing");
        let mut writer = RolloutWriter::open(&path).expect("open writer");
        writer.append("only", json!(1)).unwrap();
        drop(writer);
        // Writer ends each line with \n; add extra blank lines on top.
        let mut contents = std::fs::read_to_string(&path).unwrap();
        contents.push_str("\n\n");
        std::fs::write(&path, contents).unwrap();

        let events = RolloutReader::read(&path).expect("read back");
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].kind, "only");
        cleanup(&path);
    }
}
