// Public barrel for the Code bridge (B-F1/F2-T5): the only surface
// consumers import. No logic lives here; every `invoke` call in the
// Code frontend goes through `ports/*` (no direct invoke outside
// bridge; platform seams in `src/runtime` are the recorded exception).

export * from './approval.ts';
export * from './faults.ts';
export * from './ports/projects.ts';
export * from './ports/proposals.ts';
export * from './ports/versioning.ts';
export * from './ports/runs.ts';
export * from './ports/terminal.ts';
export * from './ports/preview.ts';
export * from './ports/queue.ts';
export * from './ports/spill.ts';
export * from './shapes/session.ts';
export * from './shapes/catalog.ts';
export * from './shapes/media.ts';
export * from './shapes/project.ts';
export * from './shapes/proposal.ts';
export * from './shapes/versioning.ts';
export * from './shapes/run.ts';
export * from './shapes/preview.ts';
