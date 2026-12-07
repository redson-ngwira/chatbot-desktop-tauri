// Fixture sanitisation gate (V-24…V-27; research-gaps §d, errors
// E18/E21 dependency; PLAN F11-T5). Pure rules only: provenance
// manifest shape, record-time OWASP exclusions, synthetic-secret
// placeholders, ruleset stamping, and the human sign-off state.
// No LLM redactor: deterministic field rules are the mechanism,
// human review is the gate. Expectations are hand-authored and are
// never rewritten by recorder or sanitizer (E18 oracle rule).
// This module ships NO recorded fixture: until V-24…V-27 pass per
// fixture plus human sign-off, E21 cannot commit a recorded one.

export const RULESET_VERSION = 'v1';
export const RULESET_DATE = '2026-12-07';
export const RULESET_OWNER = 'verification (Folder 11)';

export type Provenance = 'synthetic' | 'hand-authored' | 'recorded-sanitized';

export interface FixtureManifest {
  name: string;
  provenance: Provenance;
  /** Per-field provenance where mixed (V-24); wins over `provenance`. */
  fields?: Record<string, Provenance>;
  rulesetVersion: string;
  rulesetDate: string;
  owner: string;
  signedOffBy?: string;
  signedOffAt?: string;
}

export type ExclusionCategory =
  | 'password' | 'access-token' | 'session-id' | 'encryption-key'
  | 'connection-string' | 'sensitive-pii' | 'payment-data';

export interface ExclusionFinding { category: ExclusionCategory; field: string }

const CATEGORY_PATTERNS: readonly (readonly [ExclusionCategory, RegExp])[] = [
  ['encryption-key', /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/],
  ['connection-string', /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^/\s:@]+:[^@\s]+@/i],
  ['access-token', /\bsk-(?!REDACTED-\d{4})[A-Za-z0-9_-]{16,}/],
  ['access-token', /\bAKIA[0-9A-Z]{16}\b/],
  ['access-token', /\bgh[pousr]_[A-Za-z0-9]{20,}\b/],
  ['access-token', /\bgithub_pat_[A-Za-z0-9_]{20,}\b/],
  ['access-token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  ['access-token', /\bBearer\s+[A-Za-z0-9._~+/=-]{13,}/],
  ['access-token', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/],
  ['password', /\bpassword\s*[:=]\s*\S+/i],
  ['session-id', /\bsession[_-]?id\s*[:=]\s*\S+/i],
  ['session-id', /\bconnect\.sid\s*[:=]\s*\S+/i],
  ['payment-data', /\b\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4}\b/],
  ['sensitive-pii', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/],
  ['sensitive-pii', /\b\d{3}-\d{2}-\d{4}\b/],
];

/** Recognisable synthetic placeholder (`sk-REDACTED-0001`-shaped). */
export const SYNTHETIC_PLACEHOLDER_RE = /sk-REDACTED-\d{4}/g;

function withoutPlaceholders(text: string): string {
  return text.replace(SYNTHETIC_PLACEHOLDER_RE, '«synthetic-placeholder»');
}

/**
 * Record-time exclusion scan (V-24, OWASP list): passwords, access
 * tokens, session ids, encryption keys, connection strings, sensitive
 * PII and payment/bank data never enter a raw recording. Findings
 * carry category+field only — the matched secret is never echoed.
 * Synthetic placeholders are stripped first, so they never trip it.
 */
export function scanExcludedData(text: string, field = 'body'): ExclusionFinding[] {
  const cleaned = withoutPlaceholders(text);
  const findings: ExclusionFinding[] = [];
  const seen = new Set<ExclusionCategory>();
  for (const [category, pattern] of CATEGORY_PATTERNS) {
    if (!seen.has(category) && pattern.test(cleaned)) {
      seen.add(category);
      findings.push({ category, field });
    }
  }
  return findings;
}

/** Any real-shaped secret outside the synthetic placeholder pattern. */
export function hasRealShapedSecret(text: string): boolean {
  return scanExcludedData(text).length > 0;
}

/**
 * Scanner rule mirror (V-26): rule ids match `.gitleaks.toml` at the
 * repo root. The planted-secret proof drives this matcher with a
 * scratch string — a synthetic-real-shaped secret must trip a
 * non-placeholder rule even after the placeholder allowlist.
 */
export interface ScannerMatch { ruleId: string; syntheticPlaceholder: boolean }

const SCANNER_RULES: readonly (readonly [string, RegExp])[] = [
  ['verification-planted-canary', /\bsk-[A-Za-z0-9]{32,}\b/],
  ['aws-access-key-id', /\bAKIA[0-9A-Z]{16}\b/],
  ['github-token', /\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/],
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/],
  ['generic-password-assignment', /\b(?:password|passwd|secret|api[_-]?key)\s*[:=]\s*\S+/i],
];

export function matchScannerRules(text: string): ScannerMatch[] {
  const matches: ScannerMatch[] = [];
  if (SYNTHETIC_PLACEHOLDER_RE.test(text)) {
    matches.push({ ruleId: 'synthetic-placeholder-allowlisted', syntheticPlaceholder: true });
  }
  SYNTHETIC_PLACEHOLDER_RE.lastIndex = 0;
  const cleaned = withoutPlaceholders(text);
  for (const [ruleId, pattern] of SCANNER_RULES) {
    if (pattern.test(cleaned)) matches.push({ ruleId, syntheticPlaceholder: false });
  }
  return matches;
}

/** V-26 planted-secret proof predicate (in-memory scratch string). */
export function plantedSecretTrips(scratchFixtureText: string): boolean {
  return matchScannerRules(scratchFixtureText).some((m) => !m.syntheticPlaceholder);
}

/** Every stored string is CR/LF/delimiter-sanitized (V-24). */
export function sanitizeStoredString(text: string): string {
  return text
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

/**
 * Absolute home paths, hostnames and env values become placeholders
 * at capture (V-24). Session ids are hashed-or-truncated when
 * correlation is genuinely needed — never copied raw.
 */
export function applyCapturePlaceholders(
  text: string,
  opts: { home?: string; hostname?: string; envNames?: readonly string[] } = {},
): string {
  let out = text;
  if (opts.home !== undefined && opts.home !== '') out = out.split(opts.home).join('{{home}}');
  if (opts.hostname !== undefined && opts.hostname !== '') out = out.split(opts.hostname).join('{{host}}');
  for (const name of opts.envNames ?? []) {
    out = out.replace(new RegExp(`\\b${name}\\s*=\\s*\\S+`, 'g'), `${name}={{env:${name}}}`);
  }
  out = out.replace(/\bsession[_-]?id\s*[:=]\s*(\S+)/gi, (_m, value: string) =>
    `session_id={{session-sha256:${value.length}}}`);
  return out;
}

const PROVENANCES = new Set<string>(['synthetic', 'hand-authored', 'recorded-sanitized']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRecorded(manifest: FixtureManifest): boolean {
  if (manifest.provenance === 'recorded-sanitized') return true;
  return Object.values(manifest.fields ?? {}).some((p) => p === 'recorded-sanitized');
}

/** Manifest/stamp validation (V-24/V-25): version+date+owner always. */
export function validateManifest(manifest: FixtureManifest): string[] {
  const issues: string[] = [];
  if (manifest.name === '') issues.push('manifest: fixture name is missing');
  if (!PROVENANCES.has(manifest.provenance)) issues.push('manifest: provenance is invalid');
  for (const [field, provenance] of Object.entries(manifest.fields ?? {})) {
    if (!PROVENANCES.has(provenance)) issues.push(`manifest: field "${field}" provenance is invalid`);
  }
  if (manifest.rulesetVersion === '') issues.push('manifest: ruleset version stamp is missing');
  if (!DATE_RE.test(manifest.rulesetDate) || Number.isNaN(Date.parse(manifest.rulesetDate))) {
    issues.push('manifest: ruleset date stamp is missing or unparseable');
  }
  if (manifest.owner === '') issues.push('manifest: owner stamp is missing');
  return issues;
}

export type SignOffState = 'signed' | 'missing' | 'not-required';

/** V-27: human sign-off is the gate for recorded-sanitized fixtures. */
export function signOffState(manifest: FixtureManifest): SignOffState {
  if (!isRecorded(manifest)) return 'not-required';
  return manifest.signedOffBy !== undefined && manifest.signedOffBy !== '' &&
    manifest.signedOffAt !== undefined && DATE_RE.test(manifest.signedOffAt)
    ? 'signed' : 'missing';
}

export interface FixtureGateVerdict {
  name: string;
  committable: boolean;
  signOff: SignOffState;
  issues: string[];
}

/**
 * Per-fixture gate (V-24…V-27): manifest valid + no real-shaped
 * secret + (recorded-sanitized ⇒ human sign-off). A ruleset-version
 * mismatch against the current RULESET_VERSION is an issue: the
 * stamped version is what practices P3 change-control governs, and
 * a change re-reviews every recorded fixture it touches (V-25).
 */
export function gateFixture(manifest: FixtureManifest, fixtureText: string): FixtureGateVerdict {
  const issues = validateManifest(manifest);
  if (manifest.rulesetVersion !== '' && manifest.rulesetVersion !== RULESET_VERSION) {
    issues.push(`manifest: ruleset ${manifest.rulesetVersion} is not current ${RULESET_VERSION}; re-review required`);
  }
  for (const finding of scanExcludedData(fixtureText)) {
    issues.push(`excluded ${finding.category} data in fixture body`);
  }
  const signOff = signOffState(manifest);
  if (signOff === 'missing') issues.push('human sign-off missing for recorded-sanitized fixture');
  return { name: manifest.name, committable: issues.length === 0, signOff, issues };
}

export interface SyntheticFaultScenario {
  id: string;
  fault: 'reset' | 'stall' | 'http-429' | 'eof-mid-stream' | 'pre-status-refusal';
  expectation: string;
  provenance: Provenance;
  rulesetVersion: string;
  rulesetDate: string;
  owner: string;
}

/**
 * E18 synthetic fault-replay scenario definitions (Folder 11
 * harness-extension half of F11-T5/E21): hand-authored expectations
 * over the real proxy path, never auto-rewritten (E18 oracle rule).
 * The Rust driver extension that runs these is errors/host work —
 * this module defines the scenarios only, synthetic-only. Mirrored
 * by `fixtures/fault-replay-synthetic.json`.
 */
export const SYNTHETIC_FAULT_SCENARIOS: readonly SyntheticFaultScenario[] = [
  {
    id: 'fault-reset', fault: 'reset',
    expectation: 'connection reset before first byte is classified and retried per the E2 table',
    provenance: 'synthetic', rulesetVersion: RULESET_VERSION, rulesetDate: RULESET_DATE, owner: RULESET_OWNER,
  },
  {
    id: 'fault-stall', fault: 'stall',
    expectation: 'stall after first byte surfaces timeout without retrying past first chunk',
    provenance: 'synthetic', rulesetVersion: RULESET_VERSION, rulesetDate: RULESET_DATE, owner: RULESET_OWNER,
  },
  {
    id: 'fault-http-429', fault: 'http-429',
    expectation: '429 honours Retry-After within the adopted cap; no unbounded retry',
    provenance: 'synthetic', rulesetVersion: RULESET_VERSION, rulesetDate: RULESET_DATE, owner: RULESET_OWNER,
  },
  {
    id: 'fault-eof-mid-stream', fault: 'eof-mid-stream',
    expectation: 'EOF mid-stream ends as stream-interrupted with committed chunks preserved',
    provenance: 'synthetic', rulesetVersion: RULESET_VERSION, rulesetDate: RULESET_DATE, owner: RULESET_OWNER,
  },
  {
    id: 'fault-pre-status-refusal', fault: 'pre-status-refusal',
    expectation: 'pre-status refusal is retried per table; refusal after first byte is never retried',
    provenance: 'synthetic', rulesetVersion: RULESET_VERSION, rulesetDate: RULESET_DATE, owner: RULESET_OWNER,
  },
];
