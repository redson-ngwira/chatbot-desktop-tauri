# Windsurf's powerful features — deep map

## Scope and sources

Accessed **2026-12-06**. This map goes below `docs/second-agent-map/p3-windsurf-devin/map.md`: problem, mechanism, activation, limits, failure modes — not surface names. Three eras must not be fused:

1. **Cascade (legacy)** — former built-in agent. Officially Devin Desktop "no longer starts new Cascade conversations and no longer opens old ones"; selector no longer offers it. Historical evidence, not a current API.
2. **Devin Local (current built-in)** — shares the Devin CLI harness: five modes, allow/ask/deny permissions, OS sandbox, Fast Context, skills/rules/hooks/MCP/plugins, subagents, worktrees.
3. **Devin Desktop / Agent Command Center (current shell)** — ex-Windsurf IDE (rebrand 2026-06-02, official FAQ) managing local, cloud Devin, and third-party ACP agents. `docs.windsurf.com` now resolves into the Devin docs tree.

**Evidence tiers:** **E1** current official docs (docs.devin.ai, fetched 2026-12-06). **E2** official vendor research (Cognition blog, self-evaluated). **E3** official changelog/blog, historical. **E4** third-party, unverified. **Thin/⚠** = official docs silent, inconsistent, or superseded. Marketing numbers are never promoted by repetition. Primary E1: Fast Context; Cascade (legacy); Memories & Rules; Devin Local Customizations/Modes/Worktrees; Previews; Browser; Terminal; Agent Command Center; ACP; Models; Quota. E2: Cognition "Introducing SWE-grep and SWE-grep-mini" (2025-10-16). No live run, screenshots, or model calls.

## Feature catalog (table)

| Feature (era) | Problem | Mechanism — tier | Activation | Limits | Failure modes |
|---|---|---|---|---|---|
| **Fast Context / SWE-grep(-mini)** | Sequential search burns first turn, pollutes context (E2: >60% of first turn) | RL-trained retrieval subagent, ≤8 parallel grep/read/glob × ≤4 turns, returns files+line ranges not prose (E1 shape; E2 training/evals) | Auto on code-search queries (Devin Local, E1); Cascade era also `Cmd+Enter` force (E2) | Hard 8×4 cap; main agent must re-read pointers | Precision-weighted misses need re-search; 20×/2,800 tok/s are vendor inference claims, not end-to-end (Deep dive) |
| **Cascade Code/Chat** (legacy) | Editing vs. answering need different consent | Code edits+runs tools; Chat answers, may *propose* code for accept/insert (E1) | Mode selector | Chat read-only guarantee unstated (thin) | E4 "Ask/Plan/Code" for Cascade is back-ported, contradicted by E1 |
| **Devin Local Code/Smart/Ask/Plan/Bypass + Autonomous** | Prompt fatigue vs. safety | Modes govern only actions no rule covers; deny>ask>allow, org beats Bypass. Smart = fast judge model auto-approves "safe" actions. Sandbox ⇒ Autonomous capability prompts (E1) | Selector or `/code /smart /ask /plan /bypass`; `megaplan/ultraplan/masterplan` forces deeper Plan, prior mode restored (E1) | Smart gradual rollout; Code auto-approves workspace edits unless org forbids | Judge false-safes; ⚠ Enterprise default-on disputed between two E1 pages (p3) |
| **Planning agent + in-thread Todo** (Cascade) | Executor loses long view on long tasks | Background planner "continuously refines long-term plan"; selected model acts short-term; Todo in transcript (E1, one paragraph) | Auto for complex tasks; edit by asking; auto-revised on new info e.g. Memory (E1) | No approval gate/format/cost documented (thin) | Silent plan drift; correction costs a prompt; Devin Local Todo rendering undocumented |
| **Devin Local Plan mode** | Implementing before agreement | Read-only exploration, clarifying questions, interactive options, external Markdown plan outside repo, session-persistent, `@`-mentionable (E1) | `/plan`/keyword; exit via **Implement**, leave-Plan approval, manual switch (E1) | Plans in `~/.devin/plans/` (E1) | Stale plan re-implemented verbatim after context switch |
| **Checkpoints/revert** (Cascade) | Agent edits hard to unwind | Prompt-hover/ToC revert to step state; named snapshots anytime (E1) | Hover prompt; create in conversation | ⚠ "Reverts are currently irreversible!"; storage undocumented; no Devin Local equivalent documented | Irreversible revert destroys later good work; untracked-file scope unstated |
| **Memories** (Cascade only) | Re-explaining across conversations | Auto-generated, workspace-scoped, retrieved when "believed relevant"; or "create a memory of …"; editable in Customizations; credit-free (E1) | Automatic extraction, or prompt (E1) | No path/format/expiry/export documented; no Devin Local equivalent — migrate to rules/skills (E1) | Stale/wrong memory silently steers sessions; opaque retrieval |
| **Rules** (both, different formats) | Persistent conventions without re-prompting | Cascade: `global_rules.md` + `.windsurf/rules/*.md`, glob/description, ≤12,000 chars. Devin Local: `AGENTS.md` root→workdir hierarchy + `.devin/rules/*.md` `trigger: always_on\|glob\|model_decision\|manual`; legacy imported (E1) | Always-on at start; glob/model/manual per trigger | Devin Local warns rules cost tokens on *every* message (E1) | Bloat taxes every turn; `.devin`+`.windsurf` both load (global file excepted) ⇒ double-injection risk |
| **Workflows** (Cascade only) | Repeatable procedures (deploy, PR comments) | Markdown steps via `/[name]`, sequential, chainable; precedence system>workspace>global>built-in (E1) | Manual only — never auto-invoked (E1) | ≤12,000 chars; Devin Local unsupported → skills | Brittle steps; same-name system workflow shadows workspace one |
| **Skills** (Devin Local) | Procedures needing scripts/templates, only sometimes relevant | Progressive disclosure: name+description by default, full `SKILL.md`+files on invocation (E1) | Auto by description match, or `/skill-name`; plugins `/<plugin>:<skill>` | Hinges on description specificity (E1) | Wrong skill auto-fires; right one unmatched |
| **MCP** (both) | External tools/data in-loop | Devin Local: `.devin/mcp_config.json` (+`.local`, `~/.config/devin/`), stdio/HTTP/SSE+OAuth, registry union, prompt-by-default (E1). Cascade era: 1 Flow credit/call (E3, defunct) | Per project/user config; Customize-page install | Registry = union of all configured; prompts unless allowed (E1) | OAuth expiry mid-task ("Needs authentication", E1); unexpected server present via union |
| **ACP agents + Command Center** (shell) | One manager for many own/third-party/cloud agents | Open ACP; registry `~/.windsurf/acp/registry.json` (+Next/Windows), team registry via admin; binaries must pre-exist — Desktop never downloads them (E1). Sidebar filter/sort/group; running sessions greyed/read-only; one opt-in OS notification/session, off by default (E1) | Enable in Devin User Settings → Agents; new-session selector (E1) | Enterprise third-party off by default; all agents+hooks off in Restricted Mode (E1) | Provider owns billing/privacy, terms excluded (E1); separate auth (`/login`, env) (E1) |
| **Previews/Browser + element-to-context** | "This button, here" unexplainable in text | A: Browser tab — own persistent cookies/history, picker any page, React names on localhost, isolated capture externally, Design Mode, agent cursor/favicons, user clicks pass through. B: Preview proxy (SSH/WSL/ACP) — agent proxies dev server, picks+console land as pending `@` context (E1) | Ask to preview; `+`→Browser; Send element/Selecting/right-click Add to chat (E1) | ≥3.15 (≥3.16 Ent.); listeners Chromium-optimized; agent can't close user tabs (E1) | Non-Chromium listener gaps; enterprise allowlist checks every load/redirect/popup, blocks credentialed URLs (E1); pending-context bloat |
| **Terminal** (both) | Agent shell clobbering user's terminal | Dedicated agent terminal (`zsh`/`bash` fixed, loads rc/env) separate from user's; `⌘I` NL→CLI; `⌘L` selection→agent; `@`-terminal (E1) | Rules+mode gate agent commands (E1) | Windows agent-terminal story thin | rc side effects inherited; trace selections can leak secrets |
| **Worktrees/parallel** (both, divergent) | Parallel agents race on same files ("second edit will fail", E1) | Per-session worktree `~/.windsurf/worktrees/<repo>/`. Cascade: ≤20/workspace LRU, delete conversation⇒delete worktree, `post_setup_worktree` hook. Devin Local: unlimited, delete session keeps worktree, **Merge** button (E1) | At session start only, immovable; new or existing | Relative-path builds break; no `.env` unless hook copies it (E1) | Hook copying `.env`+`npm install` (documented example) = secret sprawl; orphaned worktrees under keep-forever |
| **Model routing / premium gates** | Frontier cost vs. cheap-model gaps | ⚠ Cascade **Turbo/Auto were terminal auto-execution levels**, not models (E3). Current: **Fusion** = frontier lead (plans/reviews) + efficient sidekick (executes), dual-rate billing, paid only, Desktop ≥3.10 (E1); Historical Adaptive router (E3) | Model-picker Fusion family; Fast Mode ≈2× price (E1) | Fusion excluded free/trial/legacy-credit; SWE-2 Flash Medium free, High/Max paid (E1) | Router opacity; lead→sidekick handoff format undocumented (E1 thin) |
| **Credits→quota UX** | Agentic loops felt like slot machines | E3 era1: Prompt+Flow credits (per-action metering). E3 2025-04-21: Flow removed, prompt-only. E1 Mar 2026: daily/weekly token quota, free models exempt, extra usage at API list never quota-capped | Usage meter/plan page (E1); Wave-3 per-tool credit display (E3) | Cascade 40 calls/prompt (E1; older 20/25 ⚠); each Continue=new prompt credit; `autoContinue≤0` indefinite silent spend (E1) | Silent auto-continue; promo "free model" cliff-edges (Models page = stack of expiry dates) |

## Deep dives (Fast Context, todos/planning agent, previews, memories/rules)

### Fast Context — the one feature with a research trail

**Problem (E2).** Cognition's 2025-10-16 post: embedding RAG is fast but inaccurate on multi-hop queries and can mislead; classic agentic search (10–20 *serial* turns) is flexible but minutes-slow and "context-poisons" the main agent with tens of thousands of irrelevant tokens. Internal observation: >60% of first turn spent retrieving. Target: a 5-second "flow window" (asserted heuristic, P(breaking flow) ~+10%/s waiting; no citation given).

**Mechanism.** Three stacked optimizations (E2; E1 corroborates shape):

1. **Parallel calls, few serial turns:** ≤8 parallel tool calls (grep/glob/read) per turn, ≤4 turns total (3 explore + 1 answer). Ablation claim: 4→8 parallel cut turns 6→4 at equal quality.
2. **Fast tools:** co-designed restricted toolset, indexing/multithreading so single-call latency stops dominating; cross-platform consistency + safety justify restriction (E1 repeats this).
3. **Fast inference:** Cerebras serving — SWE-grep-mini >2,800 tok/s, SWE-grep >650 tok/s vs Haiku 4.5 at 140 tok/s, hence "20×"/"4.5×". ⚠ Unit trap: tok/s of the *small model*, not end-to-end speedup. E1 docs compress this to "up to 20x faster than traditional agentic search" — marketing compression of E2's ratio; don't cite E1 phrasing as a wall-clock measurement.

**Training (E2 only — deepest mechanism disclosure here).** Multi-turn RL on SWE-grep, distillation to SWE-grep-mini, further RL. Reward = weighted F1 over file + line retrieval vs. ground truth, **β=0.5 precision-prioritized** because pollution hurt more than omission ("only a few searches away to recover"). Algorithm: policy gradient with **per-sequence** importance sampling (per-token ratios argued insufficient: action, state-distribution, reward mismatches), leave-one-out baseline, Dr.-GRPO-style token cap. Stability fixes: mask overlong/extreme-IS trajectories, no format reward, zero-reward on malformed calls, scale advantages by mean calls/turn (small models otherwise spam duplicate parallel calls). **Pointers, not summaries:** output is files+line ranges because a fast model's prose can mislead the smart model and can't be graded — pointers give deterministic RL reward. Transferable insight: *make subagent output verifiable and non-interpretative.*

**Evidence quality.** Internal Cognition CodeSearch Eval (real repos/queries, labeled bug-report ground truth); headline: mini ≥ Sonnet 4.5/GPT-4.1 retrieval at ~20× speed (exact F1s only in E4 coverage). Downstream subset of SWE-Bench Verified (Sonnet 4.5 main): same tasks, "significantly lower" time, chart-only, internal runners. Vendor itself disclaims the Claude Code comparison as "not… extremely rigorous" (Modal containers). No public weights/dataset/independent replication found. **Tier: E2; mechanism credible as disclosure, magnitudes unverified.**

**Limits/failures.** 8×4 is a hard ceiling — multi-hop monorepo tracing can exhaust turns, and precision-weighting transfers recovery cost to the main agent (speed partly *moved*, not eliminated). Recursion (main agent re-delegating in a loop) hides cost. Auto-activation (E1) removes control: no documented toggle, inspector, or per-query override in current docs (Cascade-era `Cmd+Enter` force is E2-historical).

### Todos / planning agent — invisible planner, visible checklist

**Documented (E1, one paragraph — Thin ⚠):** a "specialized planning agent continuously refines the long-term plan while your selected model focuses on taking short-term actions"; Cascade creates an in-conversation Todo for complex tasks; edit by asking; auto-revised when new information arrives, Memory as the example. **Undocumented:** planner model, its context/freshness, update cadence, planner-vs-executor conflicts, Todo versioning, planner cost. E4 guides invent rituals/examples on top — plausible, unverifiable, don't build on them.

**Successor contrast (E1):** Devin Local Plan mode inverts the philosophy — read-only, clarifying questions, interactive multi-option choice, external Markdown in `~/.devin/plans/`, `@`-mentionable into fresh sessions, **Implement** button, discard→tweak→re-Implement recovery loop; `megaplan` forces ≥1 question and restores prior mode. Cascade = ambient/continuous/in-thread/uninspectable; Plan = gated/artifact/inspectable/disposable. Fetched Devin Local docs never state whether an in-thread Todo survives there (⚠), and Cascade also had a built-in `/plan` workflow — three planning surfaces, one name.

**Failures:** (1) silent drift — a stale Memory auto-revises the plan with no approval gate documented; (2) edit friction — corrections only via prompt; (3) thread-bound state dies with the thread unless `@`-mention retrieval (summaries/checkpoints, E1) surfaces it; (4) checklist-as-truth despite planner opacity.

### Previews — the preview as an input device

Two coexisting paths (E1) that must not be conflated. **Browser tab (current on-machine Devin Local):** full in-session browser — nav/history/device-size/port, Find/zoom/print, **own persistent cookies/history across restarts** separate from system browser, Clear-browsing-data hatch; ≥3.15 (≥3.16 Enterprise). **Selecting** picker on any page: single-element (click/right-click Add to chat) + caption, or drag-area ⇒ elements-inside + screenshot. On localhost: **React component names**; externally: picker **isolated from page scripts**, screenshots native — explicitly so CSP/script-capture blocks don't defeat it. Plus **Design Mode** style/text editing. **Preview proxy (SSH/WSL/ACP):** agent proxies your dev server, pane beside agent, "Send element" ⇒ `@`-mention in composer, console errors capturable. Listeners Chromium-optimized (Chrome/Arc) — a real limit.

**Agent control (E1):** Devin Local (+Cloud with Local Access) can list/open/navigate, read accessibility tree, screenshot, click/scroll/type/keys/JS/dialogs, close *agent-opened* tabs only (user tabs close-protected). Legibility: agent cursor mirrors actions, favicon→cursor on touched tabs incl. background, user pointer unchanged, **clicks pass through**. Gated by `BrowserTab(*)`.

**Enterprise containment (E1, thorough):** default Preview+localhost only; ≤500 host/wildcard patterns (three wildcard semantics); checked on *every* load/redirect/popup/agent page; credentialed URLs blocked even when allowed; off-list chat links fall back to system browser; system browser itself unrestricted.

**Failures:** listener gaps off-Chromium/CSP-hostile pages (mitigated only on Browser-tab path); unlimited pending picks with no documented size/dedup budget; long-lived cookie profile = long-lived credential surface; agent JS on arbitrary pages governed by one rule pattern; capability varies by *where agent runs* (Design Mode/React names absent on proxy path) ⇒ experienced as flakiness.

### Memories & rules — ambient memory vs. authored rules, and the token tax

Split is explicit (E1): **Memories** = system-extracted cross-conversation facts; **rules** = human-authored conventions. One UI converges them (Cascade Customizations icon; Devin Local Customize tabs; plus Skills/MCPs/Hooks/Subagents there, with "what loaded vs. what repo/org/account offers").

**Memories (E1, thin ⚠):** auto-generated when Cascade meets context it "believes useful", or prompted ("create a memory of…"); workspace-scoped only; retrieved when believed relevant; **credit-free** (E1; quota-era treatment unstated); click→Edit. Undocumented: storage/format, extraction, relevance scoring, dedup, expiry, deletion granularity, export, migration (FAQ: no Devin Local equivalent — migrate to rules/skills). A bad memory also feeds the planning agent ⇒ bad plan, no audit trail.

**Rules (E1, well specified):** Cascade — `global_rules.md` + `.windsurf/rules/*.md` incl. subdirs/parents to git root, multi-root deduped, glob/description-tied, **≤12,000 chars/file**; system rules merge *without overriding* user rules, "System"-labelled, undeletable. Devin Local — `AGENTS.md`/`AGENTS.local.md`/`AGENT.md` at root *and each directory down to workdir* (hierarchy gives scoped guidance free); `.devin/rules/*.md` one-per-file with `trigger:` frontmatter; `.devin/global_rules.md` beats legacy global if both exist, but `.devin/rules/` *and* `.windsurf/rules/` both load (asymmetric dedup ⚠); home mirrors apply everywhere. Official advice both eras: short bullets, no generic rules — priced in Devin Local docs: rules "cost tokens on **every message**".

**Relief valve + semantics trap.** The three-layer stack (synthesis, labeled): always-on rules (taxed every turn) / auto-matched **skills** with progressive disclosure (name+description until invoked; taxed on match) / manual **workflows** (taxed on `/name`). Plus a precedence flip users will miss: Cascade *system rules* don't override user rules (guidance layer), while Devin Local *org permission rules* override everything incl. Bypass (permission layer) — same word, opposite semantics. Failures: invisible per-message rule tax; near-duplicate legacy+current files double-inject; `model_decision` rules + skill auto-match inherit matcher fallibility; workflow name-shadowing by system entries.

## Activation occasions

| Occasion | Component | Effect / watch-point |
|---|---|---|
| Prompt needs code search | Fast Context | ≤8×4 parallel retrieval, file:line pointers out; no toggle documented |
| Complex task (Cascade) | Planning agent+Todo | In-thread checklist auto-created/revised; edits via prompt only |
| `/plan` or `megaplan` (Devin Local) | Plan mode | Read-only questions/options; plan `.md` in `~/.devin/plans/`; **Implement** exits |
| Shell/MCP/web wanted | Permission engine | Deny blocks; ask prompts (approve once/session/permanent, edit-first); allow runs; Smart judge may pass |
| Sandbox on | Autonomous | Capability prompts (“allow network?”) instead of per-command |
| Cascade budget hit (40/prompt) | Auto-continue | Continue = new prompt credit, or silent indefinite spend if `≤0` |
| Lint errors post-edit | Linter integration | Auto-fix toggle on edit card; self-inflicted-lint fixes may be credit-free/discounted (E1) |
| Hover prompt (Cascade) | Checkpoint revert | Reverts to step state; ⚠ irreversible |
| Memory stored/recalled | Memories→planner | Workspace steering; may auto-revise Todo unannounced |
| Session start / scope match | Rules injection | Always-on text + token tax every message |
| Description match or `/name` | Skill/workflow | Skill body loads on match; workflow manual-only, sequential |
| Preview asked | Browser/proxy | Direct URL (local) or proxied (remote/ACP); listeners attached |
| Element picked | Picker→composer | `@`-mention (+caption/screenshot/React name/console) as pending context |
| Agent browses | Browser control | Cursor+favicon presence; user clicks pass through; user tabs unclosable by agent |
| Session created | Worktree bind | Immovable; hook may copy `.env`/install; **Merge** returns changes |
| Sessions running | Command Center | Greyed/read-only tabs; one opt-in OS notification/session |
| Delegated to cloud | Cloud Devin | VM continues laptop-closed; disconnect banner+Reconnect |
| MCP OAuth expires | Registry UI | Persistent "Needs authentication"; re-auth in place |
| Restricted Mode | Agents+hooks | Everything unavailable until trusted |
| Quota exhausted | Usage meter | Free waits for reset; paid buys extra at API list (never capped) |

## Verified vs marketing

**Strong (E1):** Cascade end-state; Devin Local modes/Smart/sandbox-Autonomous; Plan file+`Implement`+keyword escalation; Fast Context 8×4 caps/tool restriction; memories scope+credit-free claim; rules paths/triggers/limits; workflows manual-only/12k/precedence; skills progressive disclosure; MCP scopes/OAuth-state/union; ACP no-download/Enterprise-off/Restricted-off; Command Center locked tabs/single notification; Browser-vs-proxy split, picker/agent-presence/allowlist points; dedicated terminal; worktree immovability+divergent cleanup; Fusion paid-only/dual-rate; Mar-2026 quota-over-credits, extra-at-list, $0.04/credit add-on conversion.

**Vendor research (E2):** SWE-grep RL recipe, β=0.5 rationale, per-sequence IS, distillation, Cerebras rates, >60% observation, SWE-Bench-subset parity-in-less-time. Detailed but internal dataset/runners, chart-only headlines, vendor-disclaimed competitor comparison, no weights/data. Mechanism credible; magnitudes unverified.

**Historical (E3):** Turbo/Auto execution levels, Flow credits (1/MCP call), Wave-3 credit visibility, 2025-04-21 prompt-only simplification, Adaptive router. Superseded/renamed — citing as current is the top E4 error.

**Contradictions (flag, don't resolve):** tool cap 20 (old docs)/25 (plugin)/40 (current E1); Cascade Ask/Plan/Code (E4) vs Code/Chat (E1); "Turbo" = execution level (E3) vs model tier (E4) vs Fast Mode variants (E1); Devin Local Enterprise default on-vs-gated-off (both E1); Models pricing tables dynamic/empty in fetch — specific $/M figures perishable promo stacks; "20× faster" (E1) extrapolates a tok/s ratio (E2), not measured wall-clock; exact CodeSearch F1s E4-only.

**Unverified (E4):** "<1s on 100K lines", per-style credit-burn %, Cascade "still selectable", acquisition dates/prices, ~30%-efficient Rust rewrite, guide pricing ($15 grandfathered E1 vs $20 new-signup E4 — possibly both true), single-source Cascade file-tool gating flaw (p3).

## Transferable lessons for desktop-tauri

Borrow behaviour, not architecture: no ACP mesh/marketplace, cookies in Rust, free-tier default (`AGENTS.md`). 

1. **Retrieval subagent, verifiable output.** Copy the shape: restricted grep/read/glob, hard parallel×turn budget, return `file:line` pointers never summaries, precision>recall, log pointers for inspection (Cognition gives users no window — do better).
2. **Price always-on context.** Visible per-message token cost for injected rules; trigger ladder (`always_on/glob/model_decision/manual`); default new guidance to skills, rules merely point. One rule home, decisive migration — not dual-loading.
3. **Plan as artifact; planner as proposal.** Prefer external mentionable disposable plan files over ambient background planners. Any planner-driven Todo revision should render as an approvable diff, and memory-triggered revisions must announce themselves.
4. **Memories need governance or shouldn't ship.** Storage visibility, per-item delete, expiry, "why recalled" — workspace-scoped (as Cascade) and editable in a Customize-style inspector. No silent plan rewriting from auto-memory.
5. **Preview as input device, Rust-side.** Element/area picks + screenshot + console errors → pending composer context; cookies in Rust never webview JS; localhost-first allowlist; isolated capture surviving CSP; legible agent presence with click pass-through. One preview path per location, not two capability tiers.
6. **Checkpoints must be reversible.** Journal proposals so revert is itself revertible; state snapshot scope (untracked/secrets). Copy named checkpoints + hover-revert affordance; reject Cascade's irreversibility.
7. **Never silent spend.** Lineage Flow(opaque)→prompt(predictable)→token-quota(accurate, anxious) shows predictability wins trust: show running per-turn estimate *before* auto-continue; opt-in per session with visible counter; dated expiry on "free model" promos in the picker.
8. **Disambiguate autonomy axes.** Five near-synonyms (Turbo/Auto-execution, Smart/judge, Bypass/permissions, Autonomous/sandbox, Fast Mode/model-speed) across eras caused lasting confusion. Here: *what may be touched* / *when to ask* / *which model* — named once each.
9. **Worktree hooks = secret surface.** Documented hook copies `.env` to every worktree + auto-installs. Allowlist copied files, warn on secret multiplication, pick one cleanup regime (Cascade LRU-cap beats Devin Local keep-forever orphans).
10. **Command Center legibility at single-user scale.** Locked running tabs, one opt-in notification/session, rename/duplicate/group, sign-in prompts over errors. Skip ACP registry: its cost lands in auth/env/version support the feature doesn't need.

## Open questions / unverified claims

- **Fast Context:** variant selection per query? Independent replication of CodeSearch/SWE-Bench claims? End-to-end latency (not tok/s) on monorepos/Windows/cold index? Toggle/inspector? Quota treatment?
- **Planning/Todo:** planner model/context/cadence/cost? Does Devin Local have in-thread Todo? Todo vs `/plan` workflow vs Plan-mode migration story?
- **Checkpoints:** format/location/retention, untracked+secret scope? Any Devin Local snapshot successor beyond worktree Merge?
- **Memories:** storage, extraction/relevance, dedup/expiry/deletion/export, quota treatment — all undocumented in fetched E1.
- **Rules/skills:** UI token-cost visibility? `.devin` vs `.windsurf` same-name dedup (only global-file precedence documented)? `model_decision` match quality?
- **Previews:** Windows parity? Context size budgets for picks? Design Mode write-back to source?
- **Routing/pricing:** Fusion lead→sidekick handoff format/failure mode? Adaptive router's current status? New-signup price ($15 vs $20)? Linter discounts under quota? Rule/memory tokens quota-counted like prompt tokens (example implies yes)?
- **Vendor contradictions to resolve:** Enterprise default on/off; 20/25/40 cap lineage; current referent of "Turbo", if any.
- **Security (p3, single-source):** reported Cascade file-tool gating gap — no official corroboration/denial found; treat as design warning (gate file tools, not only terminal), not verified finding.
