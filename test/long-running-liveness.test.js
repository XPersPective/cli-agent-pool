import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { configSchema } from '../src/config.js';
import { Store } from '../src/store.js';
import { Pool } from '../src/pool.js';
import { createServer, invokeTool, poolTools } from '../src/server.js';
import { buildArguments, execute, summarizeEventStep } from '../src/adapters.js';
import { runProcess } from '../src/process.js';
import { durationLabel } from '../web/pool-state.js';

const python = process.platform === 'win32' ? 'python' : 'python3';
const sender = { clientLabel: 'n-workflow-platform', submitterDescription: 'Long-running workflow client' };

async function until(check, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await delay(15);
  }
  assert.fail('Condition did not settle in time');
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function makeHttpFixture(t, { adapter = 'agy', executable = process.execPath, poolDeps = {} } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-long-run-'));
  const config = configSchema.parse({
    routes: [{
      id: 'agy-acc1',
      adapter,
      executable,
      enabled: true,
      billing: 'subscription',
      trustedSettings: true,
      models: [{
        id: 'gemini-4-hydrogen-medium',
        alias: 'Gemini 4 Hydrogen Medium',
        group: 'high',
        kinds: ['text', 'read', 'write'],
        efforts: ['medium', 'high'],
        memberships: [{ group: 'high', effort: 'medium' }],
      }],
    }],
  });
  const store = new Store(path.join(root, 'pool.sqlite'));
  const pool = new Pool(config, store, {
    directory: root,
    checkAuth: async () => {},
    freeMemory: () => 16 * 1024 ** 3,
    ...poolDeps,
  });
  store.saveQuota('agy-acc1', {
    status: 'available',
    observedAt: new Date().toISOString(),
    windows: [{ name: '5h', remainingPercent: 80 }],
  });
  const token = randomBytes(32).toString('hex');
  const app = createServer(pool, token, 0);
  t.after(async () => {
    try { app.server.closeAllConnections(); } catch { /* ignore */ }
    await new Promise(resolve => app.server.close(() => resolve()));
    await pool.close();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  return { root, config, store, pool, token, app };
}

test('HTTP and MCP submit/follow-up run unlimited when timeoutSeconds is omitted or 0 and preserve large values without clamping', async t => {
  const seenTasks = [];
  const { root, pool, token, app } = makeHttpFixture(t, {
    poolDeps: {
      execute(_route, _model, task, _py, progress) {
        seenTasks.push(task);
        progress('session:6be24e72-26f9-41ce-9cc6-34d44a95d5cc');
        return { cancel() {}, done: Promise.resolve({ result: 'done' }) };
      },
    },
  });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 1. POST /api/tasks with timeoutSeconds omitted -> 0 (unlimited)
  const resDefault = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...sender,
      prompt: 'design architecture',
      workspace: root,
      kind: 'text',
      mode: 'response',
      routeId: 'agy-acc1',
      modelId: 'gemini-4-hydrogen-medium',
      persistSession: true,
      idempotencyKey: 'unlimited-default-001',
    }),
  });
  assert.equal(resDefault.status, 200);
  const tDefault = await resDefault.json();
  assert.equal(tDefault.timeoutSeconds, 0);
  await until(() => pool.get(tDefault.id).state === 'succeeded');
  assert.equal(seenTasks[0].timeoutSeconds, 0);

  // 2. POST /api/tasks with timeoutSeconds: 0 -> 0 (unlimited)
  const resZero = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...sender,
      prompt: 'chat turn',
      workspace: root,
      kind: 'text',
      mode: 'response',
      routeId: 'agy-acc1',
      modelId: 'gemini-4-hydrogen-medium',
      timeoutSeconds: 0,
      idempotencyKey: 'unlimited-zero-002',
    }),
  });
  assert.equal(resZero.status, 200);
  const tZero = await resZero.json();
  assert.equal(tZero.timeoutSeconds, 0);
  await until(() => pool.get(tZero.id).state === 'succeeded');
  assert.equal(seenTasks[1].timeoutSeconds, 0);

  // 3. POST /api/tasks with timeoutSeconds: 86400 (24h) -> preserved, never clamped to 300/600
  const res24h = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...sender,
      prompt: 'deep analysis',
      workspace: root,
      kind: 'text',
      mode: 'response',
      routeId: 'agy-acc1',
      modelId: 'gemini-4-hydrogen-medium',
      timeoutSeconds: 86400,
      idempotencyKey: 'explicit-24h-003',
    }),
  });
  assert.equal(res24h.status, 200);
  const t24h = await res24h.json();
  assert.equal(t24h.timeoutSeconds, 86400);
  await until(() => pool.get(t24h.id).state === 'succeeded');
  assert.equal(seenTasks[2].timeoutSeconds, 86400);
  assert.equal(pool.list(10).find(item => item.id === t24h.id).timeoutSeconds, 86400);

  // 4. POST /api/conversations/:id/follow-up with omitted, 0, and 86400 timeoutSeconds
  for (const [key, extra, expected] of [
    ['followup-omitted-004', {}, 0],
    ['followup-zero-005', { timeoutSeconds: 0 }, 0],
    ['followup-24h-006', { timeoutSeconds: 86400 }, 86400],
  ]) {
    const fRes = await fetch(`${base}/api/conversations/${tDefault.conversationId}/follow-up`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...sender, prompt: key, idempotencyKey: key, ...extra }),
    });
    assert.equal(fRes.status, 200, `follow-up ${key} should succeed`);
    const fTask = await fRes.json();
    assert.equal(fTask.timeoutSeconds, expected);
    await until(() => pool.get(fTask.id).state === 'succeeded');
    assert.equal(seenTasks.at(-1).timeoutSeconds, expected);
  }

  // 5. MCP pool_submit and pool_follow_up accept omitted, 0, and 86400
  const tools = poolTools(pool);
  const mcpSub = await invokeTool(tools, 'pool_submit', {
    ...sender,
    prompt: 'mcp unlimited',
    workspace: root,
    kind: 'text',
    mode: 'response',
    routeId: 'agy-acc1',
    modelId: 'gemini-4-hydrogen-medium',
    timeoutSeconds: 0,
    idempotencyKey: 'mcp-unlimited-007',
  });
  assert.equal(mcpSub.timeoutSeconds, 0);
  await until(() => pool.get(mcpSub.id).state === 'succeeded');
  const mcpFollow = await invokeTool(tools, 'pool_follow_up', {
    ...sender,
    conversationId: mcpSub.conversationId,
    prompt: 'mcp follow 24h',
    timeoutSeconds: 86400,
    idempotencyKey: 'mcp-follow-24h-008',
  });
  assert.equal(mcpFollow.timeoutSeconds, 86400);
  await until(() => pool.get(mcpFollow.id).state === 'succeeded');
  assert.equal(seenTasks.at(-1).timeoutSeconds, 86400);

  // 6. Antigravity buildArguments explicitly passes --print-timeout 0
  const agyArgs = buildArguments(
    { adapter: 'agy', executable: process.execPath },
    { id: 'gemini-4-hydrogen-medium' },
    { kind: 'text', mode: 'response', workspace: root, prompt: 'hi', persistSession: true },
  );
  const ptIdx = agyArgs.indexOf('--print-timeout');
  assert.ok(ptIdx >= 0 && agyArgs[ptIdx + 1] === '0');
});

test('agy text/response closes stdin cleanly, streams deduplicated thinking/response progress, and updates live liveness fields', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-agy-liveness-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const fakeAgy = path.join(root, 'fake-agy.cjs');
  // Verifies stdin reaches EOF immediately, emits init, waits silently (simulating model thinking),
  // emits thinking + repeated agent_response text_delta chunks, and completes with result.
  writeFileSync(fakeAgy, [
    'let stdinClosed = false;',
    'let buf = "";',
    'process.stdin.setEncoding("utf8");',
    'process.stdin.on("data", c => { buf += c; });',
    'process.stdin.on("end", () => {',
    '  stdinClosed = true;',
    '  console.log(JSON.stringify({ event: "init", conversation_id: "6be24e72-26f9-41ce-9cc6-34d44a95d5cc", init: { model: "gemini-4-hydrogen-medium" } }));',
    '  setTimeout(() => {',
    '    console.log(JSON.stringify({ event: "step_update", step_update: { step_index: 1, step_type: "thinking", state: "ACTIVE" } }));',
    '    for (let i = 0; i < 20; i++) {',
    '      console.log(JSON.stringify({ event: "step_update", step_update: { step_index: 2, step_type: "agent_response", state: "ACTIVE", text_delta: "chunk " + i + " " } }));',
    '    }',
    '    console.log(JSON.stringify({ event: "result", result: { status: "SUCCESS", response: "Complete answer (stdinClosed=" + stdinClosed + ")" } }));',
    '  }, 350);',
    '});',
  ].join('\n'));

  const { pool, token, app } = makeHttpFixture(t, { adapter: 'agy', executable: fakeAgy });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const submitRes = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...sender,
      prompt: 'Explain design tradeoffs',
      workspace: root,
      kind: 'text',
      mode: 'response',
      routeId: 'agy-acc1',
      modelId: 'gemini-4-hydrogen-medium',
      persistSession: true,
      idempotencyKey: 'agy-liveness-001',
    }),
  });
  assert.equal(submitRes.status, 200);
  const created = await submitRes.json();

  // Wait until init arrived and process is in silent thinking window
  await until(() => pool.get(created.id).sessionId === '6be24e72-26f9-41ce-9cc6-34d44a95d5cc');
  const mid = await (await fetch(`${base}/api/tasks/${created.id}?compact=0`, { headers })).json();
  assert.equal(mid.state, 'running');
  assert.equal(mid.processState, 'supervised');
  assert.equal(mid.timeoutSeconds, 0);
  assert.ok(mid.timing.lastOutputAt, 'lastOutputAt populated on init');
  assert.ok(Number.isFinite(mid.timing.elapsedMs) && mid.timing.elapsedMs >= 0);
  assert.ok(Number.isFinite(mid.timing.silentMs) && mid.timing.silentMs >= 0);

  // Wait for completion
  await until(() => pool.get(created.id).state === 'succeeded');
  const finalTask = await (await fetch(`${base}/api/tasks/${created.id}?compact=0`, { headers })).json();
  assert.equal(finalTask.processState, 'none');
  assert.equal(finalTask.outcomeVerified, true);
  assert.match(finalTask.result, /stdinClosed=true/);
  const progressDetails = finalTask.events.filter(e => e.kind === 'progress').map(e => e.detail);
  assert.equal(progressDetails.filter(d => d === '#1 düşünüyor…').length, 1, 'thinking emitted once');
  assert.equal(progressDetails.filter(d => d === '#2 yanıt hazırlanıyor…').length, 1, 'agent_response deduplicated across 20 text_delta chunks');

  // Also verify reasoning progress summary across other major adapters
  assert.equal(summarizeEventStep('codex', { type: 'item.started', item: { id: 'r1', type: 'reasoning' } })?.emit, true);
  assert.equal(summarizeEventStep('claude', { type: 'assistant', message: { id: 'm1', content: [{ type: 'thinking', thinking: '...' }] } })?.emit, true);
  assert.equal(summarizeEventStep('opencode', { part: { id: 'p1', type: 'reasoning' } })?.emit, true);
  assert.equal(durationLabel(7_503_000), '2 sa 5 dk 3 sn');
});

test('POST /api/tasks/:id/cancel terminates the full child + grandchild process tree and settles cancelling -> cancelled promptly', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-cancel-tree-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const pidFile = path.join(root, 'pids.json');
  const parentCli = path.join(root, 'tree-cli.cjs');
  const grandchildScript = path.join(root, 'grandchild.cjs');

  writeFileSync(grandchildScript, 'setInterval(() => {}, 60000);');
  writeFileSync(parentCli, [
    'const { spawn } = require("node:child_process");',
    'const fs = require("node:fs");',
    `const gc = spawn(process.execPath, [${JSON.stringify(grandchildScript)}], { stdio: "ignore", windowsHide: true });`,
    `fs.writeFileSync(${JSON.stringify(pidFile)}, JSON.stringify({ parent: process.pid, grandchild: gc.pid }));`,
    'console.log(JSON.stringify({ event: "init", conversation_id: "cancel-tree-session", init: { model: "gemini-4-hydrogen-medium" } }));',
    'setInterval(() => {}, 60000);',
  ].join('\n'));

  const { pool, token, app } = makeHttpFixture(t, { adapter: 'agy', executable: parentCli });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const submitRes = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...sender,
      prompt: 'long task to cancel',
      workspace: root,
      kind: 'text',
      mode: 'response',
      routeId: 'agy-acc1',
      modelId: 'gemini-4-hydrogen-medium',
      idempotencyKey: 'cancel-tree-001',
    }),
  });
  const submitted = await submitRes.json();

  await until(() => existsSync(pidFile) && pool.get(submitted.id).state === 'running');
  const pids = JSON.parse(readFileSync(pidFile, 'utf8'));
  assert.equal(pidAlive(pids.parent), true, 'parent CLI should be running before cancel');
  assert.equal(pidAlive(pids.grandchild), true, 'grandchild should be running before cancel');

  const tCancel = Date.now();
  const cancelRes = await fetch(`${base}/api/tasks/${submitted.id}/cancel`, {
    method: 'POST',
    headers,
    body: '{}',
  });
  assert.equal(cancelRes.status, 200);

  await until(() => pool.get(submitted.id).state === 'cancelled', 6000);
  const cancelElapsed = Date.now() - tCancel;
  assert.ok(cancelElapsed < 5000, `cancel should finish promptly, took ${cancelElapsed}ms`);
  assert.equal(pool.get(submitted.id).processState, 'none');
  assert.equal(pool.active.size, 0);

  await until(() => !pidAlive(pids.parent) && !pidAlive(pids.grandchild), 4000);
  assert.equal(pidAlive(pids.parent), false, 'parent CLI must be terminated');
  assert.equal(pidAlive(pids.grandchild), false, 'grandchild process must be terminated');
});

test('cancelling a task during starting (slow auth check) settles to cancelled immediately without getting stuck', async t => {
  let releaseAuth;
  const { root, pool, token, app } = makeHttpFixture(t, {
    poolDeps: {
      checkAuth: () => new Promise(resolve => { releaseAuth = resolve; }),
      execute: () => assert.fail('cancelled starting task must never spawn CLI'),
    },
  });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const submitRes = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...sender,
      prompt: 'cancel while starting',
      workspace: root,
      kind: 'text',
      mode: 'response',
      routeId: 'agy-acc1',
      modelId: 'gemini-4-hydrogen-medium',
      idempotencyKey: 'cancel-starting-001',
    }),
  });
  const submitted = await submitRes.json();
  await until(() => Boolean(releaseAuth) && pool.get(submitted.id).state === 'starting');

  const t0 = Date.now();
  await fetch(`${base}/api/tasks/${submitted.id}/cancel`, { method: 'POST', headers, body: '{}' });
  await until(() => pool.get(submitted.id).state === 'cancelled', 2000);
  assert.ok(Date.now() - t0 < 1500, 'starting cancel must not wait on slow checkAuth');
  assert.equal(pool.get(submitted.id).processState, 'none');
  releaseAuth();

  // Orphaned cancelling row with no active handle settles directly to cancelled instead of sticking.
  const orphanId = '00000000-0000-4000-8000-000000000099';
  pool.store.insert({ id: orphanId, key: 'orphan-cancelling-001', fingerprint: 'orphan', workspace: root, request: { prompt: 'x', kind: 'text', workspace: root } });
  pool.store.update(orphanId, 'cancelling');
  const settled = pool.cancel(orphanId);
  assert.equal(settled.state, 'cancelled');
  assert.equal(settled.processState, 'none');
});

test('high-volume streaming stays memory-bounded and keeps task lookup endpoints responsive', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-stream-resilience-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const spammer = path.join(root, 'spam-cli.cjs');
  // Emit ~3 MB across 3000 JSONL lines to test incremental byte accounting and SQLite query speed.
  writeFileSync(spammer, [
    'console.log(JSON.stringify({ event: "init", conversation_id: "stream-res-1", init: { model: "gemini-4-hydrogen-medium" } }));',
    'const pad = "x".repeat(900);',
    'for (let i = 0; i < 3000; i++) {',
    '  console.log(JSON.stringify({ event: "step_update", step_update: { step_index: 1, step_type: "agent_response", state: "ACTIVE", text_delta: pad } }));',
    '}',
    'console.log(JSON.stringify({ event: "result", result: { status: "SUCCESS", response: "OK" } }));',
  ].join('\n'));

  // 1. Direct runProcess retainBytes bound + speed check (would stall for seconds under O(N^2) trimTail)
  const t0 = Date.now();
  const proc = runProcess({
    argv: [process.execPath, spammer],
    cwd: root,
    python,
    timeoutMs: 0,
    maxBytes: Infinity,
    retainBytes: 256 * 1024,
  });
  const res = await proc.done;
  assert.equal(res.code, 0);
  assert.equal(res.stopReason, null);
  assert.ok(Buffer.byteLength(res.output) <= 256 * 1024, 'retained output must stay within retainBytes cap');
  assert.ok(Date.now() - t0 < 5000, `bounded streaming must stay fast, took ${Date.now() - t0}ms`);

  // 2. Full Pool + HTTP lookup check (GET /api/tasks/:id and /api/tasks/by-key)
  const { pool, token, app } = makeHttpFixture(t, { adapter: 'agy', executable: spammer });
  const { port } = await app.listen();
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const key = 'stream-resilience-key-001';
  const submitRes = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...sender,
      prompt: 'long output',
      workspace: root,
      kind: 'text',
      mode: 'response',
      routeId: 'agy-acc1',
      modelId: 'gemini-4-hydrogen-medium',
      idempotencyKey: key,
    }),
  });
  const created = await submitRes.json();
  await until(() => pool.get(created.id).state === 'succeeded', 10000);

  const tQuery = Date.now();
  const [byId, byKey] = await Promise.all([
    fetch(`${base}/api/tasks/${created.id}?compact=0`, { headers }).then(r => r.json()),
    fetch(`${base}/api/tasks/by-key?idempotencyKey=${encodeURIComponent(key)}`, { headers }).then(r => r.json()),
  ]);
  assert.ok(Date.now() - tQuery < 1000, 'task lookups must remain fast after high-volume output');
  assert.equal(byId.result, 'OK');
  assert.equal(byKey.id, created.id);
  assert.ok(byId.events.length <= 100, 'events tail remains bounded');
});
