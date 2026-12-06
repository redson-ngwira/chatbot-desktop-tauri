# Decision records

Home for lite decision notes (practices P3, Folder 16a seam, Phase 0).
Notes live here before the folder that implements them starts, so a later
folder never implements against chat prose alone. One note per decision;
notes are short enough to read in five minutes.

## Lifecycle

- `Status: proposed` — filed for review; no implementation may rely on it
  as settled until it is accepted.
- `Status: accepted` — the decision stands. Implementation follows in the
  folder named in the note.
- `Status: superseded` — replaced by a newer note. Supersede by filing a
  new note that links the old one and states what changes; **never rewrite
  history** in the old note beyond adding a supersession link/date.
- A proposal note (backend request, unratified contract) stays `proposed`
  until its gate is decided in the note itself. Recording a verdict that
  was not taken is a defect.
- Later evidence is appended as a dated addendum, not by editing the
  original decision text (Folder 16b appends outcome addenda).

## When a note is required

File or update a note **in the same PR** that makes the change when a PR:

- changes the review-journal format, IndexedDB keys, or layout-key shape;
- adds or changes a Tauri command name or argument shape, including
  worktree creation (`code_worktree_create`) or any new `code_*` command;
- changes cookie handling, Tauri capability/permission files (research
  gap c), or the `"main"`-webview gate;
- changes Code tool semantics, approval-ticket semantics, or sandbox ≠
  approval policy;
- changes the error-contract shape (errors E1, audit X-02/X-03/X-04);
- changes the keymap override format or reserved strokes (keyboard K8/K10);
- changes the fixture-secret policy or redaction ruleset version (gap d),
  or a redaction scanner/tool choice is made (practices P5);
- records a C-OBJECT choice (object-safe trait vs generic bound) for a
  Rust seam, or an SBPL/token choice in the PR that lands it;
- adds a dependency (inspect-before-adding checklist in `_template.md`,
  licence and free-tier evidence recorded — practices P5);
- adopts a wholesale external protocol (app-server/ACP class) — adoption
  requires a superseding note; rejected adoptions are recorded too;
- closes a research-gap or blocker item (D-LOCAL, B-PLAN, B-CAT class).

Gate notes for a crate are filed in that crate's own PR via this home,
never held for Folder 16b. Frozen names/shapes themselves live in
`docs/code-rewrite-p0.md` and PLAN §1; notes record the *decision*, they
do not restate the frozen list.

## Note rules

- File name: `YYYY-MM-DD-<slug>.md` (date the decision was recorded).
- **≤1,200 words per note** (counted at review, `wc -w`).
- Mandatory sections (see `_template.md`): Status header, Context,
  Decision, `## Alternatives considered`, Consequences, Evidence tier,
  supersession fields. A note without Alternatives considered is incomplete.
- Evidence tiers are stated honestly: a recorded decision is not
  implementation, and neither is live verification.

## Index

| Note | Summary |
|---|---|
| `2026-12-06-freeze-signoff.md` | User agreement 2026-12-06 to PLAN §1 pins as revised (31 firm + conditional + spill + terminal) and §8 counts; B0 cleared. |
| `2026-12-06-local-profile-decision.md` | D-LOCAL=B: drop local profile; backend provides inference, account-only transport. |
| `2026-12-06-api-error-contract.md` | E1 single-source lowercase error taxonomy; additive `ApiEvent::Error` wire shape; `willRetry` TS-only. |
| `2026-12-06-keyboard-remapping-decision.md` | K8 single-chord remapping MVP accepted; vim/emacs, interrupt+send, and multi-stroke remapping rejected. |
| `2026-12-06-backend-plan-modality-request.md` | P13 proposal to backend for B-PLAN Plan/todo shapes and B-CAT modality/limit fields; proposal only, not agreed. |
| `2026-12-06-worktree-creation-contract.md` | P14 proposal for `code_worktree_create`; ratify/refuse gate before Folder 8 still open, no verdict recorded. |
| `2026-12-06-dependency-lane-gate.md` | P5 dependency/scanner lane gate assigned to 16a; licence + free-tier evidence not yet recorded, binary outcome still open. |
