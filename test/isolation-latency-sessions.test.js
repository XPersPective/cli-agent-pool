import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { configSchema } from '../src/config.js';
import { Store } from '../src/store.js';
import { Pool } from '../src/pool.js';
import { createServer, invokeTool, poolTools } from '../src/server.js';
import { execute } from '../src/adapters.js';
import { groupTasksByConversation } from '../web/pool-state.js';

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

test('disabled routes never leak on any external endpoint or NO_ROUTE error and preserve settings across off/on toggle', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-isolation-'));
  const fakeCli = path.join(root, 'fake.js');
  writeFileSync(fakeCli, 'process.exit(0);');
  const config = configSchema.parse({
    categories: [{ id: 'high', name: 'Yüksek' }, { id: 'free', name: 'Ücretsiz' }],
    routes: [
      {
        id: 'active-free', adapter: 'opencode', executable: fakeCli, enabled: true, billing: 'free', label: 'Active Zen',
        models: [
          { id: 'opencode/fast-free', alias: 'Fast Free', group: 'free', kinds: ['text'], efforts: ['low', 'high'], memberships: [{ group: 'free', effort: 'low' }] },
        ],
      },
      {
        id: 'disabled-codex', adapter: 'codex', executable: fakeCli, enabled: false, billing: 'subscription', label: 'Work Codex', email: 'secret@example.invalid',
        models: [
          { id: 'gpt-5-codex', alias: 'GPT-5 Codex', group: 'high', kinds: ['text', 'read', 'write'], efforts: ['medium', 'high'], memberships: [{ group: 'high', effort: 'high' }] },
        ],
      },
      {
        id: 'disabled-agy', adapter: 'agy', executable: fakeCli, enabled: false, billing: 'subscription', label: 'Off Agy',
        models: [
          { id: 'gemini-4-argon', alias: 'Argon', group: 'high', kinds: ['text', 'read', 'write'], efforts: ['high'], memberships: [{ group: 'high', effort: 'high' }] },
        ],
      },
    ],
    modelFilters: [{ match: 'model', value: 'filtered-disabled', routeId: 'disabled-codex' }],
  });

  const store = new Store(path.join(root, 'pool.sqlite'));
  let liveQuotaCalls = 0;
  const pool = new Pool(config, store, {
    directory: root,
    quota: async route => {
      liveQuotaCalls++;
      return { connection: route.id, adapter: route.adapter, billing: route.billing, status: 'available', observedAt: new Date().toISOString(), windows: [] };
    },
  });
  const token = randomBytes(32).toString('hex');
  const managementToken = randomBytes(32).toString('hex');
  const app = createServer(pool, token, 0, { directory: root, token: managementToken });
  const address = await app.listen();
  const base = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    app.server.close();
    app.server.closeAllConnections();
    await pool.close();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  // 1. Health, connections, pools, catalog, quotas never include disabled routes or models.
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.connections, 1);
  assert.equal(health.models, 1);

  const connections = await (await fetch(`${base}/api/connections`)).json();
  assert.deepEqual(connections.map(c => c.id), ['active-free']);

  const pools = await (await fetch(`${base}/api/pools`)).json();
  assert.equal(pools.categories.find(c => c.id === 'high').count, 0);
  assert.equal(pools.categories.find(c => c.id === 'free').count, 1);

  const highPool = await (await fetch(`${base}/api/pools/high`)).json();
  assert.deepEqual(highPool.models, []);

  const catalog = await (await fetch(`${base}/api/catalog?view=models&limit=40`)).json();
  assert.deepEqual(catalog.models.map(m => m.routeId), ['active-free']);

  const quotas = await (await fetch(`${base}/api/quotas?includeWindows=1`)).json();
  assert.deepEqual(quotas.connections.map(c => c.routeId), ['active-free']);

  // 2. Direct cached and live quota probes on a disabled route must return NOT_FOUND without calling vendor CLI or hinting it is disabled.
  const disabledQuotaRes = await fetch(`${base}/api/quotas/disabled-codex`);
  assert.equal(disabledQuotaRes.status, 404);
  const disabledQuotaErr = await disabledQuotaRes.json();
  assert.equal(disabledQuotaErr.error.code, 'NOT_FOUND');
  assert.doesNotMatch(disabledQuotaErr.error.message, /kapalı/i);

  const disabledLiveQuotaRes = await fetch(`${base}/api/quotas/disabled-codex?live=1`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(disabledLiveQuotaRes.status, 404);
  const disabledLiveQuotaErr = await disabledLiveQuotaRes.json();
  assert.equal(disabledLiveQuotaErr.error.code, 'NOT_FOUND');
  assert.doesNotMatch(disabledLiveQuotaErr.error.message, /kapalı/i);
  assert.equal(liveQuotaCalls, 0);

  // Also verify MCP pool_get_quotas directly blocks disabled route.
  const tools = poolTools(pool);
  await assert.rejects(invokeTool(tools, 'pool_get_quotas', { routeId: 'disabled-codex' }), err => {
    assert.equal(err.code, 'NOT_FOUND');
    assert.doesNotMatch(err.message, /kapalı/i);
    return true;
  });
  assert.equal(liveQuotaCalls, 0);

  // 3. /api/model and /api/select never leak disabled counts or mention disabled/hidden state.
  const disabledModelRes = await fetch(`${base}/api/model?route=disabled-codex&model=gpt-5-codex`);
  assert.equal(disabledModelRes.status, 404);
  const disabledModelErr = await disabledModelRes.json();
  assert.equal(disabledModelErr.error.code, 'MODEL_NOT_FOUND');
  assert.doesNotMatch(disabledModelErr.error.message, /kapalı|gizli/i);

  const highSelectRes = await fetch(`${base}/api/select?kind=write&group=high`);
  assert.equal(highSelectRes.status, 409);
  const highSelectErr = await highSelectRes.json();
  assert.equal(highSelectErr.error.code, 'NO_ROUTE');
  assert.doesNotMatch(highSelectErr.error.message, /kapalı|gizlen/i);

  // 4. Owner catalog_models (used by Remote) also excludes disabled routes.
  const ownerCatalog = await (await fetch(`${base}/manage`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${managementToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation: 'catalog_models' }),
  })).json();
  assert.deepEqual(ownerCatalog.map(m => m.routeId), ['active-free']);

  // 5. Re-enabling disabled-codex restores its preserved memberships, efforts, label, email, and filters.
  const codexRoute = pool.config.routes.find(r => r.id === 'disabled-codex');
  codexRoute.enabled = true;
  const restoredHigh = await (await fetch(`${base}/api/pools/high`)).json();
  assert.equal(restoredHigh.models.length, 1);
  assert.equal(restoredHigh.models[0].modelId, 'gpt-5-codex');
  assert.equal(restoredHigh.models[0].effort, 'high');
  assert.equal(codexRoute.label, 'Work Codex');
  assert.equal(codexRoute.email, 'secret@example.invalid');
  assert.equal(pool.config.modelFilters.length, 1);
});

test('selectLive returns immediately (0 ms) on non-blocked stale cache and skips redundant informational probes', async t => {
  const config = configSchema.parse({
    routes: [
      {
        id: 'opencode-free', adapter: 'opencode', executable: process.execPath, enabled: true, billing: 'free',
        models: [{ id: 'opencode/zen-free', alias: 'Zen Free', group: 'free', kinds: ['text'], billing: 'free', memberships: [{ group: 'free' }] }],
      },
      {
        id: 'claude-sub', adapter: 'claude', executable: process.execPath, enabled: true, billing: 'subscription',
        models: [{ id: 'claude-sonnet-4-6', alias: 'Sonnet', group: 'high', kinds: ['text', 'write'], memberships: [{ group: 'high' }] }],
      },
    ],
  });
  const store = new Store(':memory:');
  const probeCalls = [];
  const pool = new Pool(config, store, {
    quota: async route => {
      probeCalls.push(route.id);
      await sleep(150);
      return { connection: route.id, adapter: route.adapter, billing: route.billing, status: 'available', observedAt: new Date().toISOString(), windows: [{ name: 'five_hour', remainingPercent: 80 }] };
    },
  });
  t.after(async () => { await pool.close(); store.close(); });

  // Seed both routes with 2-minute-old snapshots (older than 60s, within 10m maintenance window).
  const twoMinAgo = new Date(Date.now() - 120_000).toISOString();
  store.saveQuota('opencode-free', { status: 'available', informational: true, observedAt: twoMinAgo, windows: [] });
  store.saveQuota('claude-sub', { status: 'available', observedAt: twoMinAgo, windows: [{ name: 'five_hour', remainingPercent: 75 }] });

  // Unpinned free-group selection must not wait on quota probes or spawn informational refresh.
  const t0 = Date.now();
  const freeSel = await pool.selectLive({ group: 'free', kind: 'text' }, { allowStaleRefresh: true, maxWaitMs: 2500 });
  const freeElapsed = Date.now() - t0;
  assert.equal(freeSel.selected.routeId, 'opencode-free');
  assert.ok(freeElapsed < 50, `Expected near-0 ms admission for cached informational route, got ${freeElapsed} ms`);
  assert.deepEqual(probeCalls, []);

  // Unpinned numeric-quota route must also admit immediately (0 ms), triggering background refresh only.
  const t1 = Date.now();
  const highSel = await pool.selectLive({ group: 'high', kind: 'write' }, { allowStaleRefresh: true, maxWaitMs: 2500 });
  const highElapsed = Date.now() - t1;
  assert.equal(highSel.selected.routeId, 'claude-sub');
  assert.ok(highElapsed < 50, `Expected near-0 ms admission for cached numeric route, got ${highElapsed} ms`);
  assert.deepEqual(probeCalls, ['claude-sub']);

  // Default authCacheTtlMs (without injected checkAuth) is 5 minutes.
  const defaultPool = new Pool(config, store);
  t.after(async () => { await defaultPool.close(); });
  assert.equal(defaultPool.authCacheTtlMs, 300_000);
});

test('text/response execute uses a short post-result exit window when a CLI lingers after emitting final result', async t => {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-fast-exit-'));
  const lingeringCli = path.join(root, 'linger-opencode.js');
  // Emit a valid OpenCode JSONL answer + step_finish stop event, then linger 30s on an open timer.
  writeFileSync(lingeringCli, [
    "console.log(JSON.stringify({ type: 'text', sessionID: 'ses_fast123', part: { text: 'Hızlı yanıt' } }));",
    "console.log(JSON.stringify({ type: 'step_finish', sessionID: 'ses_fast123', part: { reason: 'stop' } }));",
    'setTimeout(() => {}, 30000);',
  ].join('\n'));
  t.after(async () => { await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

  const route = { id: 'opencode-local', adapter: 'opencode', executable: lingeringCli, billing: 'free', enabled: true };
  const model = { id: 'opencode/test-free', efforts: [] };
  const task = { id: 'task-1', kind: 'text', mode: 'response', prompt: 'hi', workspace: root, timeoutSeconds: 0 };

  const started = Date.now();
  const handle = execute(route, model, task, 'python', () => {}, root);
  const outcome = await handle.done;
  const elapsed = Date.now() - started;

  assert.equal(outcome.error, undefined);
  assert.equal(outcome.result, 'Hızlı yanıt');
  assert.ok(elapsed < 7000, `Expected fast text postResultExitMs (~2.5s), took ${elapsed} ms`);
});

test('groupTasksByConversation groups active and finished multi-turn sessions chronologically', () => {
  const tasks = [
    { id: 't-single', conversationId: 't-single', state: 'succeeded', created: '2026-12-14T01:00:00Z', updated: '2026-12-14T01:00:10Z', modelId: 'm1' },
    { id: 't-done-2', conversationId: 'conv-done', state: 'succeeded', created: '2026-12-14T02:05:00Z', updated: '2026-12-14T02:05:20Z', modelId: 'm2' },
    { id: 't-done-1', conversationId: 'conv-done', state: 'succeeded', created: '2026-12-14T02:00:00Z', updated: '2026-12-14T02:00:15Z', modelId: 'm2' },
    { id: 't-live-1', conversationId: 'conv-live', state: 'succeeded', created: '2026-12-14T03:00:00Z', updated: '2026-12-14T03:00:10Z', modelId: 'm3' },
    { id: 't-live-2', conversationId: 'conv-live', state: 'running', created: '2026-12-14T03:02:00Z', updated: '2026-12-14T03:02:05Z', modelId: 'm3' },
  ];

  const groups = groupTasksByConversation(tasks);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups.map(g => g.conversationId), ['conv-live', 'conv-done', 't-single']);

  // Active session keeps its completed turn 1 AND running turn 2 together in chronological order.
  assert.equal(groups[0].hasActive, true);
  assert.equal(groups[0].activeCount, 1);
  assert.equal(groups[0].aggregateState, 'running');
  assert.equal(groups[0].turnCount, 2);
  assert.deepEqual(groups[0].turns.map(t => t.id), ['t-live-1', 't-live-2']);

  // Finished multi-turn session orders Turn 1 before Turn 2 even when input was newest-first.
  assert.equal(groups[1].hasActive, false);
  assert.equal(groups[1].aggregateState, 'succeeded');
  assert.equal(groups[1].turnCount, 2);
  assert.deepEqual(groups[1].turns.map(t => t.id), ['t-done-1', 't-done-2']);

  // Single-turn call stays unnested (turnCount === 1).
  assert.equal(groups[2].turnCount, 1);
  assert.equal(groups[2].hasActive, false);
});

test('Pool UI and Remote UI enforce disabled-route isolation and conversation grouping contracts', () => {
  const webApp = readFileSync(path.join(repoRoot, 'web', 'app.js'), 'utf8');
  const remoteApp = readFileSync(path.join(repoRoot, 'remote', 'public', 'app.js'), 'utf8');

  // activeRoutesForDisplay must unconditionally use visibleRoutes (never returning disabled routes).
  const activeFn = webApp.match(/const activeRoutesForDisplay = \(\) => \{[\s\S]*?\n\};/);
  assert.ok(activeFn, 'activeRoutesForDisplay exists');
  assert.doesNotMatch(activeFn[0], /showDisabledRoutes|settings\.config\.routes/);
  assert.match(activeFn[0], /visibleRoutes\(settings\.config\)/);

  // renderHidden must iterate over activeRoutesForDisplay(), not raw settings.config.routes.
  const hiddenFn = webApp.match(/function renderHidden\(\) \{[\s\S]*?\n  const viewMode/);
  assert.ok(hiddenFn, 'renderHidden exists');
  assert.match(hiddenFn[0], /for \(const route of activeRoutesForDisplay\(\)\)/);

  // Both Pool UI and Remote UI import and call groupTasksByConversation.
  assert.match(webApp, /groupTasksByConversation\(tasks\)/);
  assert.match(remoteApp, /groupTasksByConversation\(state\.tasks\)/);
});
