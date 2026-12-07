// Transport fixtures (STR-1..STR-6, G-71/G-72): NDJSON framing
// (split mid-line/mid-codepoint, garbage line, legacy JSON), 4 MiB cap,
// coalesce/drop caps, complete-wins, overflow predicate, effort rules,
// attachment ordering (G-69). Scripted transports only.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingModel } from '../../../bridge/shapes/catalog.ts';
import {
  AccountTurnError, buildAccountTurnBody, consumeAccountStream, isContextOverflowError,
  NdjsonStreamParser, resolveEffort, runAccountTurnOnce, type AccountChunkSource,
} from './accountTurn.ts';

const enc = new TextEncoder();
function chunksFrom(text: string, size: number): Uint8Array[] {
  const bytes = enc.encode(text);
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.slice(i, i + size));
  return out;
}
async function* source(chunks: Uint8Array[]): AccountChunkSource {
  for (const c of chunks) yield c;
}
// Local throw/reject helpers (ambient Assert has no throws/rejects).
function expectThrows(fn: () => unknown, check: (e: unknown) => boolean): void {
  try { fn(); } catch (e) { assert.ok(check(e)); return; }
  assert.ok(false, 'expected function to throw');
}
async function expectRejects(promise: Promise<unknown>, check: (e: unknown) => boolean): Promise<void> {
  try { await promise; } catch (e) { assert.ok(check(e)); return; }
  assert.ok(false, 'expected promise to reject');
}
const ids = { logicalId: 'L1', attemptId: 'A1' };
const model: CodingModel = { id: 'm1', tools: true };

describe('NdjsonStreamParser framing (G-71)', () => {
  it('split mid-line and mid-codepoint held, never parsed early', () => {
    const p = new NdjsonStreamParser(ids);
    const full = '{"type":"delta","text":"héllo 🌍"}\n{"type":"complete","text":"done"}\n';
    const bytes = enc.encode(full);
    const out: unknown[] = [];
    // 7-byte slices cut lines and multi-byte codepoints
    for (let i = 0; i < bytes.length; i += 7) out.push(...p.push(bytes.slice(i, i + 7)));
    out.push(...p.finish());
    assert.equal(out.length, 2);
    assert.equal((out[0] as { text: string }).text, 'héllo 🌍');
    assert.equal(p.diagnostics.malformedLines, 0);
  });

  it('garbage line between valid lines: ignored and counted, not fatal', () => {
    const p = new NdjsonStreamParser(ids);
    const frames = p.push(enc.encode('{"type":"delta","text":"a"}\nnot json at all\n{"type":"complete","text":"b"}\n'));
    assert.equal(frames.length, 2);
    assert.equal(p.diagnostics.malformedLines, 1);
  });

  it('legacy plain-JSON body (pretty-printed) parsed whole at finish', () => {
    const p = new NdjsonStreamParser(ids);
    const body = '{\n  "type": "complete",\n  "text": "legacy reply"\n}';
    const frames = [...p.push(enc.encode(body)), ...p.finish()];
    assert.equal(frames.length, 1);
    assert.equal((frames[0] as { text: string }).text, 'legacy reply');
    assert.equal(p.diagnostics.malformedLines, 0);
  });

  it('4 MiB decoded cap: exceeding throws stream-interrupted, never silent cut', () => {
    const p = new NdjsonStreamParser(ids, 1024);
    expectThrows(
      () => p.push(enc.encode('x'.repeat(2048))),
      (e) => e instanceof AccountTurnError && e.code === 'stream-interrupted',
    );
  });
});

describe('consumeAccountStream (STR-2/STR-4)', () => {
  it('complete frame authoritative over deltas; post-terminal frames ignored', async () => {
    const text = [
      '{"type":"delta","text":"draft "}',
      '{"type":"delta","text":"words"}',
      '{"type":"complete","text":"final answer","servedModel":"srv-1"}',
      '{"type":"delta","text":"LATE"}',
      '{"type":"complete","text":"second complete"}',
    ].join('\n') + '\n';
    const reply = await consumeAccountStream(source(chunksFrom(text, 13)), { ids });
    assert.equal(reply.text, 'final answer');
    assert.equal(reply.complete, true);
    assert.equal(reply.servedModel, 'srv-1');
  });

  it('deltas without complete: concatenated text, complete=false', async () => {
    const text = '{"type":"delta","text":"ab"}\n{"type":"delta","text":"cd"}\n';
    const reply = await consumeAccountStream(source(chunksFrom(text, 5)), { ids });
    assert.equal(reply.text, 'abcd');
    assert.equal(reply.complete, false);
  });

  it('tool calls parsed from complete frame; object arguments serialised', async () => {
    const text = JSON.stringify({ type: 'complete', text: '', calls: [{ id: 'c1', name: 'read_file', arguments: { path: 'a.txt' } }] }) + '\n';
    const reply = await consumeAccountStream(source(chunksFrom(text, 4096)), { ids });
    assert.deepEqual(reply.calls, [{ id: 'c1', name: 'read_file', arguments: '{"path":"a.txt"}' }]);
  });

  it('terminal error surfaces once with seenChunk; frames after ignored', async () => {
    const text = '{"type":"delta","text":"partial"}\n{"type":"error","message":"provider blew up"}\n{"type":"complete","text":"never"}\n';
    await expectRejects(
      consumeAccountStream(source(chunksFrom(text, 64)), { ids }),
      (e) => e instanceof AccountTurnError && e.seenChunk === true && e.message === 'provider blew up',
    );
  });

  it('delta coalescing: emitted chunks ≤4 KiB bytes, content preserved', async () => {
    const big = 'x'.repeat(9000);
    const text = JSON.stringify({ type: 'delta', text: big }) + '\n';
    const emitted: string[] = [];
    const reply = await consumeAccountStream(source(chunksFrom(text, 1024)), {
      ids, onDelta: (c) => emitted.push(c),
    });
    assert.equal(reply.text.length, 9000);
    assert.ok(emitted.length >= 2);
    for (const c of emitted) assert.ok(enc.encode(c).length <= 4096);
    assert.equal(emitted.join(''), big);
  });

  it('oversize delta (>256 KiB) dropped+counted, never truncated mid-item', async () => {
    const big = 'y'.repeat(300_000);
    const text = JSON.stringify({ type: 'delta', text: big }) + '\n' + '{"type":"delta","text":"kept"}\n';
    const reply = await consumeAccountStream(source(chunksFrom(text, 8192)), { ids });
    assert.equal(reply.text, 'kept');
    assert.equal(reply.diagnostics.droppedDeltas, 1);
    assert.ok(reply.diagnostics.droppedDeltaBytes > 256 * 1024);
  });

  it('abort mid-stream: throws aborted, iterator released', async () => {
    const controller = new AbortController();
    let cleaned = false;
    async function* gen(): AccountChunkSource {
      try {
        yield enc.encode('{"type":"delta","text":"a"}\n');
        controller.abort();
        yield enc.encode('{"type":"delta","text":"b"}\n');
      } finally { cleaned = true; }
    }
    await expectRejects(
      consumeAccountStream(gen(), { ids, signal: controller.signal }),
      (e) => e instanceof AccountTurnError && e.code === 'aborted',
    );
    assert.equal(cleaned, true);
  });
});

describe('runAccountTurnOnce (STR-1/STR-3 transport half)', () => {
  it('ids reserved per attempt, transport called exactly once, ids distinct across calls', async () => {
    const seen: { logicalId: string; attemptId: string }[] = [];
    let n = 0;
    const transport = async (input: { logicalId: string; attemptId: string }) => {
      seen.push({ logicalId: input.logicalId, attemptId: input.attemptId });
      return source(chunksFrom('{"type":"complete","text":"ok"}\n', 4096));
    };
    const spec = { model, turns: [{ role: 'user' as const, content: 'hi' }] };
    const r1 = await runAccountTurnOnce(spec, { transport, newId: () => `id-${++n}` });
    const r2 = await runAccountTurnOnce(spec, { transport, newId: () => `id-${++n}` });
    assert.equal(seen.length, 2);
    assert.notEqual(seen[0].logicalId, seen[1].logicalId);
    assert.notEqual(r1.logicalId, r2.logicalId);
    assert.equal(r1.text, 'ok');
  });

  it('error after delta: surfaced without re-issue (transport count stays 1)', async () => {
    let calls = 0;
    const transport = async () => {
      calls += 1;
      return source(chunksFrom('{"type":"delta","text":"part"}\n{"type":"error","message":"stream died"}\n', 32));
    };
    await expectRejects(
      runAccountTurnOnce({ model, turns: [{ role: 'user', content: 'x' }] }, { transport }),
      (e) => e instanceof AccountTurnError && e.seenChunk === true && e.willRetry === false,
    );
    assert.equal(calls, 1);
  });

  it('overflow predicate: closed list only (400 + overflow payload)', () => {
    assert.equal(isContextOverflowError(new AccountTurnError('x', { code: 'overflow', logicalId: 'l', attemptId: 'a', overflow: true, status: 400 })), true);
    assert.equal(isContextOverflowError(new AccountTurnError('x', { code: 'http-status', logicalId: 'l', attemptId: 'a', status: 400 })), false);
    assert.equal(isContextOverflowError({ status: 400, wireMessage: 'CONTEXT_EXCEEDED: prompt too long' }), true);
    assert.equal(isContextOverflowError({ status: 500, wireMessage: 'CONTEXT_EXCEEDED' }), false);
    assert.equal(isContextOverflowError(new Error('CONTEXT_EXCEEDED')), false);
  });
});

describe('effort + body building (M7-8/G-69)', () => {
  it('effort: suppressed for synthesis; sent only when catalog exposes levels', () => {
    assert.equal(resolveEffort({ reasoningLevels: ['low', 'high'] }, 'high', 'code-synthesis', ids), undefined);
    assert.equal(resolveEffort({ reasoningLevels: ['low', 'high'] }, 'high', undefined, ids), 'high');
    assert.equal(resolveEffort({}, 'high', undefined, ids), undefined);
    expectThrows(
      () => resolveEffort({ reasoningLevels: ['low'] }, 'max', undefined, ids),
      (e) => e instanceof Error && e.message.includes('Available levels: low'),
    );
  });

  it('images precede text with sequential labels; assistant image refused at build', () => {
    const body = buildAccountTurnBody({
      model,
      turns: [{
        role: 'user', content: 'what is this?',
        attachments: [
          { uploadId: 'up-1', mime: 'image/png' },
          { uploadId: 'up-2', mime: 'image/jpeg' },
        ],
      }],
    }, ids);
    const content = (body.messages as Record<string, unknown>[])[0].content as Record<string, unknown>[];
    assert.equal(content[0].type, 'image');
    assert.equal(content[0].label, 'Image 1:');
    assert.equal(content[1].label, 'Image 2:');
    assert.equal(content[2].type, 'text');
    assert.ok((content[2].text as string).includes('Image 1:'));
    expectThrows(
      () => buildAccountTurnBody({
        model,
        turns: [{ role: 'assistant', content: '', attachments: [{ uploadId: 'up-1', mime: 'image/png' }] }],
      }, ids),
      (e) => e instanceof Error && e.message.includes('assistant turn'),
    );
  });

  it('purpose tag carried; synthesis spec suppresses effort in body', () => {
    const body = buildAccountTurnBody({
      model: { id: 'm', tools: true, reasoningLevels: ['high'] },
      turns: [{ role: 'user', content: 'summarise' }],
      purpose: 'code-synthesis', effort: 'high',
    }, ids);
    assert.equal(body.purpose, 'code-synthesis');
    assert.equal(body.effort, undefined);
  });
});
