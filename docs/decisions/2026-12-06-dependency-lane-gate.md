# Dependency-lane gate (P5) — binary outcome still open

Date: 2026-12-06
Status: proposed
Supersedes: —
Superseded by: —
Evidence tier: gate assigned to Folder 16a by practices P5; Step-1 evidence not yet recorded — no outcome claimed

## Context

Practices P5 assigns this gate to Folder 16a (Phase 0) with a **binary
outcome recorded the same phase**: either a free dependency lane is
created, or the paid/CI lane is rejected and the local-lane alternative
ships. Step 1 is evidence: verify free-tier/GitHub-plan fit for
`cargo-deny`/`cargo audit` + `deny.toml` and for the fixture-secret
scanner (research gap d), and choose the scanner by **name, with
licence and free-tier evidence date recorded** — an unnamed
"equivalent" does not satisfy P5 (V-11).

## Decision

**None taken in this note.** The Step-1 evidence (tool name settled
with licence + free-tier evidence date, GitHub-plan fit verified) is
not recorded in the sources read for this Phase-0 pass, and this note
does not invent it. Therefore neither binary outcome is asserted here:
no lane is claimed created, and no lane is claimed rejected. This file
records the gate, its required evidence, and its two lawful outcomes —
the gate itself remains open until Step 1 evidence is filed.

## Alternatives considered

- **Record a named scanner + licence/free-tier claim without evidence**
  — rejected: fabricating the V-11 evidence would complete P5 on
  paper only. The shipped alternative is this open-gate record plus a
  report line naming P5 still-open.
- **Create the fixture-scanner config/step in 16a** — rejected on
  sequencing, whatever Step 1 decides: practices P5/V-26 make Folder 11
  (verification) the single first-creation home for `.gitleaks.toml` +
  workflow step + planted-secret proof (re-gated at 14b with errors
  E21); 16a records the tool decision only.
- **Add a paid gate** — rejected permanently: free-tier only (map15
  Never-list; no paid lane is ever added, P5).

## Consequences

- Lawful completions, once Step-1 evidence exists: (1) lane runs free
  ⇒ create `.github/workflows/dependency-lane.yml` + `deny.toml` in
  16a (outside this docs-only slice), scanner decision recorded here;
  or (2) it does not ⇒ lane **[REJECTED]** recorded here, shipped
  alternative = local lane (`cargo audit`/named scanner local mode in
  the AGENTS.md check list, P1, plus the template's inspect-before-
  adding item), evidenced at folder gates by recorded command output.
- Until then: no dependency-lane claim may be made for any folder, and
  every dependency addition still owes the inspect-before-adding check.

## Addendum 2026-12-07 (Folder 16b) — P5 gate CLOSED: free lane created

Evidence date: **2026-12-07**. Sources read this pass (Context7,
high-reputation library entries): `/embarkstudios/cargo-deny` and
`/gitleaks/gitleaks` documentation, plus the live
`EmbarkStudios/cargo-deny-action` `action.yml` fetched directly.

- **cargo-deny / cargo audit**: open-source CLI (MIT OR Apache-2.0),
  runnable locally (`cargo deny check advisories licenses bans`) and in
  CI via the free `EmbarkStudios/cargo-deny-action` (Docker-based,
  `command`/`arguments` inputs) on a standard GitHub-hosted runner. The
  RustSec advisory DB it consults is public; no key, paid plan, or
  hosted service is required. This satisfies the free-tier condition:
  the same lane the repo already funds with standard runners
  (`release.yml`) carries it, and the CLI remains runnable locally with
  no runner at all.
- **Fixture scanner (named, V-11)**: **gitleaks** (MIT, open-source CLI;
  installable via package managers/Docker/source and runnable locally
  against a path — Context7 `/gitleaks/gitleaks`). The CLI is the free
  lane; the hosted `gitleaks-action` is **not** adopted (its workflow
  references a licence secret for organisations — not needed, not
  paid for). First creation of `.gitleaks.toml` + step remains Folder 11
  V-26 (already landed; config header records placeholders proof);
  planted-secret proof re-gated at 14b/E21. 16b creates no scanner step.

**Binary outcome: lane created.** `.github/workflows/dependency-lane.yml`
+ `deny.toml` (minimal: advisories/licenses/bans; unknown licences deny)
landed in Folder 16b, pinned by major version (`actions/checkout@v7`,
`EmbarkStudios/cargo-deny-action@v1`). Local lane in AGENTS.md check
tiers (`cargo deny check`) is the same tool, so the gate never depends
on CI minutes. Remaining honesty limits: first CI run of the lane is
unverified until it executes on GitHub; licence allowlist must grow only
via the inspect-before-adding checklist in `_template.md`.

## Addendum 2026-12-09 — first full local run (cargo-deny 0.22.3)

Installed cargo-deny 0.22.3 (`cargo install cargo-deny --locked`)
and ran the lane locally for the first time. Findings and the
coordinator decisions taken (inspect-before-adding for each):

- **Config migration**: cargo-deny >=0.18 removed the
  `unlicensed`/`default` licence keys (both default to Deny when
  absent — verified in cargo-deny 0.22.3 source). `deny.toml`
  migrated: keys removed, fail-closed default unchanged. CI uses
  unpinned `cargo-deny-action@v1`; it resolves a current CLI and
  would have hit the same validation error — migration unblocks it.
- **Advisories**: `serde_json 1.0.154` matched three RustSec
  errors (RUSTSEC-2026-0649/-0650/-0659, all RawValue/UB class);
  fixed by `cargo update -p serde_json` (>= 1.0.157). Yanked-version
  warnings on the serde family remain warnings only.
- **Licences** (transitive only; no direct dependency added):
  `clipboard-win`/`error-code` under BSL-1.0 (Boost permissive),
  `notify` under CC0-1.0 (public-domain dedication),
  `webpki-root-certs` under CDLA-Permissive-2.0 (permissive).
  All three SPDX ids added to the allowlist with reasons in
  `deny.toml`. No copyleft terms introduced.
- **Bans**: 24 `wildcard` errors = 62 version-less workspace path
  dependencies. Decision: add `version = "0.1.0"` to every
  workspace path dependency (all workspace crates are 0.1.0,
  `publish = false`) rather than relaxing `wildcards = "deny"`.
- **Platform lane same day**: Windows gnu workspace compile-check
  PASS; macOS full check blocked by missing Apple SDK on this
  Linux host (focused `mxc-sandbox`+`code-core` x86_64 checks
  pass); B-SIGN/B-MAC/B-WIN run-verification unchanged (see
  `docs/implementation/audits/2026-12-09-live-verification.md`
  addendum when filed). Compile-checked is not run-verified.
