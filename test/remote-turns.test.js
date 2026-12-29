import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PoolError } from '../src/config.js';
import { RemoteStore } from '../remote/store.js';
import { turnJournal } from '../remote/turn-journal.js';

async function interrupt(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'remote-turns-'));
  let next = null;
  t.after(() => {
    try { next?.close(); } catch { /* ignore */ }
    rmSync(directory, { recursive: true, force: true, maxRetries: 4 });
  });
  const store = new RemoteStore(directory);
  const chat = store.createChat({});
  const request = { prompt: 'fixture', idempotencyKey: 'first-key' };
  const turns = turnJournal(store, { submit() { throw new Error('disconnected'); } }, assert.fail);
  const prepared = await turns.prepare(chat, request);
  await assert.rejects(turns.submit(chat.id, {
    key: prepared.key, payloadDigest: prepared.payloadDigest,
    user: { role: 'user', text: request.prompt },
    context: { requestKey: prepared.requestKey, requestDigest: prepared.requestDigest },
  }, request), /disconnected/);
  store.close();
  next = new RemoteStore(directory);
  return { store: next, chat: next.getChat(chat.id), request, originalKey: prepared.key };
}

test('R01 • missed admission and browser reload allow an explicit retry without creating another Pool key', async t => {
  const { store, chat, request, originalKey } = await interrupt(t);
  const pool = {
    async findTask(key) {
      assert.equal(key, originalKey);
      throw new PoolError('NOT_FOUND', 'missing');
    },
    submit: assert.fail,
  };
  const turns = turnJournal(store, pool, assert.fail);
  assert.equal(await turns.recover(chat.id, store.pendingTurn(chat.id)), null);
  assert.equal(store.pendingTurn(chat.id).key, originalKey);
  const retry = await turns.prepare(chat, { ...request, idempotencyKey: 'after-reload' });
  assert.equal(retry.key, originalKey);
  assert.equal(retry.requestKey, 'after-reload');
  const different = await turns.prepare(chat, { prompt: 'other', idempotencyKey: 'other-key' });
  assert.notEqual(different.key, originalKey);
  assert.equal(store.pendingTurn(chat.id).key, originalKey);
});

test('R01 • a failed lookup cannot discard an ambiguous send or start another task', async t => {
  const { store, chat, originalKey } = await interrupt(t);
  const pool = { async findTask() { throw new Error('offline'); }, submit: assert.fail };
  const turns = turnJournal(store, pool, assert.fail);
  await assert.rejects(turns.prepare(chat, { prompt: 'new', idempotencyKey: 'other-key' }), /offline/);
  assert.equal(store.pendingTurn(chat.id).key, originalKey);
  assert.equal(chat.messages.length, 0);
});

test('R01 • when the Pool accepted a task, a retry after browser reload only commits the existing turn', async t => {
  const { store, chat, request, originalKey } = await interrupt(t);
  const pool = {
    async findTask(key) { assert.equal(key, originalKey); return { id: 'original-task' }; },
    async task(id) { return { id }; },
    submit: assert.fail,
  };
  const turns = turnJournal(store, pool, (id, intent, task) => store.commitTurn(id, intent.user, {
    ...intent.context, role: 'assistant', taskId: task.id,
  }));
  const retry = await turns.prepare(chat, { ...request, idempotencyKey: 'after-reload' });
  assert.equal(retry.replay.task.id, 'original-task');
  const repeated = await turns.prepare(chat, { ...request, idempotencyKey: 'after-reload' });
  assert.equal(repeated.replay.task.id, 'original-task');
  assert.equal((await turns.prepare(chat, request)).replay.task.id, 'original-task');
  assert.equal(chat.messages.length, 2);
  assert.ok(!store.pendingTurn(chat.id));
  const separate = await turns.prepare(chat, { ...request, idempotencyKey: 'separate-turn' });
  assert.ok(!separate.replay);
  assert.notEqual(separate.key, originalKey);
});
