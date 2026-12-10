# Flow audit — does the PLAN execute start-to-finish with no random/backward execution?

Status: **docs-only audit. No code files touched, no builds run, no commit/push.**
Date: 2026-12-06. Method: PLAN + README + all 16 folder specs read in full
(`docs/implementation/*/spec.md`); `audits/gaps-*.md` used for context only.
Every finding cites PLAN section ↔ folder-spec section/task.

## (a) Verdict

**BREAKS LISTED** — 16 findings: **4 Blocker, 6 Major, 6 Minor.**

The backbone chain is genuinely well-ordered (Phase 0 → F1 → 14a → F2 → F3a
→ F4 → F5-seam → 6-pre/6a → F6 → 15b → F7–F11 → 14b → F12 → 13b → F17 → F18
→ F19 → F20 → F22 → F16b, verified step-by-step in §(b)), and the undefer
revision really did remove every `[DEFERRED]` parking tag (see §(d)). But the
chain as written cannot be executed without inventing work, because:

1. **15a ↔ F5 is a cycle as stated** (PLAN §3.15 depends 15a on “F5 slots”
   while F5 consumes 15a).
2. **The F21-T7 prerequisite register is mostly unowned** — the session/state/
   bridge/rust/host seams it lists “sequenced at F21 start” (pooled history,
   command registry, suggestion provider, spawn seam, model-call policy,
   instruction-enable, `reasoning?` field, `keymapOverrides`, speech/editor,
   `FolderResult`, LSP host) exist in **no owner-spec task list and no §6
   file row**. The consumer specs say so explicitly (“no sibling task has
   landed yet”).
3. **`code_worktree_create` is sequenced two different ways** (before F8 in
   PLAN §3.8, at F21 start in PLAN §3.20) and has no rust task, no bridge
   wrapper task, and no §1 pin — so F8’s creation UI and bridge A-01 cannot
   both be satisfied as written.
4. **Folder-completeness is ambiguous for every reopened folder**: tasks
   counted in a folder’s checklist but sequenced into F18–F22 (F6, F7, F9,
   F10, F11, F12, F13, F5) mean “folder complete” has two different
   denominators (PLAN §5 vs PLAN §7 “own checklist”).

## (b) Verified dependency chain, step by step

Order checked is the instructed total order. “Satisfied-by” names the earlier
step/task that discharges the dependency. ✗ = dependency not satisfied by any
strictly earlier step as written (see finding IDs in §(c)).

| # | Step (folder) | Stated depends-on | Satisfied-by / verdict |
|---|---|---|---|
| 0 | Phase 0 + 16a seam (practices) | — (governance first) | PLAN §3.0; practices spec header (16a in Phase 0, complete notes, P6 mechanism). B0 freeze pack F0-T1 gates F1 only (PLAN §2 B0). ✓ |
| 0b | F0-T6 replay oracle (defined Phase 0, executed in F1) | F1 host modules | PLAN §3.0: driver `code_tools_replay.rs` counted under F1 (RP-A3/M9), exit at F1 exit before F2; F11 only extends. ✓ in PLAN — ✗ rust RP-M9 says “driver owned by F11” (F-08). RP-A12 redaction gate on fixtures depends on V-26 scanner in F11; mitigated by synthetic-only rule (F-16). |
| 1 | F1 rust-platform | Phase 0 (16a + F0-T6 defined) | PLAN §3.1. Internal order verified: A → code-core (exclusion predicate RP-B3) → code-search leaf (RP-S) → code-review → code-vcs → checks gate (RP-E1) **before** WS-I sink → host wrappers (RP-F7 discharges WS-S proposed-flag at wrapper, RP-F7/S-10) → WS-G…M. RP-A9/A11/A12 platform pins in WS-A. ✓ (except F-08, F-16) |
| 1a | 14a errors seam | Platform seams + Phase-0 E1 note (16a) | PLAN §3.14/§3.15 placement note; errors spec §Sequencing (“before Folder 2”); PLAN §6 F14 (4 CREATE + 7 MODIFY). Owns E1 union + `seenChunk` gate in `request.ts` before any consumer. ✓ Producer-before-consumer verified for bridge B-S4, session STR-3/D1-7. |
| 2 | F2/F2a bridge | F1 RP-A2 + F14a | PLAN §3.2. F2b payloads (RP-I1 enforcement, RP-F7 search, RP-F8 preview) are all F1 tasks, so F2b has no forward need; reopen *point* unstated (F-13). Bridge spec B-F6/B-S4/B-C13/B-E1 all cite earlier owners. ✓ |
| 3a | F3a state seam | F2a | PLAN §3.3; state spec Status (“once bridge types frozen”). ST-10 split to 4a declared (PLAN §3.3, state A-08 at Folder 4 end). Import direction for `summaries.ts` inputs unstated (F-12). ✓ with caveat |
| 3b | 15a keyboard seam | PLAN §3.15: “F3a, **F5 slots**” | ✗ **Cycle** (F-01): sequenced between F3 and F5 (keyboard §Sequencing; README order 3b) but stated to depend on F5, and F5 consumes 15a (PLAN §3.5 F5-T2/T5; shell S-08/S-18). |
| 4 | F4 session (+4a) | F2a, F3a, F14a | PLAN §3.4. S7-1 ← RP-A2+B-F2 ✓; D1-1/D1-5 ← RP-A9 ✓; P8-3b/P8-4b ← RP-G13/G14 ✓; HST-1 ← ST-06 latch ✓; ST-10 inputs via 4a ✓. F4-T3a owed seams (title/archive/favorite, content-search, goal, draft, summary-create) have no session tasks (F-07). |
| 4b | 6-pre files provider slice | F2 bridge (`code_find_paths`) | PLAN §3.6-pre; files F-11 + F-02 ranking model (`QuickOpenModel.ts`, files manifest). Lands before F6 even though rest of F7 is after F6 — declared split. ✓ |
| 4c | 6a multimodal seam | F4 (after Folder 4) | PLAN §3.6-pre: session `catalog/modalityGate.ts` (an F4 manifest file) + bridge media types (F2). No 6a-specific file/task exists; substance precedes F6, label is empty (F-13). Conversation tray *rendering* is multimodal/13b (AttachTray) — F6 mounts slot only (F-06). |
| 5 | F5 shell (seam folder) | F3a, F4 (+15a per F5-T2/T5, omitted from header) | PLAN §3.5. Frame/solver/tokens vs fixture panes; V1/B1 re-checked post-F11 — declared, but recheck has no owning pass/task (F-06). Host mount live half S-17b in F21 (producer seam unowned, F-03). |
| 6 | F6 conversation | F4 events, F5 slots, 6-pre, 6a | PLAN §3.6. C-37 ← F4 `budgetStatus` ✓; C-16 ← 6-pre ✓; C-53 ← V-22 (F11, later — tray classes only, pick arrives F11) ✓ as data contract. C-46 new-from-summary ← fork seam in F18 ✗ (F-07). C-13/21/30/31/32/36/52 sequenced F21/F22 (F-06). |
| 6b | 15b keyboard completion | F6 real surfaces | PLAN §3.15; keyboard §Sequencing (K3–K7 after Folder 6). Palette mounts via shell S-22 slot (F5) ✓. Recheck of F-02 (files, F7) at 15b gate precedes F7 ✗ wording (F-11). |
| 7 | F7 files | F2, F4 (+6-pre slice of itself) | PLAN §3.7. F-05/F-06 ← bridge/F1 ✓. F-12 → F22, F-17 toggles → F21, F-21 ← M-16 (blocked B-CAT) (F-06). |
| 8 | F8 review | F1 journal, F2, P14 gate (16a) | PLAN §3.8. R-10 creation UI: rust create task + bridge wrapper + §1 pin all missing; sequenced before F8 in §3.8 but at F21 in §3.20 ✗ (F-04). R-13/R-22 → F21, R-23b → F19 (F-06). |
| 9 | F9 search | F1 `code-search` + RP-F7 (not F7) | PLAN §3.9. SE-01…09 literal core ✓ at F9. SE-10/11/17 → RP-U20/U21/U19 in F22 ✓ owned; SE-13 LSP host unowned ✗ (F-03). |
| 10 | F10 tasks | F4, F5 rail slot | PLAN §3.10. T-01…08,11(client half),12–15 ✓ at F10. T-09/T-10 → F18 on RP-U5/U6+S2-12/13 ✓ owned. T-11 fuzzy + T-13 lifecycle + T-16 goal ← session seams with no session tasks ✗ (F-07); T-16 appears in no PLAN step at all (F-07). |
| 11 | F11 verification | F1 terminal/preview/checks, F5 host, F6 tray (C-53), F7 (V-14 open) | PLAN §3.11. V-24…27 sanitisation gate inside F11 ✓; V-22 picker host injection has no rust task (F-03). V-06→F20, V-12→F20, V-20→F18 sequenced out of folder (F-06). |
| 11b | 14b errors presentation | After F11 | PLAN §3.14; errors §Sequencing (E4/E10/E15/E18/E21 re-gate). E21 lands in F11 extension phase then re-gates here — declared ✓. Banner *type* needed by F3a slices is attributed to 14a in PLAN but E15/14b in errors spec (F-12). |
| 12 | F12 artifacts | F6 timeline, F8 diff, F11 evidence | PLAN §3.12. A-03 ← review hunk derivation (single owner, X-17) ✓; A-10 capture half → F20 RP-U11 ✓ declared; A-21c website parts → F22 (F-06). |
| 13 | F13 multimodal (13b) | F2 catalog, F4 attachments, 6a types, F6 attach points; B-CAT partial | PLAN §3.13. M-01…15,17,21,22,28 ✓ at 13b. M-18/M-20/M-19 → F22, M-16/M-23…27/M-29 blocked B-CAT with P13/F2-T2 tasks ✓ declared (F-06 for folder-end wording). |
| 17 | F17 extensions | F1 ticket + `code_project_context` producer, F2 types, F4 loop | PLAN §3.16. Satisfied: RP-U1…U4 + RP-H8c/d (rust WS-U/§7), B-U1 (bridge), P8-7/P8-8/D1-8 (session, files in manifests). Loop (F4) and tool cards (F6) both precede F17 ✓. Hooks.json execution [REJECTED] with internal-checkpoint alternative ✓. **No forward dep found.** |
| 18 | F18 delegation | F4 fork/jobs, F1 host, F8/F10/F12 surfaces | PLAN §3.17. Satisfied: RP-U5…U8, B-U2, S2-8/S2-12/S2-13, T-09/T-10 all owned and sequenced here; journal (F1) + worktree list/switch/cleanup (F8) precede factory RP-U7 ✓. PLAN §3.17 miscites “T-13/T-14” (F-15). **No forward dep found** except via F8 R-10 (F-04). |
| 19 | F19 parallel-editing | F1 execution/journal, F4 scheduler, F8 review | PLAN §3.18. Satisfied: RP-H7 (revised, in rust §7) + RP-U9, B-S14, S2-14, review R-23 UI half — all owned. Journal lock from F1/RP-F7 ✓. **No forward dep found.** |
| 20 | F20 actuation | F1 preview/terminal, F11 surfaces, F4 ticket | PLAN §3.19. Satisfied: RP-U10…U12 + RP-H8b, B-U3, STR-7, V-12/V-06 — all owned; 7-gate checklist enumerated in verification V-12 and rust RP-U10 identically ✓. **No forward dep found.** |
| 21 | F21 hardening + frontend completion | F1 parsers, F11 replay, F15 seam | PLAN §3.20. Rust half satisfied (RP-U13…U17, RP-H8a, RP-J3; U17 correctly after F17–F20 second consumers). Frontend half ✗: prerequisite seams unowned (F-02, F-03), C-36 needs F22 sync that follows it (F-05), `code_worktree_create` mis-sequenced here (F-04). |
| 22 | F22 media-and-search | F4 prune/pipeline, F1 search/host, F9 literal | PLAN §3.21. Satisfied: RP-U18…U21, B-U4, C6-8/I2-2/S7-5, SE-10/11/17, M-18/M-20 (frontend halves), F-12 experiment-first — all owned. Exceptions: FolderResult + LSP host producers missing (F-03); website slice is external-repo work with Code-local fallback declared ✓. |
| 16b | F16b practices completion (LAST) | All above; 16a in Phase 0 | PLAN §3.22. Satisfied: home/mechanism/complete notes in 16a, addenda in 16b; P11 pins land in owning PRs by P11’s own text ✓. **No forward dep found.** |

Seam-split verdicts (check 2): 14a-before-F2 ✓ real (errors §Sequencing +
bridge B-S4/B-E1 + session STR-3/D1-7 all cite F14a as earlier owner);
16a-in-Phase-0 ✓ real; 6-pre/6a-before-F6 ✓ in substance (files
`QuickOpenModel.ts` + session `modalityGate.ts` both precede F6; no distinct
6a deliverable, F-13); F3a/F4a ✓ real split with A-08 deferred to F4 end as
declared; F2a/F2b ✓ dependencies real but split point unstated (F-13);
15a ✗ cyclic as written (F-01).

## (c) Findings

| ID | Sev | Finding (PLAN ↔ spec) | Exact fix wording |
|---|---|---|---|
| F-01 | Blocker | **15a↔F5 cycle.** PLAN §3.15: “15a depends on: F3a, F5 slots (fixture panes suffice)” yet 15a executes between Folders 3 and 5, while PLAN §3.5 F5-T2/T5 + shell S-08/S-18 *consume* 15a’s provider (`SurfaceHost` mounts F15a stack; keyboard K2: “mounted by shell”). As written 15a needs F5 code that needs 15a. | Replace PLAN §3.15 dependency line with: “15a depends on: F3a and the shell spec’s `SurfaceHost` mount contract (spec text only). 15a builds the K1/K2/K9 provider standalone against a keyboard-owned fixture harness manifested in this folder; F5 later mounts that provider — F5 code is not a 15a prerequisite.” Add matching sentence to keyboard §Sequencing and delete “mounted in 15a against fixture panes” dependency implication in its manifest HostApp row. |
| F-02 | Blocker | **F21-T7 session/state/bridge prerequisites unowned.** PLAN §3.20 lists at F21 start: pooled-history (C-21), command registry (C-31), suggestion provider (C-52), read-only spawn seam (R-13), model-call policy (R-22), instruction-enable (F-17), `reasoning?` field (C-30), state `keymapOverrides` (K8). Owned specs contain none: session’s 112 tasks (S2-12…15/C6-8/D1-8/P8-7/P8-8/STR-7 are the only late additions), state’s 21 (no `keymapOverrides`), bridge’s 46 (no `reasoning?` DTO task — only `reasoningLevels` effort). Consumer specs admit it: conversation C-21/C-30/C-31/C-52, review R-13/R-22, files F-17, keyboard K8 closure (“no state-spec task has landed yet”). §6 F21 row also has no session/bridge/state files for them, so 602/242 exclude them. | Add owned tasks before F21-T7 may start, e.g. in session §U: “S2-16 pooled submitted-prompt index (C-21)”, “S2-17 command registry (C-31)”, “S2-18 suggestion provider seam (C-52)”, “S2-19 read-only spawn + model-call policy seam (R-13/R-22, billable leg B-LIVE)”, “P8-9 instruction-enable record (F-17)” with files added to session manifest/§6 F21 row and counts restated; add bridge task “B-C15 `reasoning?` turn DTO field (C-30)” and state task “ST-22 `keymapOverrides` preference via `preferenceAdapter.ts` (K8)” — or delete each unowned item from PLAN §3.20 and from its consumer task. |
| F-03 | Blocker | **F21/F22 rust-host prerequisites unowned.** PLAN §3.20 lists “rust/host speech + external-editor seams (C-32), typed `FolderResult` seam (M-19), LSP host (SE-13, F22 family)”. None exists as an RP task/file: rust’s 139 tasks contain no speech-recognition, external-editor host command, `FolderResult`, LSP host, second-window host seam (shell S-16 prerequisite), V-22 picker injection (rust RP-F8 never mentions a picker), or F-12 native drag-drop fallback seam. Consumers admit gaps: conversation C-32, multimodal M-19, search SE-13 (“no rust LSP-host task exists… for the coordinator to assign”), shell S-16, verification V-22, files F-12. Speech/editor and LSP would also add command strings/files absent from §1/§6/bridge A-01. | Add RP-U22… tasks (host seam, command pin or IPC-only justification, manifest files, bridge wrapper tasks) sequenced in F21/F22 with §1/§6/count amendments — or explicitly cut each consumer to its named-unavailable end state (C-32 strip shows no-capability state permanently for v1; SE-13 ships UI against unavailable-by-absence with no host task; M-19 keeps `''` collapse documented) and delete the items from PLAN §3.20’s prerequisite list. |
| F-04 | Blocker | **`code_worktree_create` missing + double-sequenced.** PLAN §3.8: ratified ⇒ “rust create task lands before F8 and creation UI ships here [F8]”. PLAN §3.20 F21-T7 lists “ratified `code_worktree_create` rust task after the P14 gate” among F21-start prerequisites. Review R-10: rust task “not yet present in the rust spec”. Bridge has no wrapper task; PLAN §1’s pin list (34 + 5 terminal + F22 spill) excludes it, so bridge A-01 (“no other command string”) fails if F8 ships it; review Boundaries also forbids “inventing a worktree-create command”. RP-U7 (F18) is an internal factory, not this panel command. | Pick one home: amend PLAN §3.8 to read “ratified in 16a ⇒ one added rust task in F1 WS-D (reopen-before-F8 slot) + one bridge wrapper task in `ports/versioning.ts` + §1 pin `code_worktree_create` added (35th code pin) + A-01 count amended, creation UI in F8; refused ⇒ switch-only permanent” **and** delete the item from PLAN §3.20 F21-T7. Until both edits land, R-10 must be counted blocked-on-P14, not to-implement-in-F8. |
| F-05 | Major | **C-36 mermaid mount precedes its prerequisite.** Conversation C-36: website renderer (PLAN F22 slice) → `ui:sync` → “Code mount … in PLAN F21-T7 … once the sync has landed (mount reopens in F22 if the sync lands there)”. F21 executes before F22 (PLAN §3.20→§3.21), so the F21 mount forward-depends on F22. | Move C-36 mount wholly after the sync: delete C-36 from PLAN §3.20 F21-T7’s conversation list; add to PLAN §3.21 F22-T2: “after `ui:sync`, mount the synced mermaid renderer (conversation C-36)”. Amend C-36 step (3) to “in PLAN F22 after sync” with no F21 mount. |
| F-06 | Major | **Folder-complete denominator conflict (reopen pattern without a gate owner).** PLAN §7: “each folder reports done against its own checklist”, but checklists count tasks sequenced into later folders: shell S-16/S-17b→F21 (shell §Deferred closure), conversation C-13/21/30/31/32/36/52→F21/F22, files F-12→F22/F-17→F21/F-21→M-16, review R-13/R-22→F21/R-23b→F19, search SE-10/11/13/17→F22, tasks T-09/10→F18/T-16→(none), verification V-06/V-12→F20/V-20→F18, artifacts A-21c→F22, multimodal M-18/19/20→F22. PLAN §5 “done looks like” honestly excludes most of these, contradicting §7. F5’s post-F11 V1/B1 recheck likewise has no folder/pass owner. A strict serial executor cannot both “complete the folder” and obey the late sequencing. | Add to PLAN §5 a per-folder “folder-end denominator” line (core tasks checked at folder end; named later-folder halves checked at the named recheck gate, owner = that later folder’s writer), and amend PLAN §7 sentence to: “each folder reports done against its folder-end denominator in §5; later-folder halves are reported by their sequenced folder.” Give F5’s post-F11 recheck an owner task (e.g. in F11-T5 extension or a named 5b pass after F11). |
| F-07 | Major | **F4/F10-time session seams missing (forward deps on F6/F10).** PLAN §3.4 F4-T3a: F4 “declared incomplete until” title/archive/favorite write-back (tasks T-13), steering admission incl. `rejected-to-end-of-turn`, compaction emission, attachment manifest+secrets (M-28), `read_pdf` verdict are implemented/blocked. Session’s 112 tasks contain no title/archive/favorite record task, no task-content query seam (tasks T-11 “cross-folder request”), no goal-persistence seam (tasks T-16 — also absent from every PLAN §3 step), no draft-survival storage task (conversation C-42’s named owner seam), and no summary-creation seam (conversation C-46 “New task from summary”; nearest owned task is fork S2-8 in **F18**, after F6). `rejected-to-end-of-turn` appears nowhere in session spec (conversation C-13 defines it as UI derivation — PLAN and spec disagree on owner). | Either add F4-owned session tasks for record fields + content query + goal record + draft storage (and restate counts), or amend PLAN §3.4 F4-T3a to list only what session §D3/D5 actually owns and re-sequence T-11-fuzzy/T-13/T-16/C-42/C-46-new-from-summary into named later steps (C-46 creation with S2-8 in F18). State explicitly that `rejected-to-end-of-turn` is conversation-derived presentation, not a session persisted state. |
| F-08 | Major | **Replay-driver ownership contradiction.** PLAN §3.0 F0-T6 + §6 F1 + rust §15: driver `code_tools_replay.rs` created under F1, F0-T6 green at F1 exit before Folder 2. Rust RP-M9: “(driver owned by F11; fixtures/goldens here)” and RP-A4: “No top-level `snapshots/` until F11’s replay harness consumes scenarios”. F11 cannot own a driver that Phase 0 exit requires at F1 end. | Amend RP-M9 to: “First three scenarios + driver `code_tools_replay.rs` owned by F1 (PLAN F0-T6); F11 extends the harness, never creates it.” Amend RP-A4’s snapshots sentence to the same ownership. |
| F-09 | Major | **D-LOCAL gate contradicts its own fallback; Option B breaks firm manifest.** PLAN §2 D-LOCAL fallback: “Default until decided: account-only… seams designed so local tasks are conditional”. PLAN §3.0 Exit: “D-LOCAL decided (A/B/C recorded)” before Phase 0 closes — undecided therefore blocks F1 despite the fallback. Recording is also triple-homed (F0-T2 Phase 0, rust RP-E7 inside F1, practices 16a note). Under Option B, session §D7.1 deletes LP-5/LP-6 consumer hooks — but PLAN §6 counts `catalog/localCatalog.ts` as **firm** in F4’s 20, and session LP-5 is to-implement/firm under A/C. Outcome B thus silently changes the 242 firm count. | Amend PLAN §3.0 Exit to: “D-LOCAL decided, **or** proceeding account-only under recorded temporary-C (RP-E7 records the final A/B/C in F1; WS-E8/E9 remain gated)” with 16a named sole recording owner and RP-E7/F0-T2 as pointers. Move `catalog/localCatalog.ts` in §6 F4 from firm to COND (A/C only) and restate: firm = 241 if B is chosen. |
| F-10 | Minor | **Shared-file ownership not single.** `src/host/HostApp.tsx`: PLAN §6 counts its MODIFY once under F15, keyboard manifest says “shell folder owns”, shell S-17b makes the live mount “coordinator-owned host work in F21”, and M-19’s `FolderResult` amendment would edit it again in F22. `scripts/check-file-sizes.mjs`: rust RP-L4 “(F16 owns the edit)” vs PLAN §3.0/§3.22 + practices P6 “each folder extends the walk in its own PR”. Errors’ three CREATEs live in `src/code-mode/features/{verification,conversation}/…` — a root no folder governs (README folder table) — while counted under F14. | Name one owner per file per phase with explicit transfer (“HostApp.tsx: 15a integration mount (keyboard) → F21 live mount (shell/coordinator) → F22 FolderResult migration (host seam owner from F-03)”), fix RP-L4 attribution to practices P6 mechanism, and either move TransportStrip/RunActivityLine under their pane roots or add `features/` roots to README’s governed-code column. |
| F-11 | Minor | **15b rechecks F-02 before F7 exists.** PLAN §3.15: key acceptance “(C-15/C-16/F-02/S-08) is re-checked at the 15b integration gate” — but 15b runs right after F6 and files F7 (QuickOpen surface, files F-02) runs after 15b. | Amend to: “C-15/C-16/S-08 re-checked at the 15b gate; F-02 re-checked at F7 end against the 15a/15b binding table (earlier owner).” |
| F-12 | Minor | **Type-before-file seams (Banner, TaskSummary inputs).** PLAN §3.3 attributes the `Banner` type to “errors (F14a)”; errors spec sequences E15 (the type’s home, `BannerStack.tsx`) in **14b**, and state STORE slices (F3a) need the type before 14b exists. Likewise state ST-10’s derivation (F3a `summaries.ts`) consumes session-owned input fields guaranteed only in F4a; neither spec states whether F3a imports session types (impossible before F4) or defines a local structural shape. | State in both specs: “`Banner` type is created in 14a in `src/runtime/events.ts` (renderer stays 14b)” **or** “state defines a local structural slice shape; errors’ type must be structurally identical, checked by fixture at 14b”. For ST-10: “F3a `summaries.ts` defines its input structurally from ST-10’s field list and imports nothing from `session/`; F4a `record/schema.ts` must satisfy that shape (A-08).” |
| F-13 | Minor | **Seam labels without deliverables/points.** (a) PLAN §3.2 F2b “reopens after RP-I1/RP-F7/RP-F8” — all F1, already complete before F2a; no step in the sequence is named for the reopen, and F4 depends only on “F2a” while F7 depends on “F2”. (b) PLAN §3.6-pre “6a” names no file/task; its substance is F4’s `modalityGate.ts` + F2’s `shapes/media.ts`. | Add: “F2b completes immediately after F2a, before F3a (all payload deps are F1); F4’s ‘F2a’ dependency includes B-F6 enforcement/search shapes.” Replace “6a” with its file list: “6a = F4 `session/catalog/modalityGate.ts` (created in F4) + bridge `shapes/media.ts` attachment types (created in F2); no separate 6a pass or files.” |
| F-14 | Minor | **BLOCKED hygiene: bare IDs in spec rows.** PLAN §0/§2: “Every spec Status section tags each blocked task with its §2 ID — bare ‘blocked’ is a spec defect.” Violations (all traceable only via PLAN §2 rows): bridge B-C12 row+Status (no “B-CAT”); session C6-1b/M7-3b/M7-7/MC-4 (“blocked (B-C12)” — a task ID, not §2 B-CAT); session LP-1…LP-4 (“blocked (LP-1)” chain, D-LOCAL only implicit via §D7.1); practices P2b row (no “B-REPORT”); rust RP-I7 row (no “B-WIN” in row; §9 has it); rust RP-E1/RP-E2 “[BLOCKED on gate]” internal gates should be conditional to-implement per §0 mapping, not BLOCKED. Correct examples: artifacts A-09 (B-PLAN), conversation C-26 (B-UI), errors E20 + multimodal M-16/M-23…27/M-29 (B-CAT). | Retag each row in place, e.g. B-C12 → “**blocked on PLAN §2 B-CAT** (proposal: practices P13)”; session four → “blocked on PLAN §2 B-CAT via bridge B-C12”; LP-1…4 → “blocked on PLAN §2 D-LOCAL (LP-1)” / “blocked on LP-1 (PLAN §2 D-LOCAL)”; P2b → “BLOCKED on PLAN §2 B-REPORT (request: this task, 16a)”; RP-I7 → “[BLOCKED B-WIN — decision task]”; RP-E1/E2 → “[CONDITIONAL on RP-E1 gate verdict, this folder]”. |
| F-15 | Minor | **Stale/wrong cross-references.** (a) PLAN §0 rec.4 + §8: multimodal “6-file manifest” — spec manifest and PLAN §6 both have 7 (`MediaIntake.ts` added for M-18/M-20). (b) Rust RP-A2: protocol crate “sequenced in PLAN F21 (RP-U19)” — RP-U19 is BM25; extraction is RP-U17 (PLAN §3.20 F21-T6 correct). (c) PLAN §3.17 F18-T3: “sibling tasks T-09/T-10/T-13/T-14” for Mission Control — T-09/T-10 are the Mission Control tasks; T-13 is lifecycle, T-14 is done-unseen/stopping. | (a) Change both “6-file” mentions to “7-file”. (b) RP-A2: “(RP-U17)”. (c) PLAN §3.17: “sibling tasks T-09/T-10 (Mission Control; T-14 stopping posture rides the same records)”. |
| F-16 | Minor | **RP-A12 scanner proof forward-depends on F11 without a §2 home.** Rust RP-A12 requires the verification-owned scanner lane (V-26, F11) to pass over F1 fixtures, acceptance “planted-secret proof trips the lane when it lands”; practices P5 simultaneously creates the lane workflow in 16a. F1 can only exit because the synthetic-only prohibition makes the proof non-blocking — but no PLAN §2 row or F11 gate task names re-running RP-A12 proof at F11/14b. | Tag the proof leg explicitly: in RP-A12 add “planted-secret proof leg sequenced in F11 (V-26) and re-gated at 14b with E21; F1 fixtures synthetic/hand-authored until then”, and in practices P5 state whether the 16a workflow step or V-26’s `.gitleaks.toml` is the lane’s first creation (one home). |

No finding on REJECTED hygiene: every top-level rejected task checked
(files F-15, review R-21, search SE-12, keyboard K10, errors E6, session
C6-NP/MC-NP, rust RP-E3/E4/E5/G10/K6) carries rationale + a named implemented
alternative in its row or its spec’s closure table. No finding on DEFERRED:
see §(d).

## (d) Counts verification

**Tasks — 602 verified.** PLAN §7 per-folder counts were checked against each
spec’s Status/checklist line (all read in full):

| Folder | PLAN §7 | Spec Status line | Check |
|---|---|---|---|
| rust-platform | 139 | 139 distinct `RP-` checklist headers counted in spec (§4–§14A) | ✓ exact |
| bridge | 46 | “46 tasks: 45 to-implement, 1 blocked” (spec task list + §Status) | ✓ |
| state | 21 | “21 tasks: 21 to-implement, 0 blocked” (ST-01…21) | ✓ |
| session | 112 | “112 tasks: 102 to-implement, 2 rejected, 8 blocked”; 112 distinct task IDs counted in §Complete task list (incl. C6-1a/b, M7-3a/b, P8-3a/b, P8-4a/b, I2-4a/b/c splits) | ✓ exact |
| shell 26 · conversation 54 · files 24 · review 23 · search 17 · tasks 16 · verification 27 · artifacts 21 · multimodal 29 · errors 21 · keyboard 10 · practices 16 | as listed | Each spec’s checklist header states the same total (e.g. conversation “54 tasks: 53 to-implement, 1 blocked”, multimodal “29 tasks: 22 to-implement, 7 blocked”, practices “P1–P15 plus P2b = 16”) | ✓ all 12 |
| **Total** | **602** | 139+46+21+112+26+54+24+23+17+16+27+21+29+21+10+16 = **602** | ✓ arithmetic exact |

Caveat: 602 counts only tasks that exist in owner specs. The unowned
prerequisites in F-02/F-03/F-07 are **not** in any spec checklist, so the true
task total after fixing those findings will exceed 602 (see F-09 for the
242→241 direction under D-LOCAL=B).

**Files — 242 enumerated verified by reconciliation.** PLAN §6 row arithmetic
(56+18+9+21+11+20+10+8+6+7+9+12+7+4+4+10+8+2+7+8+5) sums to **242** ✓.
Spot-reconciled against spec manifests: F1 56 = rust §15 firm list counted
crate-by-crate ✓; F2 18 = bridge manifest 17 firm + 1 test-pattern (conditional
`localRuntime.ts` and 7 late B-U files correctly excluded to COND/F17–F22
rows) ✓; F4 21 = session 20 firm + 1 test-pattern (conditional `localTurn.ts`
and 9 late files correctly in F17–F22 rows) ✓; F14 4 CREATE + 7 MODIFY =
errors manifest’s 11 rows ✓; F15 4 CREATE + 4 MODIFY = keyboard manifest ✓;
F11 9 pane files (10th manifest row is the non-code `.gitleaks.toml`, counted
separately in PLAN §6) ✓; F17–F22 rows match rust WS-U + bridge B-U/S14 +
session U-task files one-for-one ✓. Test-pattern folders count 1 enumerated
entry each (3 total), so firm code files at landing = 239 + per-module tests,
exactly as PLAN §6/§7 state (no “242 paths” claim) ✓. Two method defects
(F-15): PLAN §8’s “6-file” multimodal mention (now 7) and its grep recipe,
which does not by itself reproduce the session count (6 §D2a constant rows
also match `^| \``). Totals themselves are correct under the stated
adjustments (test-pattern=1, COND excluded, MODIFY excluded) plus the
unstated constants-row exclusion.

**DEFERRED = 0 as a status.** Grep over PLAN + README + all 16 specs: the
only `[DEFERRED]` tag occurrences are PLAN §9’s undefer-closure prose
(“The former `[DEFERRED]` parking tag is removed…”). Every other hit is a
closure table’s historical “Was: deferred → Now: to-implement/rejected”
row (allowed), README’s “formerly deferred items” prose, or conversation
B17’s rendering phrase “math renders deferred to settle” (not a task status).
The three `audits/gaps-*.md` reports contain historical `[DEFERRED]`
quotations from the pre-revision corpus audits; excluded per scope.

**BLOCKED traces to §2 — mostly, with bare-ID defects (F-14).** Every blocked
task’s *meaning* traces to a §2 row via PLAN (B-CAT row names bridge B-C12;
B-REPORT row names P2b; B-WIN row names RP-I7), and every §2 row names
in-plan proposal/contract/experiment tasks (B-PLAN: F4-T8/F18 RP-U6/F12-T3;
B-LIVE: F0-T6/RP-U6/RP-U10/F21 Google leg; B-MAC/B-WIN: RP-I13/RP-U14/RP-U10/
11/12; B-SIGN: RP-I12/F16; B-CAT: bridge B-C12/F16 note/F22 resize; B-UI: F22
slice/F16-T2; B-GOOGLE: F21 leg; B-REPORT: P2b in 16a; D-LOCAL: §2 options +
F0-T2/RP-E7). Session’s 8 blocked = C6-1b, M7-3b, M7-7, MC-4 (all B-C12/B-CAT)
+ LP-1…LP-4 (D-LOCAL) ✓ by chain. The defects are citation-level only (F-14).

## (e) What could not be verified from the documents

- **Implementability.** This is a documents-only audit: whether any task, once
  written, actually satisfies its acceptance criteria cannot be verified
  from specs (no code, no builds — by design of this task).
- **Exhaustiveness of “no sibling task” gaps.** F-02/F-03/F-07 rest on the
  consumer specs’ own admissions plus full-text search of PLAN + all 16
  specs. Platform code (`src/host/**`, `src/runtime/**`) was not audited
  (out of the docs-only scope), so a seam partially present in platform code
  (e.g. a `FolderResult`-like return in `src/host/HostApp.tsx`) cannot be
  confirmed or refuted here — only that no *task* owns creating it.
- **Fixture-pane / fixture-harness files.** F5’s “two throwaway panes” and
  15a’s fixture harness (F-01) are named in PLAN prose but appear in no
  manifest; whether they are exempt test scaffolding or uncounted creates
  cannot be determined from the documents.
- **Import direction for ST-10/Banner shapes** (F-12): specs state ownership
  and field lists but no import statements, so compile-time feasibility at
  F3a end cannot be verified from text alone.
- **Bridge distinct-ID count** was verified against its Status line and by
  reading the full task list, not by a distinct-ID script count (bridge IDs
  are interleaved B-F6/B-F4/B-F5 in list order); rust (139) and session (112)
  were script-counted exactly.
- **D-LOCAL outcome** is open by design; F-09 verifies only that no outcome
  (A/B/C) breaks the *sequence* — B’s firm-manifest effect is documented
  there. Whether the user will decide at Phase 0 cannot be verified.
- **Website-repo slice (F22/B-UI)**: `../website/` is outside this repo and
  was not read; only PLAN/spec references to it were checked.
