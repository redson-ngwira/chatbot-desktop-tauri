# States and onboarding — cross-product UI/UX map

## Sources

Local source wins over web claims (`docs/reference-agent-map/00-web-research.md:3`, `README.md:14`); shell/focus background is from `docs/reference-agent-map/15-ui-shell-interaction/map.md`. This map narrows to state presentation.

Local: **Codex** `codex-rs/tui/src/onboarding/{mod.rs:20-21,onboarding_screen.rs,welcome.rs:1-153,trust_directory.rs:59-120,auth.rs}` plus snapshots; **archived OpenCode** `internal/tui/components/dialog/init.go:13-189` gated by `internal/config/init.go:19-60`, wired in `internal/tui/tui.go:127-176,369-374`; **DeepSeek web** `packages/client/web/src/boot.ts:46-159`, `ui-conversation/.../ConversationRoot.tsx:254-361`, `EmptyHero.tsx:27-134`, `InputBar.tsx`, `locales.ts:165-166`. Current surface: `src/code/CodeWorkspace.tsx:41-52,166-206`, `hooks/useCodeAccount.ts:14-88`, `components/CodeChat.tsx:53,97-175`, `Composer.tsx:73-168`, and pane texts in `FilesPane/ReviewPane/Changes/TracePane/TerminalSession/BrowserPane/ProjectSearch.tsx`.

Web (Tavily search+extract): Claude Code quickstart/auth (`code.claude.com/docs/en/quickstart`, `/iam`) and error reference (`/errors` — retry countdown, malformed-response, credential diagnostics); Gemini CLI auth (`google-gemini.github.io/gemini-cli/docs/get-started/authentication`); Cline provider config (`docs.cline.bot/provider-config/openai-compatible`, `/getting-started/config` — Verify, error taxonomy); Zed (`zed.dev/docs/getting-started` welcome page, `/worktree-trust`, `/ai/use-api-access`); Windsurf/Devin (`docs.devin.ai/desktop/getting-started`, `/desktop/troubleshooting/windsurf-common-issues`). Cursor official docs were thin on onboarding internals; claims rest on third-party guides/release notes and are flagged unverified. No product was run live; no billable request made.

## Anatomy

**1. A gate, as a state machine — not a splash.** First run is: unauthenticated → authenticating → authenticated-but-folder-untrusted → ready. Codex makes it literal: `Step::{Welcome,Auth,GatewayDevice,TrustDirectory,GovCloudGuidance}` with `StepState::{Hidden,InProgress,Complete}` (`onboarding_screen.rs:72-98`); only Complete steps render above the first InProgress one (lines 245-273). Claude/Gemini collapse to auth-only (Gemini's menu: Login with Google / API key / Vertex AI). Editors (Cursor, Windsurf/Devin, Zed, Cline) defer: the editor opens and agent features degrade until account/provider/trust is set.

**2. One resident composer, several postures.** Mature shells change the composer's posture — *inert* (prerequisite missing), *blocked* (named, user-clearable reason), ready, busy — instead of swapping screens. DeepSeek: "inert is a prop, not a different tree, so the textarea DOM survives" (`ConversationRoot.tsx:319-324`); `blocked ≠ disabled` because "choosing a model is how the user clears it" (lines 338-342). Mount/unmount swaps lose drafts/focus (cf. OpenCode flag-order risk, `15-ui-shell-interaction/map.md:82`).

**3. Derived busy state.** Spinner = function of independent lifecycles (turn running, MCP starting), never a hand-cleared boolean (Codex `chatwidget.rs`, via `15-.../map.md:36`). Claude's retry surface is the richest web example: `Retrying in Ns · attempt x/y`, cause named (network/TLS/rate-limit) from attempt 1 for actionable failures, tips suppressed during retries (`code.claude.com/docs/en/errors`).

**4. Errors routed to their owning surface.** (a) *Step/inline*: stay on the step, preserve input, name the cause — Codex API-key failure returns to `ApiKeyEntry` with a footer error (`auth.rs:1064-1074`); trust-persistence failure resets selection but keeps the step InProgress (`onboarding_screen.rs:1017-1032`). (b) *Pane*: tool/file/preview failures stay in that pane. (c) *Boot*: refuse a half-shell and name failures (DeepSeek `boot.ts:137-158`). Anti-pattern: one global string funnelled from many hooks — desktop-tauri's `CodeWorkspace.tsx:41,199-206` today.

**5. Empty states scoped to the surface, with a next action.** Zed: welcome page only in the empty centre pane; other empty panes show "a standard empty state". DeepSeek's hero is a *blank-session* state, not loading: while replaying, the composer is hidden (`settling`, `ConversationRoot.tsx:254-271`) rather than flashing hero→docked, exempted when the summary proves blank. Codex's welcome reserves a fixed animation stage "so its motion never shifts the choices" (`welcome.rs:1-2,118-132`) and hides it below 64×41.

**Dismissal semantics.** Esc/dismiss must be declared per surface. Codex discards buffered keys when the trust step activates (`onboarding_screen.rs:946-960`) and suppresses printable quit (`q` = text) while typing an API key (lines 439-450). OpenCode's init Esc/`n` writes a permanent flag file (`config/init.go:44-60`) — a far heavier dismissal than it looks.

## Per-product behavior

**Claude Code.** First launch in a folder prompts browser login (subscription/Console); a set `ANTHROPIC_API_KEY` can be approved inline to skip it; `/login` re-authenticates in-session, `/status` shows which credential is active (the error reference routes revoked/disabled/not-in-use cases there, with remedies like `aws sso login …` then retry). Empty prompt shows version/model/working-directory above it with `/help`, `/resume` — no suggestion cards in the CLI surface. Retry/error behaviour per Anatomy §3; a completed response is kept if failure arrives after it, and an HTTP-200 non-API body (proxy sign-in page) ends the turn with a named cause, no retry.

**Cursor.** (Partly unverified — see closing section.) Third-party guides describe a welcome flow: sign-in, optional VS Code import (settings/extensions/keybindings), theme/keymap. Agent features are account-gated. Release notes expose the edge-case work that matters here: empty Projects section no longer flashing at startup, IP-allowlist blocks explained in the branch picker, offline self-hosted worker *named as offline* instead of asking for a repo URL, task lists that retry/recover or show an explicit empty state. Borrow the named-cause blocked/offline composer, not the undocumented wizard.

**Windsurf → Devin Desktop.** Official flow now: theme → Devin login → starting page centred on the agent input (type a task to start a session; recent projects/session list/settings reachable from it); VS Code/Cursor import stays available *after* onboarding via the palette — import is not a gate. Failure anatomy is honest but manual: a Cascade panel that "goes blank" is fixed by deleting `~/.codeium/windsurf/cascade` and restarting; diagnostics download from the panel menu. Lesson: an empty/broken panel without in-product recovery sends users to delete data by hand. Branding is in transition (Devin web ≡ Devin Desktop Agent Window), so labels are unstable.

**Gemini CLI.** Auth is an explicit first choice — Login with Google (browser, cached credentials; use the account tied to a Google AI subscription), Gemini API key (env var/prompt), or Vertex AI — with a user-type→method→cloud-project-required table. Distinctive edge: headless/non-interactive with no cached credential and no env var exits immediately with an error naming the remedy, instead of hanging on an unanswerable prompt. Fail closed, fast.

**Cline (VS Code).** No hosted-account gate; onboarding *is* provider configuration: pick provider, enter base URL/key/model ID, click **Verify** (`docs.cline.bot/provider-config/openai-compatible`). Errors are per-cause — Invalid API Key / Model Not Found / connection — each with a different fix. Config splits global (`~/.cline/data/settings/`) vs project (`.cline/`), "keep secrets out of the repo". Verify is the transferable gem: a cheap safe smoke test turns "is my key right?" from a failed first task into a reversible check. Risk: form-before-value; mitigated only by per-provider preset pages.

**Zed.** Cleanest editor/AI separation: no account needed; no folder → welcome page (open folder / clone / docs) that disappears on open and returns via closing centre-pane items or the Welcome command. AI keys are per-provider in Agent Settings, stored in the keychain or env var (`ANTHROPIC_API_KEY` etc.), never in `settings.json`. Trust *is* gated, carefully: worktrees start **restricted** (project settings/tasks/hooks, language/MCP servers withheld), title-bar `!` opens the security modal, trust persists per host, `trust_all_worktrees` is an explicit discouraged escape hatch. Restricted ≠ broken: editor works, execution waits, reason is in chrome.

**Codex TUI (local).** The most complete first-run machine here. Steps compose conditionally (logged-in → Welcome Complete; forced login method pre-selects the option; remote trust resolves the git root, `onboarding_screen.rs:210-235`). Auth sub-states: PickMode, continue-in-browser, device code, API-key entry, Bedrock/GCP wizards, gateway picker/OAuth + failure state, explicit successes (`auth.rs:84-146,1211-1223`). Clipboard copy of the login URL reports Copying/Copied/Busy/Could-not-copy in the same footer (lines 783-798). Setup disconnect is hard-named: "Codex lost its connection during setup. Restart Codex to continue." (`mod.rs:20-21`). Trust disclosure covers trust/restricted/existing-task branches before consent (`trust_directory.rs:59-99`); buffered Enter from the prior screen is discarded on activation (tested lines 1110-1174). Animation freezes while copyable auth material shows, so selection isn't interrupted (lines 275-283).

**OpenCode archived TUI (local).** Minimal, instructively so. First entry to a project (no `init` flag file, `config/init.go:20-42`) shows one dialog: initialisation creates an `OpenCode.md` memory file; Yes/No (Tab/arrows toggle, Enter confirms, `y`/`n`/Esc answer). No auth gate, no trust disclosure, no dialog loading state in this checkout. Asked before any value is seen, with permanent dismissal semantics. The anti-pattern Codex's machine and Zed's restricted mode both avoid.

**DeepSeek web (local).** No auth wizard in this client; onboarding = workspace choice inside the empty conversation. Blank session = hero (brand mark, headline, preview badge, workspace chip, agent-preset slot) around the *same* centred composer (`EmptyHero.tsx:114-134`). No workspace → chip shows "Choose workspace" placeholder and the composer is inert with a workspace placeholder; clicking opens the picker (`EmptyHero.tsx:38-62`; `ConversationRoot.tsx:324-337`). Blocked keeps the model seat live; parent-offline disables send but keeps Stop, with spoken reason (`locales.ts:166`). Boot page tracks per-plugin states and refuses to mount half-activated shells, naming failures (`boot.ts:118-158`). No suggestion cards in the hero read here.

## Interaction flows

**F1 Hosted-auth first run.** Launch in folder → auth is first InProgress step → pick method → browser/device round-trip → in-place success → trust step if needed → composer. Any failure returns to the same step, input preserved; quitting mid-auth cancels the attempt and exits rather than stranding an unauthenticated prompt (Codex lines 387-401).

**F2 BYOK first run.** Editor opens ungated → agent settings → provider + key → Verify/first-send → per-cause errors route the fix. Trust, if any, withholds execution only (Zed restricted; Codex trust step).

**F3 Empty → first prompt.** Hero mounts around the resident composer → prerequisite (workspace) flips inert→ready without remounting the textarea → first send moves hero→docked in place. Zed variant: welcome lives in the centre pane only.

**F4 Loading a session.** Outcome unknowable during replay → settle/hide rather than flash the wrong layout (DeepSeek exemption when summary proves blank). Derived busy also covers MCP startup before the turn begins.

**F5 Mid-turn failure.** Spinner gains reason+countdown+attempt (Claude); exhaustion/non-retryable body ends the turn with named error, completed text kept. Recovery = send again; no silent restart loop.

**F6 Tool/approval failure.** Tool errors render in the tool card/Checks pane. Approval wait is *awaiting*, not error: approval card, plan approval, recovered-after-restart approval each own a surface (`CodeChat.tsx:119-160`). A timeout must expire to "not approved — paused", never auto-approve or spin forever; no doc read here specifies timeout copy — desktop-tauri must define it.

**F7 Shell account failure.** `useCodeAccount` separates checking / error ("Could not confirm your account.") / signed-out; `CodeWorkspace:166-192` renders three screens with Try again, Local Code, or Go to Chat. Currently stronger than in-workspace errors (F8).

**F8 Pane failure.** Errors inherit their surface's scope: search busy/error under its heading (`ProjectSearch.tsx:44-45`), review error+refresh (`ReviewPane.tsx:68-90`), terminal error inside the kept-mounted session (`TerminalSession.tsx:55-71`). The global banner is only for cross-cutting guards (folder change).

## State catalog table

| State | Trigger | Surface | Recovery | Exemplars |
|---|---|---|---|---|
| Unauthenticated | No cached credential | Auth step/gate | Browser/device login, key approval | Claude, Gemini, Codex PickMode |
| Authenticating | Login in flight | Same step, footer busy | Cancel exits setup | Codex continue-in-browser |
| Auth/key rejected | Bad/revoked key, org disabled | Same step, input kept, named cause | Fix credential, re-login, `/status` | Codex ApiKeyEntry; Claude errors |
| BYOK setup | Provider chosen, no key | Settings form | Paste key, Verify, test prompt | Cline; Zed settings |
| Model unavailable | Catalog empty/filtered | Composer model seat (blocked) | Refresh models, pick/configure model | DeepSeek blocked; `Composer.tsx:127` |
| Folder untrusted | New worktree/project | Trust step/restricted banner | Trust, open restricted, quit/keep | Codex trust; Zed restricted |
| Trust write failed | Config persistence error | Trust step stays, error line | Retry (selection reset) | Codex `persist_selected_trust` |
| Setup disconnect | App-server lost mid-setup | Hard failure | Restart product | Codex `SETUP_CONNECTION_LOST` |
| Boot loading | Bundles activating | Boot page, per-entry states | Wait | DeepSeek `boot.ts` |
| Boot failed/pending | Import error, missing service | Boot failure list, no mount | Fix named entry | DeepSeek audit |
| Session settling | Replay, blank? unknown | Composer hidden | Auto; blank-summary exemption | DeepSeek `settling` |
| Empty conversation | Blank session, workspace set | Hero + centred composer | Type / pick preset | DeepSeek; Devin start page |
| Empty, prerequisite missing | No workspace/folder | Hero, placeholder chip, inert composer | Choose workspace via chip | DeepSeek; Zed welcome |
| Empty editor | No folder open | Welcome, centre pane only | Open/clone/docs | Zed |
| Empty pane | Files/review/search/checks blank | Pane text + primary action | Open folder/file, run search | desktop-tauri panes |
| Turn running | Prompt sent | Spinner/activity, streaming cell | Stop; queue/steer | All; Claude spinner |
| Retrying | Rate-limit/overload/transient | Spinner: reason + attempt x/y | Wait auto or stop; status page (529) | Claude errors |
| Tool failure | Tool errors/times out | Tool card, Checks pane | Inspect, retry turn, adjust perms | `ToolActivity` |
| Approval pending | Consent needed | Approval card (awaiting) | Approve/reject; Esc declared | `ApprovalCard` |
| Approval recovered | Restart/pending call found | Recovered-approval card | Approve recovered / discard | `RecoveredApproval` |
| Offline/network | No route, TLS, proxy page | Named cause, send blocked w/ reason | Retry online; fix proxy; status | Claude; Cursor notes |
| Headless, no credential | Non-interactive, unconfigured | Immediate exit + remedy | Set env var / log in first | Gemini CLI |
| Account check failed | Session fetch errors | Account screen alert + Try again | Retry / Local Code / Go to Chat | `CodeWorkspace:175` |
| Signed out | No session user | Account screen prompt | Go to Chat / Local Code | `CodeWorkspace:183` |
| Global banner | Cross-cutting failure/guard | Dismissible top banner | Dismiss (state kept) or obey guard | `CodeWorkspace:199` (1 string today) |

## Transferable patterns for desktop-tauri (CodeWorkspace account screen, error banner, empty panes)

**Keep the account screen; grow its honesty.** `checking→status / error→alert+Try again / signed-out→prompt`, each with a working alternative (Local Code, Go to Chat) (`CodeWorkspace.tsx:166-192`) is the F1 shape in miniature — stronger than in-workspace handling. Add cause class + attempt count to Try again (network vs account vs catalog), so retry is meaningful.

**Banner stack, not one string.** Today many hooks overwrite a single `error` (`CodeWorkspace.tsx:41,46,199-206`); a second failure erases the first and dismissal loses scope. Port scope routing: banners `{id, scope, message, retry?, dismissible}` — pane-local errors stay in panes (search/review/terminal already do; extend to files/documents/git hooks calling shared `onError`), global banner only for cross-cutting guards (e.g. unsaved-edits guard, line 147 — dismissing it must not imply the guard passed).

**Composer postures with reasons.** `Composer.tsx:75,102-106,127-131,156` encodes no-folder and no-model as silent disables. Adopt DeepSeek's split: *inert* (placeholder names the prerequisite; the satisfying control — Open folder — stays live), *blocked* (reason in placeholder; model seat + Refresh models stay live, cf. `CodeSidebar.tsx:72-76`), ready. Disabled Send must show why.

**Empty panes: why + one action.** Keep the best locals: Review distinguishes filtered-empty from truly-empty (`ReviewPane.tsx:85-90`); Trace splits no-calls-yet vs no-match (`TracePane.tsx:25`). Apply everywhere: Files pairs "Open a project file" with Open folder when `!root`; Changes pairs "No proposed edits" with what creates one; align `role`: errors `alert`, loading `status` (`GitCommit.tsx:17,23`, `WorktreePanel.tsx:34` currently use `status` for errors). Empty/loading/error is a triad per pane (search already models it, `ProjectSearch.tsx:44-45`).

**Loading without layout theft.** Reserve stage/pane geometry (Codex fixed stage; Zed pane-scoped welcome); pane-local status lines for short waits ("Loading file…", "Reading worktrees…") over spinners; never flash hero↔transcript during replay (DeepSeek `settling`). Don't upgrade "Checking your account…" to a skeleton implying content is coming when signed-out is likely.

**Trust/profile as declared decisions.** No trust gate exists today (folder opens immediately). If added, port Codex/Zed whole: restricted-open first-class, consequences before consent, persistence failure keeps the step with input preserved, buffered input discarded on activation. Meanwhile the Local↔Connected switch (`CodeWorkspace.tsx:159-164`) should say why when refused (busy/dirty), via the guard banner — not no-op silently.

**Approval timeout is a state.** `RecoveredApproval` handles restart; extend to expiry: "not approved — task paused" with Resume/Discard, never auto-proceed. Keep Esc declared per approval surface (`15-ui-shell-interaction/map.md:90-91`).

**Pane boot failures name themselves.** Terminal/preview/git mount failure should render pane title + named failure + retry inside the pane (DeepSeek boot shape at pane scope), shell intact — never a blank inspector (the Windsurf blank-Cascade mode).

Boundaries unchanged (`15-.../map.md:96`): behaviour ports only — no Tauri renames, no IndexedDB/journal changes.

## Unverified claims

1. **Cursor internals.** Official docs extracted here don't document the welcome wizard, empty-chat suggestions, or spinner/error copy; onboarding claims rest on third-party guides + release notes. Steps/order/labels unverified.
2. **Windsurf/Devin identity.** Product renamed/converged in 2026; which behaviour belongs to which brand, and current labels, unstable. Data-dir remedies are as documented at extraction.
3. **Claude retry specifics are versioned.** Countdown format and attempt thresholds (reason by attempt 3 as of v2.1.198) change per release; pattern verified, exact strings time-sensitive.
4. **Gemini/Cline/Zed live flows.** Auth menu, Cline wizard entry wording, and Zed modal/empty-panel copy are from docs/guides, not live runs; exact TUI/wizard rendering unverified.
5. **Codex App UI.** The graphical client/Inbox is not in the reference repo (`15-.../map.md:100`); all Codex claims here are TUI-only. Gateway/GCP/Bedrock variants read via source/snapshots, not run.
6. **OpenCode current product & DeepSeek hosted chat.** Only archived Go OpenCode and the local DeepSeek harness client were read; no claims about current OpenCode onboarding or public DeepSeek chat welcome.
7. **No live verification.** Nothing installed/run; no auth, offline, or timeout path exercised. Approval-timeout copy is unspecified in sources read — desktop-tauri must define and test its own. Line citations will drift.
