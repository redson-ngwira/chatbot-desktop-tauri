# Research gaps — what "done" looks like beyond the local maps

Status: **research complete, docs only.** Date: 2026-12-06.
Coordinator task: four areas the 66 local maps leave thin. Each gap below
states the question, findings with URLs/dates/evidence tiers, and the
exact folder-spec change each finding forces. **This file changes no
spec by itself** — the coordinator applies the named edits to the named
specs (only the four files in this batch were writable here).

Method: Tavily via `execute` (`tools.tavily.tavily_search` /
`tavily_extract`, **keyed auth, no HTTP 432** — the rotated key works, so
no fallback was needed for search). One direct fetch failed (archived
Apple tech-note URL, 404) and is recorded under gap (d) rather than
silently routed around. Tiers: **T1** official/primary (vendor docs,
staff statements, local clone source), **T2** reputable secondary /
vendor self-measurement, **T3** third-party/issue-grade. Local verified
facts about our tree are labeled `LOCAL-VERIFIED 2026-12-06`.

---

## (a) Tauri 2 capability/permission presets — best practice 2026

**Question:** What does a correct, least-privilege Tauri 2 capability
setup look like, and how does ours compare?

**Local baseline (`LOCAL-VERIFIED`):** `src-tauri/capabilities/default.json`
exists: identifier `default`, `windows: ["main"]`, permissions
`core:default` + `core:window:allow-close` +
`core:window:allow-is-fullscreen` + `core:window:allow-set-fullscreen`.
`src-tauri/tauri.conf.json` has **no** `app.security.capabilities` list.
`src-tauri/src/lib.rs` adds a runtime webview-label guard rejecting every
non-`main` webview. Preview webviews therefore currently get no
capabilities (correct), but only implicitly.

**Findings:**

1. **T1 — one file per capability, referenced by identifier.** Official
   capabilities guide: "It is good practice to use individual files and
   only reference them by identifier in the `tauri.conf.json`."
   Inline-in-conf is the fallback, not the norm.
   https://v2.tauri.app/security/capabilities (accessed 2026-12-06)
2. **T1 — directory contents are auto-enabled unless you list them.**
   "All capabilities inside the `capabilities` directory are automatically
   enabled by default. Once capabilities are explicitly enabled in the
   `tauri.conf.json`, only these are used." This is our live risk: adding
   a second capability file would silently grant it to its windows.
   Same URL as (1).
3. **T1 — granularity is per-permission with scoped extensions;
   `deny` outranks `allow`.** Permission sets (`core:window:default`)
   decompose into individual `allow-*` permissions; a permission entry
   may be an object `{identifier, allow[], deny[]}` extending scope
   (e.g. `fs:allow-write-text-file` scoped to one path), and validation
   prioritizes `deny`. Capability fields: `windows`/`webviews`,
   `platforms`, `local` (default true), `remote` (URL-scoped remote
   origins — the dangerous knob, default off).
   https://v2.tauri.app/reference/acl/capability (accessed 2026-12-06);
   worked example https://v2.tauri.app/learn/security/using-plugin-permissions
4. **T1 — `core:*:default` sets are broader than most apps need.**
   `core:event:default` = listen/unlisten/emit/emit-to;
   `core:path:default` = resolve/dirname/basename/… (full tables at
   https://v2.tauri.app/reference/acl/core-permissions, accessed
   2026-12-06). `core:default` aggregates app/event/image/menu/path/
   resources/tray/webview/window defaults. Our frontend demonstrably
   needs window close/fullscreen (already itemized) and event/path from
   the synced `chat-ui` snapshot — which exact core APIs the snapshot
   calls was **not** audited here (T3 until grepped).

**Spec changes forced:**

- `docs/implementation/rust-platform/spec.md` — add a host-adapter task:
  (i) list capabilities explicitly in `tauri.conf.json`
  (`"capabilities": ["default"]`) so the auto-enable trap closes;
  (ii) split per-window files when the preview webview needs any
  capability (explicit empty/recognized set, never inherited `main`);
  (iii) replace `core:default` with itemized sets after grepping actual
  `@tauri-apps/api` usage in `src/**` + `packages/chat-ui/**`;
  (iv) `remote` stays unset/absent — recorded as a boundary.
- `docs/implementation/errors-observability/spec.md` §Boundaries — add:
  capability-denied invoke failures surface as a distinct transport code
  (they arrive as invoke rejects, `request.ts` path), never as
  `unknown`. (One-line boundary addition; no new task row.)
- `docs/implementation/practices-docs/spec.md` P9 — move "schema export +
  drift gate" trigger note to also cover capability-file review on any
  permission change (decision-note trigger list, P3).

## (b) Rust crate API design for agent cores — trait objects vs generics, error enums (Codex app-server evidence)

**Question:** At crate seams (executor, policy, transport), when do we
use `dyn Trait`, generics, or concrete enums — and what shape should
errors take?

**Findings:**

1. **T1 — decide object-safety at design time (Rust API Guidelines
   C-OBJECT).** "When designing a trait, decide early on whether the
   trait will be used as an object or as a bound on generics." Trait
   objects: no generic methods, no `Self` except receiver, vtable +
   fat-pointer cost, no monomorphization (smaller code). Generics:
   zero-cost dispatch, but one concrete type per instantiation and
   compile-time/code-size growth.
   https://rust-lang.github.io/api-guidelines/flexibility.html (accessed 2026-12-06)
2. **T1 — trait objects are the exception, chosen for heterogeneity.**
   RFC 2113: generics are the default ("favors a feature that is
   sometimes slower… often cannot be used at all"); trait objects win
   when ≥2 of: external implementors, heterogeneous collections at
   runtime, unknown-at-compile-time types.
   https://rust-lang.github.io/rfcs/2113-dyn-trait-syntax.html (2026-12-06);
   Book ch.18-02 https://doc.rust-lang.org/book/ch18-02-trait-objects.html
3. **T1 — error enums for handleable failures; reporting types only at
   the boundary.** RFC 2965 (Rust project error-handling): enums for
   failure cases that may need handling; convert to `anyhow`/`eyre`
   (or `Box<dyn Error>`) only when the error is "no longer expected to
   be handled beyond reporting"; prefer boxing concrete types over
   `dyn Error` conversion when stack size is the issue.
   https://rust-lang.github.io/rfcs/2965-project-error-handling.html (2026-12-06)
   API Guidelines (interoperability): public error types implement
   `std::error::Error` + `Send + Sync`; never `()` as an error type;
   document error conditions (C-FAILURE).
   https://rust-lang.github.io/api-guidelines/interoperability.html (2026-12-06)
4. **T1 — Codex app-server is the worked example of the pattern.**
   Official docs (extracted 2026-12-06): exactly one `initialize` per
   connection then `initialized`; pre-initialize calls →
   `Not initialized`, repeats → `Already initialized`; experimental
   surface gated by `capabilities.experimentalApi` — sending it unopted-in
   is rejected (`requires experimentalApi capability`). The `error`
   notification carries nested `{message, additionalDetails?,
   codexErrorInfo | null}` plus `willRetry: boolean` (turn stays alive
   when true); common `codexErrorInfo` values: `contextWindowExceeded`,
   `usageLimitExceeded`, `badRequest`, `unauthorized`, `sandboxError`,
   `{httpConnectionFailed: {httpStatusCode}}`. Backpressure is explicit:
   JSON-RPC `-32001` "Server overloaded; retry later" (exp. backoff +
   jitter), `-32600` + `data.reason: serverShuttingDown` on shutdown.
   https://developers.openai.com/codex/app-server (accessed 2026-12-06)
   This matches the local-clone reading in set-two `d2` (typed
   `CodexErr` → collapsed client projection) — docs and source agree.

**Spec changes forced:**

- `docs/implementation/rust-platform/spec.md` §1b — add the C-OBJECT
  decision explicitly: `ToolExecutor` exists to let the host adapter
  (Tauri/async/cancellation) sit behind one seam at a *single* call site
  with heterogeneous consumers (approval flow + execution flow + tests).
  That is ≥2 heterogeneity factors → `dyn` at the seam is justified, but
  the trait must stay object-safe (no generic methods, `&self` receivers,
  associated types avoided); internal hot paths stay generic/concrete.
  Record as the crate's first decision-note candidate.
- `docs/implementation/rust-platform/spec.md` §Boundaries — add RFC 2965
  rule: crate error enums must be handleable enums (no `anyhow` inside
  crates); `anyhow`-style reporting types allowed only in the host
  adapter's outermost layer. Error types `Send + Sync`, never `()`.
- `docs/implementation/errors-observability/spec.md` E1/E2 — align code
  naming with the app-server discipline: stable machine codes separate
  from display text (already specified), **plus** an explicit
  retry-verdict (`willRetry`-equivalent) computed by the E2 table and
  carried on the surfaced error, and a dedicated `sandbox` code
  (cf. `sandboxError` above; feeds gap (d)'s enforcement reporting).
  Overload handling (`-32001` shape) maps to E2's `ServerDirected` row.

## (c) Recorded-replay fixture formats beyond DeepSeek — sanitization/redaction rules

**Question:** Local `d3` gives DeepSeek's replay design (hand-authored
oracles, never auto-rewritten). What sanitization rules must govern any
fixture derived from real sessions before it can be committed?

**Findings:**

1. **T1 — OWASP Logging Cheat Sheet exclusion list is the floor.**
   Never log: passwords, access tokens, session identification values
   (hash if needed for correlation), encryption keys/primary secrets,
   database connection strings, sensitive PII (health/gov IDs), payment
   data, anything above the log store's classification. Sanitize all
   event data against log injection (CR/LF/delimiters); encode for the
   output format; "failures in the logging processes/systems do not
   prevent the application from otherwise running" (containment — same
   rule as d2 pattern 6). De-identify by deletion/scrambling/
   pseudonymization where identity isn't required.
   https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html (accessed 2026-12-06)
2. **T2/T3 — gitleaks-style scanner discipline for committed fixtures.**
   Practice (tool docs + practitioner configs): allowlist narrowest-first
   (specific secret value > specific path > global), keep
   `[extend] useDefault = true` or you silently drop the built-in
   ruleset, verify each allowlist change (`git log -p .gitleaks.toml` —
   who allowed what, when), and prove detection still fires by scanning
   a planted fake-live secret after allowlisting fixtures. Fixtures must
   carry **synthetic** secrets (recognizable placeholders), never real
   ones with a path exemption as the only protection.
   https://github.com/gitleaks/gitleaks (rules/config docs, accessed
   2026-12-06); allowlist narrowness discussion
   https://github.com/gitleaks/gitleaks/discussions/1877 (T3, 2026)
3. **T2 — version the redaction policy with the harness.** MLflow
   practitioner guidance: capture redaction events as spans in the same
   trace as the LLM call; version detection policy alongside model/prompt
   versions; track per-class precision/recall; record rule-set version,
   date, owner, unresolved risks. Synthetic approved examples form the
   regression set; live personal data does not belong in fixtures absent
   explicit authorization. https://mlflow.org/articles/pii-redaction-llm
   (accessed 2026-12-06)
4. **T3 (research-grade, do not adopt as default):** LLM-instruction-tuned
   natural-language redaction (arXiv:2608.14693) is a research result,
   not fixture infrastructure — noted so nobody imports it as the
   mechanism. Deterministic field rules (1)+(2) are the mechanism;
   human review of each fixture is the gate.
   https://arxiv.org/html/2608.14693v1 (accessed 2026-12-06)

**Spec changes forced:**

- **Verification folder spec** (`docs/implementation/verification/spec.md`,
  folder 6 in impl README order): add a sanitization
  gate section with exactly these tasks — fixture manifest declaring
  per-field provenance (synthetic/hand-authored/recorded-sanitized);
  OWASP exclusion field list applied at record time; scanner lane
  (gitleaks or equivalent, free) over `fixtures/` with narrow allowlist +
  planted-secret detection proof; redaction rule-set version stamped in
  each fixture header. Until those tasks land in that spec, no recorded
  fixture may be committed on the strength of `d3` alone.
- `docs/implementation/errors-observability/spec.md` E3 — extend the ring
  record rules: session/request IDs hashed-or-truncated per OWASP (we
  store `requestId` — specify its form), CR/LF/delimiter sanitization on
  every stored string, containment reaffirmed (already specified).
- `docs/implementation/practices-docs/spec.md` P3 — add "fixture secret
  policy" and "redaction rule-set versioning" to the decision-note
  trigger list; P5 dependency lane gains the fixture scanner as its
  second justification (free-tier check applies equally).

## (d) macOS Seatbelt + Windows sandbox — implementation references (official)

**Question:** Set-three `03` maps the subsystem×OS matrix and finds our
check runner Linux+bwrap only. What do official Apple/Microsoft sources
actually support for the other two platforms?

**Findings — macOS:**

1. **T1 (Apple DTS staff) — SBPL is not a documented API.** "The sandbox
   programming language (SBPL) is not documented for third-party use"
   (Quinn "The Eskimo!", Apple DTS, May 2025); `<sandbox.h>` is
   deprecated precisely because there is no supported SBPL.
   https://developer.apple.com/forums/thread/785446 (accessed 2026-12-06)
2. **T1 — the documented path is App Sandbox entitlements, and helpers
   inherit it.** Apple docs: a helper launched via `Process`/fork-exec
   inherits the app's sandbox; different capabilities require an XPC
   service, login item, or helper app — and violations are diagnosed via
   stderr reports. https://developer.apple.com/documentation/security/discovering-and-diagnosing-app-sandbox-violations (accessed 2026-12-06)
   Practical consequence: Codex-style generated SBPL profiles via
   `/usr/bin/sandbox-exec` (local clone `seatbelt.rs`, set3-03 — T1-local)
   work today but ride an undocumented language; forum evidence shows
   strict profiles aborting current runtimes on new macOS versions
   (T3, https://developer.apple.com/forums/thread/854443, 2026). Treat
   profile generation as version-fragile infrastructure needing per-OS
   smoke tests, with fail-closed fallback (refuse to run unsandboxed).
3. **Access note:** the archived Apple sandbox tech-note URL 404'd on
   direct fetch 2026-12-06; findings above rest on the live docs/forum
   sources cited, not the archive.

**Findings — Windows:**

4. **T1 — restricted tokens are the documented ordinary-app mechanism.**
   Microsoft Learn: `CreateRestrictedToken` disables SIDs, deletes
   privileges, and/or adds restricting SIDs; access requires **both**
   checks to allow (enabled SIDs *and* restricting SIDs); a restricted
   token derived from the caller's own primary token can be used with
   `CreateProcessAsUser` **without** `SE_ASSIGNPRIMARYTOKEN_NAME` —
   "enables ordinary applications to create restricted processes."
   https://learn.microsoft.com/en-us/windows/win32/secauthz/restricted-tokens
   and …/nf-securitybaseapi-createrestrictedtoken (accessed 2026-12-06)
5. **T1 — AppContainer is the heavier, profiled path; profileless
   variants are undocumented.** `CreateAppContainerProfile` creates
   per-user, per-app folders/registry with protective ACLs (impersonate
   for other users; `E_ACCESSDENIED` possible). Microsoft Q&A synthesis
   of the docs: no documented registration-free/storage-free LPAC mode;
   derive-only SIDs are for the already-exists case. (T1 for the profile
   API; T2 for the negative claim.)
   https://learn.microsoft.com/en-us/windows/win32/api/userenv/nf-userenv-createappcontainerprofile (accessed 2026-12-06)
6. **T1-local — Codex's Windows path is restricted-token + ACLs in-process**
   (`WindowsRestrictedToken`, default off, explicit enable), matching (4);
   set-three `03` + local clone are the implementation reference, and the
   enable-by-default choice is a product decision to record, not copy
   blindly. Job-Object lifetime/kill semantics pair with the token
   (set3-03 matrix).

**Spec changes forced:**

- `docs/implementation/rust-platform/spec.md` — the platform-check work
  (currently via set3-03) gains two explicit tasks: **macOS** — generated
  SBPL profile behind a version-probed generator, per-macOS-version
  smoke fixture (spawn `true` + one denied write), **fail-closed**:
  profile failure ⇒ typed `sandbox` error via errors-observability E1,
  never silent unsandboxed execution; record the undocumented-API risk
  as a decision note. **Windows** — restricted-token + ACL grants +
  Job Object as the default design; AppContainer only if a profiled
  product requirement appears (recorded rejection, cf. finding 5).
- `docs/implementation/errors-observability/spec.md` E1 — add `sandbox`
  to the code union (finding (b).4 alignment) and require enforcement
  reporting: every sandbox denial surfaces code+path+remedy, feeding the
  E4 transport strip (d2's "separate transport from tool failure").
- `docs/implementation/practices-docs/spec.md` P9 — record the macOS
  SBPL-undocumented risk + Windows token-over-AppContainer choice as
  named triggers for the first two decision notes after P3 lands
  (alongside E1/K8 seeds).

---

## Cross-gap summary (one line each, for the coordinator's merge pass)

| Gap | Done looks like | Specs changed |
|---|---|---|
| (a) Tauri presets | Explicit capability list in conf; per-window files; itemized permissions after usage grep; `remote` absent | rust-platform (new host task), errors-observability §Boundaries, practices-docs P3/P9 |
| (b) Rust API design | Object-safety decided per trait (C-OBJECT); enums in crates, reporting types at boundary; `willRetry`+`sandbox` codes | rust-platform §1b/§Boundaries, errors-observability E1/E2 |
| (c) Replay sanitization | OWASP exclusion list at record time; narrow scanner allowlist + planted-secret proof; rule-set version stamped per fixture | verification spec (named tasks), errors-observability E3, practices-docs P3/P5 |
| (d) Seatbelt/Windows sandbox | macOS: version-probed SBPL + fail-closed; Windows: restricted token + ACL + Job Object, AppContainer rejected-with-reason | rust-platform (platform tasks), errors-observability E1, practices-docs P9 |

Nothing above was run live against Tauri/macOS/Windows targets; all
findings are documented behavior (tiers as cited), and our tree facts are
`LOCAL-VERIFIED` reads. Where tiers conflict (gap d, negative claims),
the conflict is stated in-line rather than resolved by assertion.
