# Audit gaps — Rust + bridge + state + session plans vs md corpus

Status: **docs-only gap audit. No code, no spec edits, no commit.** Date: 2026-12-06.
Scope read fully: `docs/implementation/PLAN.md`, `docs/implementation/rust-platform/spec.md`,
`docs/implementation/bridge/spec.md`, `docs/implementation/state/spec.md`,
`docs/implementation/session/spec.md`, `docs/implementation/research-gaps.md`; and sources
`docs/reference-agent-map/{01-agent-loop,02-session-turn-model,05-context-management,07-persistence-recovery,14-streaming-events-protocol,18-host-integration}/map.md`,
`docs/engineering-deep-map/{01-folder-structure-large-projects,02-rust-crates-dependencies,04-agent-loop-deep,06-context-windows-models,07-model-selection-places,08-system-prompts-deep,16-crate-split-plan-ours}/map.md`,
`docs/multimodal-masscode-map/{01-input-text-only,02-input-images-vision,07-model-modality-capabilities}/map.md`,
`docs/rust-status-audit.md`. Greenfield premise applies: deleted Code-mode code was not looked for
and git history was not used. Each gap gives severity, md source (path + section), the plan/spec
section that lacks it, the exact detail to add, and the affected folder.

## A. Cross-spec contradictions (PLAN ↔ bridge/state/session specs)

- **G-01 [contradiction]** Source: all four folder specs' own folder headers + §File manifest.
  Lacking: `docs/implementation/PLAN.md` §3.2–§3.4, §6 vs `bridge/spec.md` Folder line
  (`src/code-mode/bridge/`), `state/spec.md` (`src/code-mode/store/`), `session/spec.md`
  (`src/code-mode/session/`). PLAN roots are `src/code-next/bridge/`, `src/code-next/state/`,
  `src/code-next/features/session/`; PLAN §0 rec. 4 records harmonisation only for multimodal.
  Add: one binding root per folder (or an explicit record that specs' roots win and PLAN §6 is
  rewritten); every manifest path, acceptance grep path (`src/code-mode/...`), and PLAN §6 count
  must be re-derived from the chosen root. Folder: bridge + state + session.
- **G-02 [missing-file-manifest]** Source: `docs/implementation/bridge/spec.md` §File manifest
  (17 firm: `index.ts`, `ports/{projects,proposals,versioning,runs,localRuntime,preview}.ts`,
  `shapes/{session,catalog,media,project,proposal,versioning,run,preview}.ts`, `approval.ts`,
  `faults.ts`). Lacking: PLAN §6 F2 row (15 flat `commands-*.ts`/`wire-*.ts`/`approvalPrompt.ts`/
  `errors.ts`). Add: a name-by-name mapping or adopt one manifest; the ports/shapes subdir split
  (pure shapes vs invoke ports, bridge §File manifest grouping principle) must not silently
  collapse into flat files, and counts (15 vs 17 firm) reconciled. Folder: bridge.
- **G-03 [missing-file-manifest]** Source: `docs/implementation/state/spec.md` §File manifest +
  §Purpose lifetime table (8 firm: `index.ts`, `preferences.ts`, `preferenceAdapter.ts`,
  `selection.ts`, `readiness.ts`, `summaries.ts`, `provider.tsx`, `useStore.ts`; rules: pure
  modules separate, exactly one storage file, exactly one React file). Lacking: PLAN §6 F3 row
  (6: `storeShape.ts`, `layout.ts`, `reducer.ts`, `provider.tsx`, `selectors.ts`, `readiness.ts`).
  Add: restore `preferenceAdapter.ts` (sole `localStorage` toucher), `summaries.ts` (sole summary
  shape, ST-10), `useStore.ts` selector hooks, `index.ts` barrel — or record which spec rule is
  being dropped and why. Folder: state.
- **G-04 [missing-file-manifest]** Source: `docs/implementation/session/spec.md` §File manifest
  (21 firm in station subdirs `record/store/window/catalog/loop`, incl. `window/prune.ts`,
  `window/limits.ts`, `loop/useTaskSession.ts` body ≤200). Lacking: PLAN §6 F4 row (19 flat in
  `features/session/`, `byteBudget.ts`/`historyLimits.ts`/`modelWindow.ts` replacing
  `measure/prune/limits/project`, `useSession.ts` replacing `useTaskSession.ts`). Add: adopted
  manifest with per-file station duties; `prune.ts` as a distinct measurable phase file (S5-2)
  and `limits.ts` as the single home of ceilings/formulas must survive naming harmonisation.
  Folder: session.
- **G-05 [contradiction]** Source: `docs/implementation/PLAN.md` §2 D-LOCAL options A/B/C
  (A = fresh Ollama crate+adapter+commands+TS; B = drop local; C = defer-with-seam).
  Lacking: `docs/implementation/session/spec.md` §D7.1 Options A/B/C (A = loopback external
  runtime; B = embedded in-process inference; C = no local profile). The letters collide with
  different meanings (PLAN B = session C; session B embedded has no PLAN counterpart). Add: one
  decision record replacing both option sets, with the embedded option either adopted as a named
  D-LOCAL option or explicitly rejected with its trigger. Folder: session + rust-platform (RP-E7).
- **G-06 [contradiction]** Source: `docs/implementation/bridge/spec.md` B-F1 (all 34 commands incl.
  3 local, `to-implement`) + §File manifest (`ports/localRuntime.ts` firm) and
  `session/spec.md` LP-5 + §File manifest (`catalog/localCatalog.ts`, `loop/localTurn.ts` firm,
  producer-agnostic duties `to-implement`). Lacking: PLAN §6 F2/F4 COND rows
  (`commands-local.ts`, `transportLocal.ts`, `catalogLocal.ts` only under D-LOCAL A) and PLAN
  §3.2 F2-T4 / §3.4 F4-T4. Add: decide which files are firm producer-agnostic consumers (session
  LP-5 position) vs conditional producers, per file, in both PLAN and specs; a conditional
  `catalogLocal.ts` contradicts LP-5's "specified now" duties. Folder: bridge + session.
- **G-07 [wrong-dependency]** Source: `docs/reference-agent-map/14-streaming-events-protocol/map.md`
  §Transferable ("Add a `seenChunk` gate in `attempt`"). Lacking: `bridge/spec.md` B-S4 (owner:
  "host-runtime slice outside this folder"), `session/spec.md` STR-3 ("host `seenChunk` gate is
  bridge B-S4"), PLAN §3.2 (F2 depends only on RP-A2/RP-I1) vs PLAN §3.14 (F14 MODIFY
  `src/runtime/request.ts`). SeenChunk lives in `src/runtime/request.ts` attempt path; bridge spec
  acceptance A-07 needs its evidence, but F2 completes before F14 in PLAN order. Add: name the
  owning folder/task for the `seenChunk` gate (F14-T2 row), and make F2's exit criteria not
  require F14 evidence (or resequence gate as a named cross-folder check with owner). Folder: bridge.

## B. rust-platform gaps

- **G-08 [missing-detail]** Source: `docs/implementation/research-gaps.md` §(c) "What done looks
  like" (explicit capability list in `tauri.conf.json`; one file per window class; itemized
  permissions after grepping actual `@tauri-apps/api` usage in `src/**` + read-only
  `packages/chat-ui/**`; `remote` absent/unset; label guard as defense-in-depth behind ACL).
  Lacking: `docs/implementation/rust-platform/spec.md` §1, WS-A, RP-A7/RP-F2 (label gate PIN only);
  PLAN §6 F1 MODIFY list contains no `tauri.conf.json` or `capabilities/*.json`. Add a Rust task:
  audit `@tauri-apps/api` usage, list capability identifiers explicitly in `tauri.conf.json`
  (directory auto-enable trap closed), per-window-class capability files, scoped
  `{identifier, allow[], deny[]}` permissions, `remote` recorded absent; acceptance = conf diff +
  usage-grep table. Folder: rust-platform.
- **G-09 [missing-detail]** Source: `docs/implementation/research-gaps.md` §(b) "Rust seams"
  (C-OBJECT decided per trait at design time; `dyn` only with ≥2 heterogeneity factors —
  external implementors / heterogeneous runtime collections / compile-time-unknown types;
  handleable error enums inside crates, reporting-style types only at host boundary, error types
  `Send + Sync`, never `()`). Lacking: `rust-platform/spec.md` WS-E/WS-F — the git-runner trait
  (§5.4), checks sink trait (RP-E1), and local transport seam (RP-E8) are named with no
  object-safety decision recorded for any of them. Add: per-trait C-OBJECT record in each gate
  note (generics default; `dyn` only on the ≥2-factor test, trait kept object-safe) and the
  error-enum boundary rule as a §5.6 seam rule with a grep/test check. Folder: rust-platform.
- **G-10 [missing-detail]** Source: `docs/implementation/research-gaps.md` §(b) "What done looks
  like" (capability-gated experimental fields in our bridge contract: ship opted-in, rejected
  loudly by name when used unopted-in; versioning regimes per surface). Lacking:
  `rust-platform/spec.md` RP-A2 + §Boundaries (additive-only evolution, no opt-in/reject rule).
  Add: the rule stated once in RP-A2 (fields beyond the frozen shapes are either absent or
  capability-gated and rejected with a named error), so bridge/session don't each invent one.
  Folder: rust-platform (+ bridge twin).
- **G-11 [missing-detail]** Source: `docs/reference-agent-map/07-persistence-recovery/map.md`
  §Transferable ground truth ("Rust journal: … v1, 12 MiB/120 caps") and
  `docs/rust-status-audit.md` §CAS ("journal is `VERSION = 1` with `MAX_RECORDS = 120`" and the
  12 MiB cap line in ref-07). Lacking: `rust-platform/spec.md` §1 and RP-C2 (lists `VERSION`,
  `MAX_RECORDS = 120`, naming, lock, phases — no byte cap). Add: `12 MiB` journal size cap as a
  §1 pin + RP-C2 acceptance test (oversize journal rejected/quarantined behaviour named).
  Folder: rust-platform.
- **G-12 [missing-detail]** Source: `docs/engineering-deep-map/04-agent-loop-deep/map.md`
  §Transferable rules 1+4 (`MAX_ROUNDS = 24`; Rust `CALL_LIMIT = 320` ids per run; duplicate-id
  rejection is replay protection, error string conflates the two cases). Lacking:
  `rust-platform/spec.md` RP-G1/RP-G4 (states caps exist as strings/dedupe — neither the `320`
  value nor the literal error strings appear anywhere in rust/session/bridge specs; session
  A-09 likewise paraphrases "Continue error"). Add: `CALL_LIMIT = 320` as a §1-adjacent pin
  with its reset semantics (new Rust run on Continue resets both counters), and quote the exact
  budget-exhausted / stopped / duplicate-id strings in RP-G1/RP-G4 acceptance. Folder:
  rust-platform (+ session copy).
- **G-13 [missing-detail]** Source: `docs/rust-status-audit.md` §Sandbox ("`--unshare-all
  --unshare-user --unshare-pid --unshare-net --die-with-parent --new-session --cap-drop ALL
  --clearenv`, read-only binds `/usr /lib /lib64 /bin`… writable commands run a fixed POSIX `sh`
  bootstrap with user data as positional arguments, never interpolated"). Lacking:
  `rust-platform/spec.md` §8 baseline + RP-I4 (subset: `--unshare-all`, cap-drop, RO binds,
  tmpfs, fixed PATH — omit `--die-with-parent`/`--new-session`/`--clearenv` spellings and the
  never-interpolate positional-argv rule entirely). Add both to the §8 re-prove list and RP-M1
  acceptance (argv inspection test: user data never appears in the bootstrap string). Folder:
  rust-platform.
- **G-14 [contradiction]** Source: `docs/rust-status-audit.md` §CAS (`atomic_write` copies original
  permissions; `0600` private mode on unix only for the private variant) vs
  `rust-platform/spec.md` RP-B2 ("temp-sibling + `sync_all` + rename atomic writes (0o600 private
  on unix)"). Lacking: the permission-copy rule for non-private writes. Add: `atomic_write`
  preserves existing file permissions (new files get default umask), `atomic_write_private`
  forces `0o600` on unix; acceptance test for each. Folder: rust-platform.
- **G-15 [missing-detail]** Source: `docs/engineering-deep-map/02-rust-crates-dependencies/map.md`
  §Recommended minimal set ("Keep today: … `portable-pty` …") + §Current inventory (`tauri-build`
  2.8 direct). Lacking: `rust-platform/spec.md` RP-K7 keep-list (omits `portable-pty` — required
  by RP-F9 terminal host module — and `tauri-build`). Add both to RP-K7 with cfg/role; acceptance
  direct-dep diff must not flag their retention. Folder: rust-platform.
- **G-16 [missing-detail]** Source: `docs/engineering-deep-map/02-rust-crates-dependencies/map.md`
  §Recommended minimal set (`similar` → "start on Codex-proven 2.x behaviour, test-pinned";
  `notify` → "current major then"; "Each adoption should record its chosen version and the reason"
  §Open questions 10). Lacking: `rust-platform/spec.md` RP-K5 (occasions named, no version-selection
  rule for `similar`/`notify`/`tree-sitter`). Add per-crate version rule: `similar` starts at
  Codex-pinned 2.x behaviour test-pinned before any 3.x consideration; chosen version + reason
  recorded in the adopting change. Folder: rust-platform.
- **G-17 [contradiction]** Source: `docs/engineering-deep-map/16-crate-split-plan-ours/map.md`
  §Proposed crates Step 1 (code-core deps: `serde`, `code-search`, std; "excluded still via
  `code-search`") + dependency graph (`code-core ──► code-search`). Lacking:
  `rust-platform/spec.md` §3 graph + RP-B3/RP-S1 (exclusion predicate single-homed in `code-core`,
  fresh `code-search` consumes it — direction reversed, never recorded as a reversal in §0).
  Add: an explicit reconciliation line in §0/§17 stating the fresh-tree reversal and why
  (former crate gone), so gate scoring C3 is evaluated against the recorded direction.
  Folder: rust-platform.
- **G-18 [wrong-dependency]** Source: `docs/engineering-deep-map/08-system-prompts-deep/map.md`
  §Transferable plan items 3–4 (invert `context.rs` truncation: drop broadest first, truncate
  only the most specific, over the 12,288 B budget; wrap local instruction content in explicit
  markers and neutralise the marker-close sequence; name project instructions' subordination).
  Lacking: `rust-platform/spec.md` RP-G12 (discovery "stays a separate bounded read (12,288 B
  budget pin)" — no truncation-order task, no framing task) while `session/spec.md` P8-3/P8-4 mark
  both `blocked (producer outside this folder … future-Rust work)`. Add Rust tasks: RP-G13
  truncation inversion (render root-first; over-budget drop/truncate broadest-first; byte-counted
  notices) and RP-G14 local framing/escaping + subordination sentence, with RP-M6 boundary
  fixtures (12,288 B overflow table). Folder: rust-platform (unblocks session P8-3/P8-4 halves).
- **G-19 [wrong-dependency]** Source: `docs/implementation/bridge/spec.md` B-C13 + `session/spec.md`
  D1-1/D1-5 (host must expose `{origin, source:"env"|"default"}`; explicitly-set invalid origin
  must refuse loudly). Lacking: `rust-platform/spec.md` RP-A7 (verifies origin checks as a pin,
  creates no exposure task/command; RP-A2 protocol home names no origin payload). Add: host task
  exposing origin+source through the existing config seam (exact command/event shape named),
  with refuse-loudly acceptance for explicitly-set invalid values. Folder: rust-platform.
- **G-20 [vague-acceptance]** Source: `docs/reference-agent-map/18-host-integration/map.md`
  §Transferable ("`proxy.rs` … has no bounded-queue disconnect; if Code streaming grows, copy
  `transport.rs:176–188`: drop optional progress, disconnect only the slow consumer") +
  `14-streaming-events-protocol/map.md` §Failure (queues bound at 128 stdio / 32768 websocket).
  Lacking: `rust-platform/spec.md` RP-F5 ("no unbounded channel introduced" — no capacity, no
  disconnect behaviour, untestable as written). Add: numeric channel capacities per Code stream
  kind (or an explicit recorded deferral matching bridge B-S9's trigger) and a slow-consumer
  test/acceptance (optional progress dropped first; required responses never blocked). Folder:
  rust-platform (+ bridge B-S9 alignment).
- **G-21 [missing-detail]** Source: `docs/reference-agent-map/18-host-integration/map.md`
  §Transferable ("Coalesced, escalating shutdown. First window-close drains (`cancel_request`…),
  second forces; seam is `on_window_event(...close_when_main_closes)`") + §Failure (single-flight
  shutdown, second interrupt force-exits). Lacking: `rust-platform/spec.md` RP-F6 (constrains
  fresh async work by the existing cancel seam — no window-close drain task) and
  `state/spec.md` ST-09 (provider unmount is a no-op — correctly, but nobody owns window-close).
  Add: Rust host task wiring window-close → drain-then-force (first close drains in-flight Code
  runs/requests, second forces) with the seam named; session HST-3 covers in-app stop only.
  Folder: rust-platform (+ session HST-3 boundary note).
- **G-22 [missing-file-manifest]** Source: `docs/engineering-deep-map/01-folder-structure-large-projects/map.md`
  §Evidence/§Activation (shared helpers as their own workspace-member `tests/support` crates).
  Lacking: `rust-platform/spec.md` RP-A3/RP-C1 — the same hand-authored golden journals must open
  in `src-tauri/tests/contract.rs` (host) and `crates/code-review/tests/journal_replay.rs`
  (crate), with no shared fixture path named (a crate test cannot depend upward on host tests).
  Add: fixture home decision (crate-owned fixture files read by host test via path, or a
  `tests/support` fixture crate) entered in the §15 manifest. Folder: rust-platform.
- **G-23 [vague-acceptance]** Source: `docs/rust-status-audit.md` §Tests gaps ("`files`/`search`/
  `context`/`worktrees`/`projects`/`tools`/execution dispatch … no direct Rust tests"). Lacking:
  `rust-platform/spec.md` RP-M6 acceptance ("≥1 named pure-core test per module or recorded
  reason") — one trivial test per module satisfies it. Add per-module minimum cases (instruction
  walk budgets incl. 12,288/3,072 boundaries, worktree common-dir verification, `deny_unknown_fields`
  tool-arg parsing, search ranking) or record the accepted residual risk explicitly. Folder:
  rust-platform.
- **G-24 [missing-detail]** Source: `docs/engineering-deep-map/16-crate-split-plan-ours/map.md`
  §Current inventory (`state.rs` mixes DTOs `FileEntry`/`ChangeView`/`StagedChange` and store
  `CodeState{active_run, journal}`) + `rust-platform/spec.md` RP-F7 (cancel registry keyed by
  generation). Lacking: `rust-platform/spec.md` §15 manifest (`src-tauri/src/code/state.rs` has no
  duty line anywhere) — store fields (active run, journal handle, generation counter + cancel
  registry, project/account lock state) never enumerated. Add: state-store field manifest in
  WS-F with owner rule (host store holds `Arc<AtomicBool>` registry; crates never reference it).
  Folder: rust-platform.
- **G-25 [missing-detail]** Source: `docs/rust-status-audit.md` §Sandbox (TS twin
  `types-execution.ts` "additionally declares an optional `directoryCreation` the Rust struct
  never emits"). Lacking: `rust-platform/spec.md` RP-I1 (adds enforcement fields; never resolves
  the phantom `directoryCreation` field — emit it or delete it from the twin). Add the decision
  to RP-I1 acceptance. Folder: rust-platform (+ bridge wire-execution).
- **G-26 [missing-detail]** Source: `docs/engineering-deep-map/01-folder-structure-large-projects/map.md`
  §Transferable rec. 5 (`diff -qr` chat-ui freshness guard in CI). Lacking: PLAN §3.16 F16-T1…T4
  (ratchet + deny lane, no drift guard) while `rust-platform/spec.md` §17 assigns it to F16.
  Add: named F16/CI task (`npm run ui:sync` drift check fails build on snapshot divergence) or a
  recorded rejection. Folder: rust-platform (traceability) → practices-docs owner.
- **G-27 [vague-acceptance]** Source: `docs/engineering-deep-map/02-rust-crates-dependencies/map.md`
  §Risks ("`deny.toml` are the model once we pass ~10 direct deps"). Lacking: PLAN §3.16 F16-T3
  ("CI dependency lane (`deny.toml`) — conditional on free-tier check") — trigger replaced by an
  unrelated condition; direct-dep count already exceeds ~10 in the keep list. Add: the ~10-direct-deps
  trigger stated, evaluated at F1 exit, with free-tier check as a separate recorded condition.
  Folder: rust-platform (RP-K sequencing input).
- **G-28 [missing-detail]** Source: `docs/implementation/research-gaps.md` §(a) findings 1–4 +
  "What done looks like" (native streaming default; partial `content`/`thinking`/`tool_calls`
  must be accumulated, thinking + tool parts preserved into next request; `/api/tags` +
  `POST /api/show` `capabilities` + `/api/ps`; OpenAI shim lacks `tool_choice`/URL images;
  `127.0.0.1:11434` no auth). Lacking: `rust-platform/spec.md` RP-E8 (loopback transport,
  `/api/show` gating, window resolution — no accumulation duty, no `/api/tags`/`/api/ps` names,
  no shim-limitation record, no bind/auth statement). Add to RP-E8: adapter-owned accumulation
  (partial fields merged into one assistant item; thinking/tool_calls retained for next request),
  endpoint census (`/api/chat` NDJSON, `/api/show`, `/api/tags`, `/api/ps`), native-only decision
  with shim gaps recorded, loopback bind `127.0.0.1:11434` refusal tests. Folder: rust-platform.
- **G-29 [missing-detail]** Source: `docs/implementation/research-gaps.md` §(a) Recommendation +
  "What done looks like" (drop llama.cpp-server and LM Studio profiles for v1 — undiscoverable
  template-mediated tools / GUI-state dependence; no model downloading/pulling in v1; non-loopback
  refused; account cookies never forwarded to local endpoint). Lacking: `rust-platform/spec.md`
  RP-E8/RP-E9 and `session/spec.md` §D7.1 (Option B is embedded inference, a different axis; no
  recorded rejection of the two server profiles, no no-pull rule). Add: recorded v1 rejections
  (llama.cpp server profile, LM Studio profile) with revisit trigger, no-pull/no-create/no-delete
  rule, and cookie-nonforwarding + non-loopback-refusal tests in RP-M4. Folder: rust-platform.
- **G-30 [missing-detail]** Source: `docs/implementation/research-gaps.md` §(d) "What done looks
  like" (fixture manifest `synthetic|hand-authored|recorded-sanitized`; OWASP record-time
  exclusion list; synthetic recognizable secrets; scanner lane with planted-secret proof;
  ruleset version+date+owner stamp; no recorded fixture committed on d3 alone until gate lands).
  Lacking: `rust-platform/spec.md` RP-A3/RP-M9 (hand-authored goldens, never auto-regenerated —
  no sanitization gate, no provenance manifest, no ban on recorded fixtures). Add: provenance +
  exclusion + synthetic-secrets rules for every Rust golden/fixture created in F1, ruleset stamp
  in fixture headers, and the "no recorded-sanitized fixture until verification gate" clause.
  Folder: rust-platform (+ session GOV-3 twin).
- **G-31 [missing-file-manifest]** Source: `rust-platform/spec.md` §15 itself. `crates/code-checks/`
  COND list contains both `src/lib.rs` and `src/mod.rs` — an undeclared `src/mod.rs` is an orphan
  unless `lib.rs` declares `mod r#mod` or the crate uses the 2018 path style inconsistently with
  every other crate manifest. Add: remove `src/mod.rs` (host `checks/mod.rs` is the mod file) or
  state the module declaration. Folder: rust-platform.

## C. bridge gaps

- **G-32 [missing-detail]** Source: `docs/implementation/rust-platform/spec.md` RP-I1 (payload gains
  `enforcement: full|partial|unavailable` + `backend` + reason; "available but no tools" ≠
  "unavailable"). Lacking: `docs/implementation/bridge/spec.md` — `shapes/run.ts` manifest line
  mentions execution-capability types, but no B-task names the enforcement enum/backend/reason
  fields and no acceptance fixture covers them (A-01…A-12). Add B-task + fixture rows per
  RP-I1 branch (linux-probed / linux-unprobed / non-linux). Folder: bridge.
- **G-33 [missing-detail]** Source: `docs/implementation/rust-platform/spec.md` RP-S3/RP-F7 (payload
  carries `proposed`, `omittedCount`, limit reason end-to-end). Lacking: `bridge/spec.md` B-F2
  (generic additive mirror; search result fields never named). Add: named fields in
  `shapes/project.ts` task + omitted-count/proposed-flag fixtures (overlay-off ⇒ zero `proposed`).
  Folder: bridge.
- **G-34 [contradiction]** Source: `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md`
  §Catalog schema bullet 6 ("per-field provenance `{source, verifiedAt}`"). Lacking:
  `bridge/spec.md` §Modality catalog schema (`CapabilityProvenance` attached once as
  `CodingModel.provenance?`) vs B-C8 prose ("per-field `{source, verifiedAt}`"). Add: per-field
  provenance map type (which fields carry it) or record the single-object simplification.
  Folder: bridge.
- **G-35 [missing-detail]** Source: `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md`
  §Catalog schema bullet 4 + `02-input-images-vision/map.md` §Image token economics table +
  Tavily supplement (OpenAI tile models: base fee 85/70/2833 + per-tile 170/140/5667; patch
  budgets per `detail` — 2500 high, 10000 `original` on 5.5, `low` ≤512×512, `auto`=`high` on 5.4
  vs `original` on 5.5; DeepSeek resize-to-~1300×1300 ⇒ ≤1024 tokens/image cap rule, supplement 1;
  Gemini `media_resolution` caps tokens/frame). Lacking: `bridge/spec.md` `ImageTokenAccounting`
  (no `baseFee`, no per-detail patch budget, no `mediaResolution`, no resize-cap mode — DeepSeek
  fits none of `fixed|patch-formula|tile-formula|processor-configurable|unknown`) and B-C6 prose
  (partial formulas, no fixture: A-06 covers round-trip only). Add the missing descriptor fields
  and worked numeric fixtures (e.g. `gpt-6-astra` high 1024×1024 → 1,229 tokens; GPT-4o high
  1920×1080 → 1,105 tokens; DeepSeek 2000×2000 = 5000×5000 = ≤1024 after resize). Folder: bridge.
- **G-36 [missing-detail]** Source: `docs/multimodal-masscode-map/01-input-text-only/map.md`
  §File-to-text pipelines stage 6 (VLM alt-text/summary substitution, "explicitly labelled, never
  default"). Lacking: `bridge/spec.md` §Media wire types provenance `method` enum
  (`native|extracted|ocr|transcribed|converted` — no `vlm-summary`). Add `vlm-summary` (and cost
  surfacing field per session T1-5) so a VLM-derived part is labelable. Folder: bridge.
- **G-37 [missing-detail]** Source: `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md`
  §Activation occasions PDF row + §Capability matrix reading notes (PDF = three features:
  Claude text+page-image; OpenAI Responses same for PDF but text-only for non-PDF documents —
  embedded charts reach model as nothing; Gemini native document type; UI must state "text only —
  charts will not be seen"). Lacking: `bridge/spec.md` §Modality catalog schema (`pdf` is a bare
  `inputModalities` member / derived boolean — no pdf-handling mode). Add a tri-state pdf-mode
  descriptor (e.g. `pdfHandling?: "native"|"extract-only"|"unknown"`) consumed by session MC-2
  convert outcomes. Folder: bridge (+ session MC-2).
- **G-38 [contradiction]** Source: `docs/implementation/research-gaps.md` §(b)/(c) (E1 codes incl.
  `willRetry` verdict, dedicated `sandbox` code, overload→`ServerDirected`, `capability-denied`;
  §(a) local codes `local-unreachable`, `local-model-missing`, `local-capability-unsupported`).
  Lacking: `bridge/spec.md` B-E1 (own 4-code taxonomy `MODEL_UNAVAILABLE|NO_TOOL_SUPPORT|
  CONTEXT_EXCEEDED|LOCAL_UNREACHABLE` in `faults.ts`) — two taxonomies for the same seam, no
  `willRetry`/`sandbox`/`capability-denied` codes, no mapping table between bridge and
  errors-observability E1. Add: single code table owned in one place, bridge `faults.ts` mirroring
  it exactly (or B-E1 deleted in favour of the named owner), incl. `willRetry` carried to session.
  Folder: bridge.
- **G-39 [missing-detail]** Source: `docs/reference-agent-map/14-streaming-events-protocol/map.md`
  §Failure ("Agent-message deltas >256 KiB dropped, consecutive same-item deltas coalesced to
  4 KiB merged, oldest-first eviction" — `thread_event_buffer.rs:20–36` via §Transferable rule 4
  "consumer-side with a byte cap"). Lacking: `bridge/spec.md` B-S5 defers the cap to session, and
  `session/spec.md` STR-4 names no numbers. Add the adopted numbers (256 KiB drop / 4 KiB coalesce
  or a recorded replacement) in one spec, referenced by the other. Folder: bridge + session.
- **G-40 [vague-acceptance]** Source: `bridge/spec.md` B-F4 (`Channel`-typed wrappers, "never
  stored globally") + §File manifest (`ports/preview.ts` with event channel). Lacking: any
  preview-channel lifecycle rule or fixture — A-07 covers account/local streaming only; nothing
  states listener removal on `code_close_preview`, backpressure, or post-close event handling.
  Add: preview channel teardown rule + scripted-channel fixture (close ⇒ listener gone, late
  event ignored). Folder: bridge.
- **G-41 [contradiction]** Source: `docs/implementation/PLAN.md` §2 D-LOCAL (three `code_local_*`
  pins exist only under option A; option B removes them). Lacking: `bridge/spec.md` A-01 ("30-name
  frozen list (or the recorded 29-name list if the `code_project_matches` gate is declined)") —
  under D-LOCAL B the arithmetic is 27 `code_*` + 4 preview, not 29. Add: A-01 rewritten as a
  decision-parameterised audit (project-matches gate × D-LOCAL outcome → expected set). Folder: bridge.
- **G-42 [vague-acceptance]** Source: `bridge/spec.md` A-02 itself (grep for
  `localStorage|indexedDB|fetch(|console\.headers|cookie` "returns nothing"). As written the
  audit fails on legitimate comments and on the word in `faults.ts` diagnostics prose, and misses
  actual header construction (`headers` identifiers). Add: precise audit patterns (import/call
  sites, not substrings in comments) and an allowlist rule for prose mentions. Folder: bridge.

## D. state gaps

- **G-43 [contradiction]** Source: `docs/implementation/PLAN.md` §3.3 F3-T2 + §3.5 F5-T2
  (percent+px persistence; derived-closed ≠ stored preference) and PLAN §5 F3/F5 done-definitions.
  Lacking: `docs/implementation/state/spec.md` §Frozen contract — shape is exactly
  `{width:number, inspector:boolean, tasks:boolean}`, width clamped 320–760 default 460; a single
  boolean cannot represent stored preference vs concession-derived visibility, and no percent
  field exists. Add: v1 shape revision recorded in the state spec (stored flags, optional
  percent, derived visibility computed never persisted) with back-compatible read rules, or
  record that percent/derived state lives entirely in shell and F3-T2 is deleted. Folder: state.
- **G-44 [missing-detail]** Source: `docs/implementation/state/spec.md` ST-10 (one summary shape,
  derivation owned with session spec) + A-08 (exactly one `TaskSummary`/`ProjectSummary` across
  store+session). Lacking: both specs — field lists for `TaskSummary`/`ProjectSummary` appear
  nowhere, and `session/spec.md` §File manifest has no summaries/derivation file to own the inputs.
  Add: field manifest (ids, titles, derived status/elapsed inputs, project link) + named owner
  file for derivation. Folder: state (+ session).
- **G-45 [vague-acceptance]** Source: `state/spec.md` §Frozen contract + ST-03/ST-06/ST-15 + A-03/A-04.
  Lacking: per-row outcomes — out-of-range width (clamp to 320–760 vs default 460?), wrong-typed
  flag (default `true` vs drop field?), the readiness action names (`readiness.ts` "named actions"
  never listed), and `readiness.error` type (string vs `{code,message}`; does it carry bridge
  B-E1 codes?). Add: malformed-table with exact expected result per row, action union spelled out,
  error shape fixed. Folder: state.
- **G-46 [wrong-dependency]** Source: `docs/reference-agent-map/18-host-integration/map.md`
  §Transferable (named latch: session-needing commands await it; readiness observable state).
  Lacking: `state/spec.md` ST-06 ("set once by the host/session bootstrap" — owner unnamed),
  ST-05 (frozen construction props) vs ST-13 (profile prop change re-derives — re-read effect
  unnamed), `session/spec.md` HST-1 (consumes latch, never sets it). No task transitions
  `pending→ready|failed` from the session bootstrap result (incl. IndexedDB-open failure mapping
  to `failed` + scoped error). Add: setter task (session bootstrap → latch action), profile-change
  re-read + reset dispatch owner in `provider.tsx`, failure-mode table. Folder: state (+ session).
- **G-47 [missing-detail]** Source: `docs/engineering-deep-map/07-model-selection-places/map.md`
  §Activation occasions profile-switch row (local scope id `redchats:desktop-local:v1`) + Failure
  mode 11 (profile choice itself unpersisted — restart silently reverts to account).
  Lacking: `state/spec.md` ST-02/ST-13/ST-16 (profile tag is "the revision analogue" — no value
  for local profile, no source of the profile prop, no persistence decision for the choice itself)
  and `session/spec.md` LP-5 (value "fixed at LP-1"). Add: concrete profile-id values (account id
  form + `redchats:desktop-local:v1` or recorded replacement), who supplies the prop, and whether
  the account/local choice persists across restart (recorded decision either way). Folder: state.
- **G-48 [vague-acceptance]** Source: `state/spec.md` ST-04/ST-09 + A-09 ("writes layout at most
  once for a pending change") vs `preferenceAdapter.ts` duty ("write-on-change only", §ST-02).
  Immediate write-on-change has no "pending change" at unmount; a coalesced writer would need
  one. Add: state explicitly coalesced-immediate semantics (flush pending write on unmount, max
  one write) with the adapter owning the pending slot, or delete "pending" language. Folder: state.
- **G-49 [missing-detail]** Source: `docs/implementation/PLAN.md` §3.3 F3-T4 (scoped banner-stack
  shape `{id,scope,message,retry?,dismissible}` rendered by F5/F14). Lacking: `state/spec.md`
  ST-15 (owns "the shape" as typed scoped fields e.g. `readiness.error`, per-surface slots added
  by owners — no stack array, no `retry`/`dismissible` semantics, no ordering/dedup rule).
  Add: banner-stack shape + lifecycle (push/dismiss/retry-action ownership) in ST-15 or record
  F3-T4 as belonging to errors-observability folder. Folder: state.

## E. session gaps

- **G-50 [missing-detail]** Source: `docs/reference-agent-map/01-agent-loop/map.md` §Transferable
  (existing marker "The previous run ended before this tool result was saved"); `05-context-management`
  §Transferable item 1 ("latest step too large" as checked branch); `04-agent-loop-deep` rule 1
  (name the stop reason); `01-input-text-only` §Activation (attach wording "Choose an
  image-capable model before attaching an image."). Lacking: `session/spec.md` D2/D3/D5/T1-7 —
  every user/model-visible string is paraphrased ("verify-in-workspace wording", "frozen error
  copy", "attach-time wording"), none quoted; A-03/A-04/A-09 fixtures therefore pin strings the
  spec never states. Add: canonical string table (settle markers ×2, latest-step-too-large,
  max-rounds Continue, budget-exhausted vs stopped, modality refusal/remedy per kind) as spec
  constants. Folder: session.
- **G-51 [missing-detail]** Source: `docs/reference-agent-map/01-agent-loop/map.md` §State/data
  model (`MailboxDeliveryPhase`: `CurrentTurn` → terminal answer flips `NextTurn` → explicit
  same-turn work reopens; `InputQueueActivity::Steer` orders above `Mailbox`).
  Lacking: `session/spec.md` S2-2/D5 (additive delivery-phase field — value spellings, flip
  trigger, reopen trigger, and Steer-over-background priority all unstated; no acceptance fixture
  for late completion after terminal answer). Add: enum values + transition rules + priority rule
  (steering claimed before background mail at a step boundary) + fixture. Folder: session.
- **G-52 [missing-detail]** Source: `docs/reference-agent-map/02-session-turn-model/map.md`
  §State/data model (waiters retain origin turn id; `ApprovalPrompt::drop` self-removes) +
  `14-streaming-events-protocol` §Activation ("`serverRequest/resolved` … Duplicate prompt
  disappears") + `04-agent-loop-deep` rule 2 ("keep `stop()` resolving the approval promise with
  `skip`"). Lacking: `session/spec.md` S2-1/D5/HST-3 (registry keyed by `callId` — no origin-turn
  retention, no resolved-elsewhere/duplicate-decision guard, first-stop waiter resolution only
  implied by HST-3's repeat-stop "waiter skip"; no acceptance fixture). Add: waiter lifecycle
  rules (resolve-once, drop-removes, resolved-elsewhere clears, stop resolves `skip` on first
  stop) + fixture. Folder: session.
- **G-53 [missing-detail]** Source: `docs/engineering-deep-map/04-agent-loop-deep/map.md`
  §Transferable rule 2 ("check abort after every await preceding sampling … synthesis re-checks
  after its await too"). Lacking: `session/spec.md` §D5 (abort check at round top only; awaits at
  project-context fetch, synthesis call, transport iteration, and approval wait are not enumerated
  as abort-check points; STR-5 covers cancel plumbing, not pre-sampling re-checks). Add: enumerated
  await list with abort re-check after each (test: abort during context fetch / synthesis ⇒ no
  sampling that round). Folder: session.
- **G-54 [missing-detail]** Source: `docs/engineering-deep-map/06-context-windows-models/map.md`
  §Transferable plan items 1–3 (overhead = 3,200 B + source bytes + directory; prompt bytes at
  55% of wire bytes; absent `inputTokens` + present window ⇒ derive conservative budget, never
  full 148,000 B fallback; usable = 95% resolved, compact clamp 90%, soft trigger 0.8 "validate
  the value"). Lacking: `session/spec.md` §D3 (overhead unnamed numerically; promptBytes derivation
  from token budget unstated — 60,000 ceiling vs 55% rule unreconciled; C6-1 guard formula absent;
  D1-2 states 95%/90% but no boundary fixtures in A-04). Add: formulas with constants (overhead
  3,200 + sourceBytes + directory; promptBytes = min(60,000, 55% of token-scaled wire budget) or
  recorded replacement), conservative-guard derivation (window − output reserve, derated), and
  95/90/80 boundary fixtures. Folder: session.
- **G-55 [missing-detail]** Source: `docs/engineering-deep-map/06-context-windows-models/map.md`
  §Transferable plan item 4 + §Counting (reserve = window/4 clamped 256–8,192; 224 KiB Ollama
  request ceiling; 2 MiB response ceiling; fallback 4,096 understates high-VRAM — document in UI
  copy). Lacking: `session/spec.md` §D7.3/LP-3 + §D3 (precedence stated, reserve clamp numbers
  absent; 224 KiB appears only in `bridge/spec.md` B-C5 as "owned by session limits" but session
  limits text gives only 68,000 B wire budget; 2 MiB response ceiling nowhere). Add: reserve
  formula `clamp(window/4, 256, 8192)`, both ceilings as named constants in `window/limits.ts`,
  fallback-understatement copy duty. Folder: session.
- **G-56 [missing-detail]** Source: `docs/reference-agent-map/05-context-management/map.md`
  §Transferable items 2+5 (prune as distinct phase with own budget; DeepSeek pruner/spill:
  oversized tool results replaced by preview + locator, full text retrievable) +
  `01-input-text-only` rule 6 (truncation markers in the text). Lacking: `session/spec.md` §D3
  phase 2 / S5-2 / T1-6 (prune budget numeric absent; clip order outputs-vs-arguments unstated;
  in-band marker requirement stated only for derived text, not pruned tool text; no spill/locator
  verdict — pruned content silently lost vs retrievable). Add: prune cap + priority order +
  marker format, and an explicit spill decision (locator+preview via Rust host, or recorded
  rejection with rationale). Folder: session (+ rust owner if spill adopted).
- **G-57 [vague-acceptance]** Source: `docs/reference-agent-map/05-context-management/map.md`
  §Transferable baseline ("deterministic per-section checkpoint ≤8,500 bytes") +
  `06-context-windows-models` §Budget strategies (anchor = clipped first user message; tool-batch
  atomicity). Lacking: `session/spec.md` §D3/A-04 — "≤8,500" ambiguous total-vs-per-section (with
  N sections the archive is unbounded under one reading); anchor clip length unstated; precedence
  when both checkpoint and synthesis exist unstated; "batch" boundary (assistant+following tool
  turns) and "entries" counting unit (turns vs expanded calls) undefined. Add: total archive cap
  rule, anchor budget, checkpoint-vs-synthesis precedence, batch/entry definitions, fixtures.
  Folder: session.
- **G-58 [missing-detail]** Source: `docs/reference-agent-map/05-context-management/map.md`
  §Transferable items 3–4 (shrink validation vs span; generation-stamped checkpoint re-check).
  Lacking: `session/spec.md` §D4 — attempt-marking field/placement unnamed (inside checkpoint
  record? survives crash between mark and store?); evidence byte budget "scaled by the wire
  budget" formula absent; "framed size" (what framing bytes count) undefined. Add: field name +
  placement, evidence cap formula (e.g. fraction of wireBytes), framed-size definition.
  Folder: session.
- **G-59 [wrong-dependency]** Source: `docs/reference-agent-map/07-persistence-recovery/map.md`
  §Transferable item 1 (feed journal `reconcile()` verdict into recovery: no record ⇒
  not-started; `Applying` + disk matching neither ⇒ outcome-unknown). Lacking:
  `session/spec.md` S7-1 (`blocked` on bridge-visible verdict) but `bridge/spec.md` has no verdict
  type/task (B-F2 generic shapes only) and `rust-platform/spec.md` RP-C5 keeps `reconcile` internal
  to the crate with no host command/payload exposing verdicts (`code_review` return shape unnamed).
  Add: owner task — bridge `ReconcileVerdict` shape + named host payload that carries it (which
  of the frozen commands, additive field), unblocking S7-1. Folder: session (+ bridge, rust).
- **G-60 [missing-detail]** Source: `docs/reference-agent-map/07-persistence-recovery/map.md`
  §Transferable + ground truth (`approvalRecovery.ts:19–35` re-derives recoverability: allowlisted
  tools, bounded fields, parseable args). Lacking: `session/spec.md` §D2 (allowlist contents and
  arg/field bounds deferred to "fixtures before implementation", GOV-3) — the recoverable-tool set
  is a security-relevant constant the spec must state. Add: concrete allowlist (tool kinds +
  per-field byte bounds + directory requirement) in §D2, fixtures then verify rather than define.
  Folder: session.
- **G-61 [missing-detail]** Source: `docs/reference-agent-map/07-persistence-recovery/map.md`
  §Transferable items 2–4,6 (per-task honesty; durability tiers; revision-checked writes inside
  existing records; deferred materialization). Lacking: `session/spec.md` §D1 — `strict`-write
  failure behaviour unstated (block execute? proceed in-memory? surface?), legacy-vs-IDB precedence
  when both exist and differ unstated, legacy cleanup trigger absent, revision field name/placement
  (envelope vs per-task) and increment rule unnamed. Add all four rules + A-01 rows. Folder: session.
- **G-62 [missing-detail]** Source: `docs/engineering-deep-map/07-model-selection-places/map.md`
  §Transferable plan items 2+6 (precedence: saved → account `defaultModel` → locally-selected →
  first tool-capable; "reused from Chat"). Lacking: `session/spec.md` §D6 resolver signature
  `resolveCodingModel(catalog, savedId, {profile})` has no inputs carrying the account default or
  the locally-selected model, and `bridge/spec.md` B-C1/CodingModel has no `defaultModel`-class
  field — the middle precedence steps are unimplementable as specified. Add: resolver inputs +
  catalog/hook fields that supply them (or recorded deletion of those precedence steps).
  Folder: session (+ bridge catalog).
- **G-63 [missing-detail]** Source: `docs/engineering-deep-map/07-model-selection-places/map.md`
  §Catalog anatomy (reasoning/effort: `supported_reasoning_levels`, `default_reasoning_level`) +
  plan item 8 (validate effort when catalog exposes levels; purpose-tag auxiliary calls).
  Lacking: `bridge/spec.md` CodingModel (no effort-level fields at all) and `session/spec.md`
  M7-8/§D4 (purpose tag string unnamed; synthesis effort sent vs suppressed unstated — backend-default
  effort for a synthesis call is a cost/behaviour choice). Add: `reasoningLevels?`/`defaultEffort?`
  tri-state fields (or recorded absence), synthesis purpose-tag value, synthesis effort rule.
  Folder: session (+ bridge).
- **G-64 [missing-detail]** Source: `docs/engineering-deep-map/07-model-selection-places/map.md`
  §Activation occasions login row (account-changed clears catalog, bumps attempt, aborts prior
  `/session` fetch) + plan item 5 (single-flight refresh). Lacking: `session/spec.md` §D6/M7-5
  (single-flight stated; no abort/generation guard against a stale account's in-flight fetch
  landing after switch; D1-1 cache identity "scoped once B-C13 lands" leaves the interim key
  undefined — account-hash only? origin absent how?). Add: attempt-generation guard rule + interim
  cache-key definition until B-C13. Folder: session.
- **G-65 [missing-detail]** Source: `docs/engineering-deep-map/07-model-selection-places/map.md`
  §Per-product local row + §Catalog anatomy (Ollama list: `/api/show` tools required, no
  `remote_host`/`remote_model`, names ending `-cloud`/`:cloud` rejected, sorted deduped capped
  at 64). Lacking: `session/spec.md` LP-5/§D7.3 and `rust-platform/spec.md` RP-E8 (ordering and
  show-gating mentioned; remote/cloud exclusions, dedupe, and cap-64 absent everywhere). Add the
  four rules to LP-2/RP-E8 acceptance fixtures. Folder: session (+ rust-platform).
- **G-66 [missing-detail]** Source: `docs/engineering-deep-map/08-system-prompts-deep/map.md`
  §Per-product Ours (chain: `AGENTS.override.md` then `AGENTS.md` per directory first-hit-wins,
  root-first, shared 12,288 B, ≤8 files, per-file truncation with `truncated` flag + notices;
  plan clip 10,000 chars) + §Injection (override exclusivity "must be documented in the rendered
  prompt"). Lacking: `session/spec.md` §D2 ("plan bound" — no numeric), P8-2 (digest algorithm
  unnamed; touch tool-kind set generic "read/write/edit" unmapped to Rust tool kinds), P8-3
  (supersedes sentence absent); `rust-platform/spec.md` RP-G12 (only 12,288 quoted — ≤8 files and
  3,072 B per-file budget from ref-05 baseline absent). Add: chain constants in RP-G12, digest
  definition + touch-kind mapping in P8-2, supersedes/trust-gate verdicts (G-18 covers truncation;
  trust gate scoped-to-selected-folder must be recorded as accepted or rejected). Folder: session
  (+ rust-platform RP-G12).
- **G-67 [missing-detail]** Source: `docs/engineering-deep-map/08-system-prompts-deep/map.md`
  §Per-product Ours (plan guidance ends in exact marker `<!-- redchats:plan-ready -->`) +
  §Cost/cache (local JSON key order incidental, not contracted). Lacking: `session/spec.md` §D5/A-09
  (marker acted on "in plan mode" — marker in build mode, multiple markers, surrounding text, and
  stored-plan field/`plan` bound interaction unstated; local JSON serialization determinism for
  prefix stability uncontracted, P8-4 pass-through only). Add: marker edge rules + stored-plan
  schema reference, deterministic-serialization duty recorded against the local producer (LP-2).
  Folder: session.
- **G-68 [wrong-dependency]** Source: `docs/multimodal-masscode-map/02-input-images-vision/map.md`
  §Transferable rule 2 ("Validate by content, then strip, then resize — server-side at upload,
  once. Sniff magic bytes… EXIF orientation… strip… resize to selected model's budget, encode
  once") + §Pipelines stages 1–4. Lacking: `session/spec.md` I2-2/I2-3 claim `to-implement` but no
  session file can decode/resize (modalityGate = resolver+estimator; bridge = types; rust-platform
  has no image module) and the server half is website-owned — Code-side pipeline execution has no
  owner file (TS canvas in loop? Rust host? files folder?). Add: named owner + file for Code image
  ingest pipeline, or explicit deferral of client resize to backend with the local-ceiling
  consequence stated (MC-5 resize duty then also homeless). Folder: session (+ rust-platform).
- **G-69 [missing-detail]** Source: `docs/multimodal-masscode-map/02-input-images-vision/map.md`
  §Activation occasions composition rules ("put images before the question text… label multiple
  images `Image 1:`…") + `01-input-text-only` §What text-only means (images admitted in
  user/system/tool roles; assistant-role images ⇒ 400). Lacking: `session/spec.md` §D5/D6 +
  STR transport builders (part ordering, multi-image labels, assistant-role prohibition nowhere
  stated; I2-6 labels only the screenshot-evidence case). Add serializer rules to T1-3/STR tasks.
  Folder: session.
- **G-70 [missing-detail]** Source: `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md`
  §Economics per modality (Claude PDF ≈1,500–3,000 text tokens/page + ≤1,568 page-image tokens;
  100-page PDF ≈300K–450K tokens) + §Transferable item 3 (bytes-only flagged estimate where
  formula unknown). Lacking: `session/spec.md` MC-3/A-08 (600-page fixture asserts only ">0 media
  tokens"; bytes→tokens conversion factor for unknown-formula media unnamed). Add: PDF estimator
  defaults per pdf-handling mode (G-37) + flagged-estimate conversion constant. Folder: session.
- **G-71 [missing-detail]** Source: `docs/reference-agent-map/14-streaming-events-protocol/map.md`
  §End-to-end flow step 1 (NDJSON split on `\n` via UTF-8 decoder, frames classified) + §Failure
  (malformed lines ignored upstream-side). Lacking: `session/spec.md` STR-2/STR-3/STR-4 +
  `loop/accountTurn.ts` duties (partial-line buffering, malformed-line policy, legacy plain-JSON
  detection rule, and the "account stream hard cap retained" numeric value all unstated).
  Add: framing rules + hard-cap constant + fixtures (split chunk mid-line, garbage line, legacy
  JSON body). Folder: session.
- **G-72 [missing-detail]** Source: `docs/engineering-deep-map/04-agent-loop-deep/map.md` §Retry
  semantics ("Terminal outcomes never retried… eligibility is a closed list per failure class";
  exactly one guarded overflow-compaction retry per model step) + `05-context-management`
  §End-to-end step 8 (retry only if surface generation advanced). Lacking: `session/spec.md`
  STR-3 exception ("one bounded overflow-recovery compaction retry when generation advanced" —
  generation field undefined, eligible-error list absent, and A-10 tests only the no-reissue rule,
  risking contradiction with the exception). Add: closed eligibility list, generation definition,
  one-per-step latch, dedicated fixture. Folder: session.
- **G-73 [missing-detail]** Source: `session/spec.md` §D5 send lifecycle itself. Lacking: failure
  branches — `code_begin_run` refused by Rust (single-run backstop, RP-G6) mapping to session
  error, and `code_project_context` fetch rejection (proceed context-less with notice vs abort
  send) are unstated; guards assume success. Add: both branches + notices/error-code mapping
  (bridge B-E1) + fixtures. Folder: session.
- **G-74 [missing-detail]** Source: `session/spec.md` §D5 ("execute with live output (bounded
  strings kept)") + `loop/toolCalls.ts` duty line. Lacking: numeric caps — per-result string cap,
  live-output chunk cap, and tool-argument cap appear in no spec (rust checks `output.rs` likewise
  uncapped in RP-I text). Add: constants (and their relation to prune budget G-56) in session
  limits + rust output duties. Folder: session (+ rust-platform).
- **G-75 [vague-acceptance]** Source: `docs/reference-agent-map/02-session-turn-model/map.md`
  §Transferable (per-run header snapshot at first assistant turn; flag mismatch on load) +
  `session/spec.md` S2-4/§D5. Lacking: zero-assistant-turn runs (error/cancel before first reply ⇒
  no snapshot ⇒ resume drift unflagged) and the mismatch action (flag-only vs block send vs re-pin)
  plus snapshot-vs-current comparison fields beyond model (limits/digest compared how?). Add:
  snapshot-on-begin alternative or recorded gap, mismatch action rule, compared-field list.
  Folder: session.

## Verified COMPLETE (no gap) per source file

- `docs/reference-agent-map/01-agent-loop/map.md`: single-flight slot, step-boundary steering
  (no mid-batch drain), cancellation-wait/settled-before-release (RP-G5, HST-3), drain-before-
  synthesize, synthetic-result marker as PIN (literal gap only: G-50), budget-aware Continue
  boundary (value gap only: G-12/G-50).
- `docs/reference-agent-map/02-session-turn-model/map.md`: S2-1…S2-8 trace all 8 transferable items
  (waiter registry shape, delivery-phase existence, two closers, header snapshot existence,
  compaction-as-projection, coalescing writer, events-are-view, fork deferral) — gaps are
  detail-level only (G-51, G-52, G-59, G-60, G-75).
- `docs/reference-agent-map/05-context-management/map.md`: S5-1…S5-6 trace all 6 items;
  148,000/74/60,000 and 68,000/54/20,000 baselines, ≤8,500 checkpoint, synthesis 20-turn/18 s/
  10,000 B/4,200 B rules all carried into §D3/§D4 — gaps are numeric-definition level (G-54…G-58).
- `docs/reference-agent-map/07-persistence-recovery/map.md`: items 2–6 traced (per-task honesty,
  durability tiers, revision concept, derived-rebuild deferral, deferred materialization);
  item 1 correctly blocked (owner gap only: G-59).
- `docs/reference-agent-map/14-streaming-events-protocol/map.md`: reserve-before-await,
  status-gates-body, end-authoritative + terminal guard, binary-safe base64, idempotent
  local-first cancel, diagnostics-without-payloads, transport-death≠HTTP-failure (B-S1…S12,
  STR-1…STR-6) — gaps: owner (G-07), caps (G-39), framing (G-71), retry exception (G-72).
- `docs/reference-agent-map/18-host-integration/map.md`: frozen composition root (ST-05),
  initialized latch shape (ST-06), label gate + cookies-Rust-only PINs (RP-F2/F3, B-S11/S12),
  plane ownership (ST-08, HST-2, B-S11), in-process-only (B-S10), lazy-mount requirement (ST-07
  deferred with reason) — gaps: setter/drain owners (G-21, G-46).
- `docs/engineering-deep-map/01-folder-structure-large-projects/map.md`: workspace lift +
  `[workspace.package]`/`[workspace.dependencies]` (RP-A1), one protocol home + deferred protocol
  crate (RP-A2), `tests/` homes + no premature `snapshots/` (RP-A3/A4), rejected
  `apps/`/Bazel/Turbo/per-feature packages (RP-E6) — gaps: shared-fixture home (G-22), drift
  guard (G-26).
- `docs/engineering-deep-map/02-rust-crates-dependencies/map.md`: keep/promote/occasion/never
  verdicts encoded as RP-K1…K7 incl. MSRV-1.94 sqlx block, ×2/×3 lockfile debt (RP-K4), no-otel —
  gaps: keep-list omissions (G-15), version-selection rule (G-16), deny trigger (G-27).
- `docs/engineering-deep-map/04-agent-loop-deep/map.md`: rules 1–10 mapped RP-G1…G10 + F4 halves
  (stop-reason distinction, cancellation wins, step-boundary, two-cap story, settled-before-release,
  two-layer admission, auxiliary-slot constraint, synthetic marker, persisted-fact telemetry,
  retry honesty) — gaps: literal values/strings (G-12), abort enumeration (G-53), waiter skip (G-52).
- `docs/engineering-deep-map/06-context-windows-models/map.md`: 148K ceiling-never-target +
  `Math.min` scale-down, smallest-route semantics tasked (C6-1 blocked-on-backend correctly),
  passive caching (C6-5), surface-the-numbers (C6-6), vendor figures kept evidence-only (no
  invented constants) — gaps: formula constants (G-54, G-55).
- `docs/engineering-deep-map/07-model-selection-places/map.md`: retain-catalog-fields (B-C1/M7-1),
  one pure resolver + one unavailable-model decision (M7-2), unknown-tools labelling (M7-3),
  pick-time draft verdict (M7-4), no-flicker refresh (M7-5), server-order rule (M7-6), served-model
  blocked-on-backend (M7-7/B-C14), resolver tests (M7-9) — gaps: resolver inputs (G-62), effort
  fields (G-63), fetch-abort guard (G-64), local exclusions (G-65).
- `docs/engineering-deep-map/08-system-prompts-deep/map.md`: account/local asymmetry spine (§D8),
  transcript-tail versioned guidance task (P8-1), digest-half refresh design (P8-2), quote-stored-
  text (P8-5), per-round prompt-version logging (P8-6), marker protocol existence (§D5) — gaps:
  producer duties (G-18), chain constants (G-66), marker edges (G-67).
- `docs/engineering-deep-map/16-crate-split-plan-ours/map.md`: C1–C5 + T1–T4 gates, step order
  core→review→vcs (+conditional checks), `code-runtime`/`agent-client` rejections with corrected
  pure cores, seam rules 1–5, per-step exit criteria, R1–R6 mitigations, open-Q quarantine —
  gaps: exclusion-direction reversal record (G-17), `src/mod.rs` anomaly (G-31).
- `docs/multimodal-masscode-map/01-input-text-only/map.md`: rules 1–9 traced T1-1…T1-9 (per-route
  fail-closed, attach+re-gate occasions, never-strip, labelled derived text, pipeline order,
  budget-derived-text, cause+remedy errors, local text-only posture, modality-in-smallest-route)
  — gaps: enum label (G-36), ordering/roles (G-69).
- `docs/multimodal-masscode-map/02-input-images-vision/map.md`: rules 1–8 traced I2-1…I2-8 (one
  representation, sniff→strip→resize contract, token budgeting, upload-id persistence, screenshot
  evidence loop w/ 4-img/8 MiB cap proposal, tool-image gating, screenshot privacy); 4a–4c correctly
  deferred website-first — gaps: descriptor/formula completeness (G-35), pipeline owner (G-68).
- `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md`: plan 1–7 traced MC-1…MC-7;
  tri-state split modalities, per-media tools flags, nullable limits, prompt-cache descriptor,
  backend-ask (B-C12) — gaps: provenance shape (G-34), accounting fields (G-35), pdf mode (G-37).
- `docs/rust-status-audit.md`: every NOT-DONE row mapped to a task in rust §17 (Seatbelt RP-I5,
  Windows RP-I7/I6, enforcement RP-I1, clippy RP-L1, test gaps RP-M1…M7, canonicalisation RP-J1/J2,
  PTY RP-I9, fence RP-I6, clipboard RP-I10); DONE behaviours re-prove-fresh discipline stated —
  gaps: 12 MiB (G-11), bwrap detail (G-13), permissions (G-14), test-depth (G-23), twin field (G-25).
- `docs/implementation/research-gaps.md`: (a)–(d) findings are **not** folded into the in-scope
  specs (the file itself states errors-observability/practices-docs already folded their parts and
  lists session/bridge/rust/state edits as forced-but-unapplied) — gaps G-08, G-09, G-10, G-28,
  G-29, G-30, G-38 record exactly those unapplied edits; nothing in (a)–(d) verified complete here.

## Counts

- Total gaps: **75** (G-01…G-75).
- By severity: missing-detail 46 · vague-acceptance 9 · wrong-dependency 6 · contradiction 9 ·
  missing-file-manifest 5.
- By audit section: A cross-spec 7 (G-01…G-07) · B rust-platform 24 (G-08…G-31) · C bridge 11
  (G-32…G-42) · D state 7 (G-43…G-49) · E session 26 (G-50…G-75). Several gaps name a second
  affected folder inline (e.g. G-18 session P8-3/P8-4, G-59 bridge+rust, G-68 rust-platform).
- Verified-complete source files: 17 of 17 assigned source files have at least one fully-traced
  area listed above; 0 source files are wholly uncovered.
