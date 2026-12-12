import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { configSchema } from '../src/config.js';
import { Store } from '../src/store.js';
import { Pool } from '../src/pool.js';
import { invokeTool, poolTools } from '../src/server.js';
import { handleApi } from '../src/http-api.js';
import { rejectionReason } from '../src/routing.js';
import { browserUI } from '../src/web.js';
import { durationLabel, timingSummary } from '../web/pool-state.js';

test('shared UI labels distinguish historic totals, quiet runs and zero-length phases', () => {
  assert.equal(durationLabel(0), '0 ms');
  assert.equal(durationLabel(41716), '41,72 sn');
  assert.equal(durationLabel(121000), '2 dk 1 sn');
  assert.equal(durationLabel(null), '—');
  assert.equal(timingSummary({ state: 'succeeded', timing: { totalMs: 41716 } }), 'Kayıttan sonra 41,72 sn');
  assert.match(timingSummary({ state: 'running', timing: { elapsedMs: 2300 } }), /bekleniyor · 2,3 sn/);
  assert.equal(timingSummary({ state: 'cancelled', timing: {} }), 'Süre bilinmiyor');
});

const pin = { kind: 'text', routeId: 'zen', modelId: 'opencode/test-free' };
const available = () => ({ status: 'available', observedAt: new Date().toISOString(), windows: [] });

function fixture(t, dependencies = {}) {
  const config = configSchema.parse({ routes: ['zen', 'other'].map(id => ({
    id, adapter: 'opencode', executable: process.execPath, enabled: true, billing: 'free_credits',
    models: [{ id: id === 'zen' ? pin.modelId : 'credit', alias: id, kinds: ['text'], group: 'low',
      ...(id === 'zen' ? { billing: 'free' } : {}) }],
  })) });
  const store = new Store(':memory:');
  const pool = new Pool(config, store, { checkAuth: async () => {}, quota: async () => available(), ...dependencies });
  t.after(async () => { await pool.close(); store.close(); });
  const tools = poolTools(pool);
  const get = path => handleApi({ pool, tools, invoke: invokeTool, method: 'GET', url: new URL(path, 'http://localhost') });
  return { pool, store, tools, get };
}

test('the first line survives event pagination, the final subsecond line is flushed and retries preserve admission', async t => {
  let finish;
  const { pool, store } = fixture(t, { execute: (_r, _m, _t, _py, progress, _d, context) => {
    context.onActivity();
    for (let i = 0; i < 105; i++) progress('started');
    return { done: new Promise(resolve => { finish = () => { context.onActivity(); resolve({ result: 'ok' }); }; }) };
  } });
  const input = { ...pin, workspace: process.cwd(), idempotencyKey: 'latency-id', prompt: 'test' };
  const { id } = await pool.submitLive(input);
  while (!finish) await sleep(5);
  const active = pool.get(id);
  assert.ok(active.timing.firstOutputAt);
  assert.equal(active.timing.totalMs, null);
  assert.equal(active.events.length, 100);
  await sleep(15);
  finish();
  await pool.active.get(id).done;
  const { timing } = pool.get(id);
  assert.ok(timing.lastOutputAt > timing.firstOutputAt);
  assert.equal(timing.totalMs, timing.admissionMs + timing.queueMs + timing.setupMs + timing.runMs);
  assert.deepEqual(pool.list()[0].timing, timing);
  assert.deepEqual((await pool.submitLive(input)).timing, timing);
  store.insert({ id: 'old', key: 'old', fingerprint: 'legacy', workspace: '.', request: {} });
  store.update('old', 'running');
  store.update('old', 'cancelled');
  const legacy = pool.get('old').timing;
  assert.equal(legacy.receivedAt, null);
  assert.equal(legacy.firstOutputMs, null);
  assert.equal(legacy.lastOutputAt, null);
  assert.ok(Number.isFinite(legacy.totalMs));
});

test('free selection excludes credit probes and avoids redundant stats, but checks blocked routes', async t => {
  const probes = [];
  const { pool, store, tools, get } = fixture(t, { quota: async route => { probes.push(route.id); return available(); } });
  const result = await invokeTool(tools, 'pool_select', { kind: 'text', freeOnly: true });
  assert.equal(result.selected.billing, 'free');
  assert.deepEqual(probes, ['zen']);
  assert.equal((await get('/api/select?kind=text&freeOnly=1')).body.alternatives, 0);
  await assert.rejects(get('/api/select?kind=text&route=other&freeOnly=true'), { code: 'NO_ROUTE' });
  store.saveQuota('zen', { ...available(), informational: true, observedAt: new Date(Date.now() - 90000).toISOString() });
  await pool.selectLive(pin, { allowStaleRefresh: true });
  assert.deepEqual(probes, ['zen']);
  store.saveQuota('zen', { ...available(), status: 'unknown', informational: true, observedAt: new Date(Date.now() - 90000).toISOString() });
  await pool.selectLive(pin, { allowStaleRefresh: true });
  assert.deepEqual(probes, ['zen']);
  store.saveQuota('zen', { ...available(), status: 'auth_required' });
  await pool.selectLive(pin, { allowStaleRefresh: true });
  assert.deepEqual(probes, ['zen', 'zen']);
  assert.equal(rejectionReason({ enabled: true, billing: 'free', kinds: ['text'] }, { minRemainingPercent: 99 },
    { ...available(), windows: [{ name: 'account', remainingPercent: 98 }] }, pin, 1), 'QUOTA_RESERVE');
});

test('owner history can load older pages without exposing prompt or result in summaries', async t => {
  const { pool, store } = fixture(t);
  const ui = browserUI(pool, { directory: process.cwd(), token: 'test' });
  for (let i = 0; i < 165; i++) {
    const id = String(i);
    store.insert({ id, key: id, fingerprint: id, workspace: '.', request: { prompt: 'test' } });
    store.update(id, 'succeeded', 'ok');
  }
  const page = await ui.operation({ operation: 'history_page', payload: { offset: 160 } });
  assert.equal(page.tasks.length, 5);
  assert.equal(page.tasks.at(-1).id, '0');
  assert.equal(page.hasMore, false);
  assert.ok(page.tasks.every(row => !('prompt' in row) && !('result' in row)));
  await assert.rejects(ui.operation({ operation: 'history_page', payload: { offset: -1 } }));
});

test('expired probes and overlapping CLI errors never overwrite newer evidence', async t => {
  let release;
  const { pool, store, get } = fixture(t, { quotaTimeoutMs: 25, quota: () => new Promise(resolve => { release = resolve; }) });
  const late = await pool.getQuota('zen');
  assert.equal(late.stale, true);
  const expired = release;
  const current = pool.getQuota('zen', true);
  const rejection = { ...available(), status: 'rate_limited', windows: [{ name: 'quota', remainingPercent: 0 }] };
  store.saveQuota('zen', rejection);
  release(available());
  assert.deepEqual(await current, rejection);
  expired(available());
  await sleep(5);
  assert.deepEqual(store.quota('zen'), rejection);
  const all = (await get('/api/quotas?includeWindows=1')).body.connections;
  assert.equal(all[0].windows[0].remainingPercent, 0);
  assert.deepEqual(all[1].windows, []);
  assert.equal((await get('/api/quotas')).body.connections[0].windows, undefined);
});
