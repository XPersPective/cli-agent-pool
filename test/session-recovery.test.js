import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { configSchema } from '../src/config.js';
import { Pool } from '../src/pool.js';
import { Store } from '../src/store.js';
import { createServer } from '../src/server.js';
import { readWorkspaceArtifact } from '../src/artifacts.js';

const sender = { clientLabel: 'Fixture agent', submitterDescription: 'Session test caller' };

function setup(t, options = {}) {
  const store = new Store(':memory:');
  const runs = [];
  const config = configSchema.parse({
    estimatedTaskMemoryMiB: 0,
    ...options.config,
    routes: [{ id: 'test', adapter: 'codex', executable: process.execPath, enabled: true,
      billing: 'subscription', models: [{ id: 'model', alias: 'Model', group: 'high', kinds: ['read'] }] }],
  });
  const pool = new Pool(config, store, {
    checkAuth: async () => {},
    freeMemory: options.freeMemory || (() => 16 * 1024 ** 3),
    execute(route, model, task, python, progress) {
      const { promise: done, resolve: finish } = Promise.withResolvers();
      runs.push({ task, progress, finish });
      return { done, cancel: reason => finish({ error: reason }) };
    },
  });
  t.after(async () => { await pool.close(); store.close(); });
  const submit = (key, fields = {}) => pool.submit({
    ...sender, workspace: process.cwd(), kind: 'read', prompt: key, idempotencyKey: key, ...fields,
  });
  const follow = (taskId, key) => pool.followUp(taskId, { ...sender, prompt: key, idempotencyKey: key });
  return { pool, runs, submit, follow };
}

async function until(condition) {
  for (let i = 0; i < 150; i++) {
    if (condition()) return;
    await delay(5);
  }
  assert.fail('Task state did not settle');
}

test('queued follow-ups are cancellable and resume after the prior process is gone', async t => {
  const { pool, runs, submit, follow } = setup(t);
  const first = submit('initial-request');
  const second = await follow(first.id, 'second-request');
  const cancelled = await follow(first.id, 'cancel-request');
  assert.equal(pool.cancel(cancelled.id).state, 'cancelled');
  await until(() => runs.length === 1);
  assert.equal(pool.get(second.id).queueReason, 'SESSION_BUSY');
  assert.equal(pool.get(second.id).blockedBy, first.id);
  assert.equal(pool.findByKey('initial-request').id, first.id);
  await assert.rejects(pool.deleteTask(first.id), { code: 'TASK_IN_USE' });
  runs[0].progress('session:fixture-1');
  runs[0].finish({ result: 'Recorded output' });
  await until(() => runs.length === 2);
  assert.equal(pool.get(first.id).processState, 'none');
  assert.equal(pool.get(first.id).outcomeVerified, true);
  assert.equal(runs[1].task.sessionId, 'fixture-1');
  assert.equal(pool.get(second.id).conversationId, first.id);
  runs[1].finish({ result: 'Follow-up' });
  await until(() => pool.get(second.id).state === 'succeeded');
  assert.equal(pool.get(second.id).sessionId, 'fixture-1');
  assert.equal((await follow(first.id, 'second-request')).id, second.id);
  assert.deepEqual(await pool.deleteTask(first.id), { removed: 1 });
  assert.equal(pool.get(second.id).sessionId, 'fixture-1');
});

test('an unreported session fails closed and a manually deleted process is settled first', async t => {
  const { pool, runs, submit, follow } = setup(t);
  const first = submit('without-session');
  const second = await follow(first.id, 'cannot-follow');
  await until(() => runs.length === 1);
  runs[0].finish({ error: 'PROTOCOL_ERROR' });
  await until(() => pool.get(second.id).state === 'failed');
  assert.equal(pool.get(second.id).error, 'SESSION_UNAVAILABLE');
  assert.equal(pool.get(first.id).outcomeVerified, false);
  const third = submit('delete-running');
  await until(() => runs.length === 2);
  assert.deepEqual(await pool.deleteTask(third.id), { removed: 1 });
  assert.equal(pool.active.size, 0);
});

test('memory pressure holds fresh processes and releases them when memory returns', async t => {
  let availableMemory = 0;
  const { pool, submit, runs } = setup(t, { freeMemory: () => availableMemory });
  const first = submit('memory-first');
  const second = submit('memory-second');
  await until(() => runs.length === 1);
  assert.equal(pool.get(second.id).queueReason, 'MEMORY_PRESSURE');
  assert.equal(pool.resourceStatus().waiting, 1);
  availableMemory = 8 * 1024 ** 3;
  pool.schedule();
  await until(() => runs.length === 2);
  pool.cancel(first.id);
  pool.cancel(second.id);
});

test('500 independent tasks can run and a 501st queues, using a fake executor', async t => {
  const { pool, submit, runs } = setup(t);
  for (let i = 0; i < 501; i++) submit(`batch-${1000 + i}`);
  await until(() => runs.length === 500);
  assert.equal(pool.findByKey('batch-1500').queueReason, 'CAPACITY_LIMIT');
  assert.equal(pool.resourceStatus().active, 500);
  runs[0].finish({ result: 'Done' });
  await until(() => runs.length === 501);
});

test('HTTP follow-up, recovery and deletion require authorization and preserve sender identity', async t => {
  const { pool, submit, runs } = setup(t);
  const token = randomBytes(32).toString('hex');
  const server = createServer(pool, token, 0);
  const address = await server.listen();
  t.after(() => { server.server.closeAllConnections(); server.server.close(); });
  const first = submit('http-start-001');
  const base = `http://127.0.0.1:${address.port}/api/tasks`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const key = 'http-follow-001';
  const body = JSON.stringify({ ...sender, prompt: 'Follow', idempotencyKey: key });
  const url = `${base}/${first.id}/follow-up`;
  assert.equal((await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })).status, 401);
  const follow = await fetch(url, { method: 'POST', headers, body });
  assert.equal(follow.status, 200);
  const next = await follow.json();
  const found = await (await fetch(`${base}/by-key?idempotencyKey=${key}`, { headers })).json();
  assert.equal(found.id, next.id);
  assert.equal(found.clientLabel, sender.clientLabel);
  assert.equal(found.submitterDescription, sender.submitterDescription);
  assert.equal(runs.length, 1);
  const cancelled = await fetch(`${base}/${next.id}/cancel`, { method: 'POST', headers });
  assert.equal((await cancelled.json()).state, 'cancelled');
  assert.equal((await fetch(`${base}/${next.id}`, { method: 'DELETE', headers })).status, 200);
  assert.equal((await fetch(`${base}/${next.id}`, { headers })).status, 404);
});

test('artifact reads current UTF-8, bounds previews and rejects credential paths', t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-artifacts-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'code.txt');
  writeFileSync(file, 'Güncel');
  assert.equal(readWorkspaceArtifact(root, 'code.txt').content, 'Güncel');
  writeFileSync(file, Buffer.alloc(600_000, 97));
  assert.equal(readWorkspaceArtifact(root, 'code.txt').truncated, true);
  writeFileSync(file, Buffer.from([0, 1, 2]));
  assert.equal(readWorkspaceArtifact(root, 'code.txt').binary, true);
  writeFileSync(path.join(root, '.env.local'), 'fixture');
  assert.throws(() => readWorkspaceArtifact(root, '.env.local'), { code: 'WORKSPACE_DENIED' });
});
