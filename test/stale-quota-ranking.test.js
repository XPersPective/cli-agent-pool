import test from 'node:test';
import assert from 'node:assert/strict';
import { configSchema } from '../src/config.js';
import { Pool } from '../src/pool.js';
import { Store } from '../src/store.js';

const route = (id, adapter, billing = 'subscription') => ({ id, adapter, executable: process.execPath, billing, enabled: true, models: [
  { id: `${id}-m`, alias: id, group: 'high', kinds: ['text', 'read', 'write'], memberships: [{ group: 'high' }] }] });

test('stale-but-known quota ranks routes; codex is not starved behind exhausted agy routes', t => {
  const store = new Store(':memory:');
  const config = configSchema.parse({ routes: [route('agy-a', 'agy'), route('codex-b', 'codex')] });
  const pool = new Pool(config, store);
  t.after(() => { clearInterval(pool.historyTimer); store.close(); });
  const old = new Date(Date.now() - 10 * 60_000).toISOString();
  store.saveQuota('agy-a', { status: 'available', observedAt: old, windows: [{ remainingPercent: 0, resetsAt: new Date(Date.now() + 3600_000).toISOString() }] });
  store.saveQuota('codex-b', { status: 'available', observedAt: old, windows: [{ remainingPercent: 90, resetsAt: Math.floor(Date.now() / 1000) + 3600 }] });
  assert.equal(pool.select({ kind: 'write' }).selected.routeId, 'codex-b');
  // A window that already reset counts as full again.
  store.saveQuota('agy-a', { status: 'available', observedAt: old, windows: [{ remainingPercent: 0, resetsAt: new Date(Date.now() - 1000).toISOString() }] });
  assert.equal(pool.select({ kind: 'write' }).selected.routeId, 'agy-a');
});

test('exhausted and auth_required routes rank strictly below available/unknown and sub-1% routes', t => {
  const store = new Store(':memory:');
  const config = configSchema.parse({
    routes: [
      route('agy-a', 'agy'),
      route('agy-b', 'agy'),
      route('claude-c', 'claude'),
      route('opencode-d', 'opencode', 'free_credits'),
    ],
  });
  const pool = new Pool(config, store);
  t.after(() => { clearInterval(pool.historyTimer); store.close(); });
  const old = new Date(Date.now() - 10 * 60_000).toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();

  // agy-a is 0% (future reset), agy-b is 0.84%, claude-c is stale auth_required, opencode-d is available with no windows.
  store.saveQuota('agy-a', { status: 'available', observedAt: old, windows: [{ remainingPercent: 0, resetsAt: future }] });
  store.saveQuota('agy-b', { status: 'available', observedAt: old, windows: [{ remainingPercent: 0.8448, resetsAt: future }] });
  store.saveQuota('claude-c', { status: 'auth_required', observedAt: old, windows: [] });
  store.saveQuota('opencode-d', { status: 'available', observedAt: old, windows: [] });

  const order1 = pool.select({ kind: 'write' });
  assert.deepEqual([order1.selected.routeId, ...order1.alternatives.map(m => m.routeId)], ['agy-b', 'opencode-d', 'agy-a', 'claude-c']);

  // Fresh window whose resetsAt already passed must not falsely block admission.
  const fresh = new Date().toISOString();
  store.saveQuota('agy-a', { status: 'available', scope: 'model', observedAt: fresh, windows: [{ remainingPercent: 0, resetsAt: new Date(Date.now() - 1000).toISOString() }] });
  assert.equal(pool.select({ kind: 'write', routeId: 'agy-a' }).selected.routeId, 'agy-a');
});

test('selectLive honors 15s cache for unpinned blocked routes while still force-probing pinned or aged routes', async t => {
  const store = new Store(':memory:');
  const config = configSchema.parse({
    routes: [
      route('claude-out', 'claude'),
      route('codex-ok', 'codex'),
    ],
  });
  const pool = new Pool(config, store);
  t.after(() => { clearInterval(pool.historyTimer); store.close(); });
  const now = new Date().toISOString();
  store.saveQuota('claude-out', { status: 'auth_required', observedAt: now, windows: [] });
  store.saveQuota('codex-ok', { status: 'available', observedAt: now, windows: [{ remainingPercent: 85 }] });

  const forced = [];
  pool.getQuota = async (id, force) => {
    if (force) forced.push(id);
    return store.quota(id);
  };

  // Unpinned selection within 15s must not hammer claude-out with force probes.
  const res = await pool.selectLive({ kind: 'write' }, { allowStaleRefresh: true, maxWaitMs: 2500 });
  assert.equal(res.selected.routeId, 'codex-ok');
  assert.deepEqual(forced, []);

  // Once aged >= 15s, unpinned selection refreshes the blocked route so recovery is noticed.
  store.saveQuota('claude-out', { status: 'auth_required', observedAt: new Date(Date.now() - 20_000).toISOString(), windows: [] });
  await pool.selectLive({ kind: 'write' }, { allowStaleRefresh: true, maxWaitMs: 2500 });
  assert.deepEqual(forced, ['claude-out']);
});
