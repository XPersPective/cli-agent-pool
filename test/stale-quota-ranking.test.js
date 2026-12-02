import test from 'node:test';
import assert from 'node:assert/strict';
import { configSchema } from '../src/config.js';
import { Pool } from '../src/pool.js';
import { Store } from '../src/store.js';

const route = (id, adapter) => ({ id, adapter, executable: process.execPath, billing: 'subscription', enabled: true, models: [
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
