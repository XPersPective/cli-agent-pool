import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ChatDrafts } from '../remote/public/chat-drafts.js';
import { acquireRemoteOwner, remoteEndpoint, saveRemoteEndpoint } from '../src/remote-endpoint.js';
import { configSchema } from '../src/config.js';
import { Pool } from '../src/pool.js';
import { Store } from '../src/store.js';
import { poolTools, invokeTool } from '../src/server.js';
import { compactCatalog, quotaOverview } from '../src/catalog.js';
import { activeQuotaWindows, effectiveQuotaStatus, quotaApplies, modelIssueInfo, quotaMatches, formatCompactQuotaWindows, quotaLevel, quotaDisplayPercent } from '../web/pool-state.js';
import { RemoteStore } from '../remote/store.js';
import { createRemoteServer } from '../remote/server.js';
import { opencodeFreeCooldown, mergeCooldownWindows, openrouterFreeWindows, parseOpenCodeGoUsage } from '../src/quotas.js';
import { rpcRequest } from '../src/rpc.js';
import { Readable } from 'node:stream';
import { resetUpdateCache, checkUpdateStatus, ensureRemoteDaemon } from '../src/daemon.js';
const tmp = (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cap-audit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return dir;
};
const model = (id, billing = 'free') => ({
  id,
  alias: id,
  group: 'low',
  memberships: [{ group: 'low' }],
  billing,
  kinds: ['text'],
});
const target = 'opencode/a-free';
const route = (models = [model(target)]) => ({
  id: 'demo',
  enabled: true,
  executable: process.execPath,
  adapter: 'opencode',
  billing: 'free',
  models,
});
const config = (r) => configSchema.parse({ categories: [{ id: 'low', name: 'Test' }], routes: [r] });
const now = () => new Date().toISOString();
const snap = (windows = [], extra = {}) => ({
  connection: 'demo',
  status: 'available',
  observedAt: now(),
  scope: 'model',
  windows,
  ...extra,
});
function setup(t, r = route(), deps = {}) {
  const directory = tmp(t),
    store = new Store(':memory:');
  const pool = new Pool(config(r), store, {
    directory,
    quota: async () => snap(),
    checkAuth: async () => {},
    execute: () => ({ done: Promise.resolve({ result: 'OK' }), cancel() {} }),
    ...deps,
  });
  t.after(async () => {
    await pool.close();
    store.close();
  });
  return { pool, store, directory };
}
const pick = { kind: 'text', routeId: 'demo' };
test('K01 • paid_api model requires a paid route even when pinned', (t) => {
  const r = route([model('example/metered', 'paid_api')]);
  if (!configSchema.safeParse({ categories: [{ id: 'low', name: 'Test' }], routes: [r] }).success) return;
  const { pool } = setup(t, r);
  assert.throws(
    () => pool.select({ ...pick, modelId: r.models[0].id }),
    (e) => ['NO_ROUTE', 'PAID_ROUTE_DENIED', 'BILLING_UNCONFIRMED'].includes(e.code),
  );
});
test('K02 • live quota request consults quota reader after a recent sample', async (t) => {
  let reads = 0;
  const { pool, store } = setup(t, route(), {
    quota: async () => {
      reads++;
      return snap();
    },
  });
  store.saveQuota('demo', snap());
  await invokeTool(poolTools(pool), 'pool_get_quotas', { routeId: 'demo' });
  assert.equal(reads, 1);
});
test('K03 • an unsupported OpenCode version is excluded from automatic selection', (t) => {
  const { pool, store } = setup(t);
  store.saveQuota(
    'demo',
    snap([], {
      status: 'error',
      source: 'opencode',
      unsupportedMajor: 2,
      note: 'OpenCode 2 henüz desteklenmiyor; havuz görevleri için OpenCode 1.x kurun.',
    }),
  );
  assert.throws(
    () => pool.select({ kind: 'text', group: 'low' }),
    (e) => ['NO_ROUTE', 'UNSUPPORTED_VERSION'].includes(e.code),
  );
});
test('K04 • a definite rejection extends an existing ambiguous wait', () => {
  const noon = Date.parse('2026-12-29T12:00Z');
  const brief = opencodeFreeCooldown([target], { definite: false, now: noon });
  const long = opencodeFreeCooldown([target], { definite: true, now: noon + 1000 });
  const windows = mergeCooldownWindows([brief], [long], noon + 2000);
  assert.equal(windows[0].resetsAt, long.resetsAt);
});
test('K05 • successful owner probe clears obsolete exhaustion notice', async (t) => {
  const { pool, store } = setup(t);
  const win = opencodeFreeCooldown([target]);
  store.saveQuota('demo', snap([win], { source: 'cli-run-rejection', note: win.name + ' doldu' }));
  const task = await pool.probeModel({ routeId: 'demo', modelId: target });
  for (let i = 0; i < 200 && pool.get(task.id).state !== 'succeeded'; i++)
    await new Promise((res) => setTimeout(res, 10));
  assert.equal(pool.get(task.id).state, 'succeeded');
  const q = store.quota('demo');
  assert.equal(q.windows.length, 0);
  assert.doesNotMatch(q.note || '', /doldu/);
});
test('K06 • adding a sibling during a shared wait does not remove the wait', (t) => {
  const { pool, store } = setup(t);
  store.saveQuota('demo', snap([opencodeFreeCooldown([target])]));
  pool.config = config(route([model(target), model('opencode/b-free'), model('opencode/added')]));
  for (const id of ['opencode/b-free', 'opencode/added']) {
    assert.throws(() => pool.select({ ...pick, modelId: id }), { code: 'NO_ROUTE' });
    assert.ok(quotaOverview(pool, { includeWindows: true }).connections[0].windows[0].models.includes(id));
  }
});
test('K07 • OpenRouter daily quota applies only to relevant provider and :free suffix', () => {
  const [w] = openrouterFreeWindows({ free_model_daily_requests: { remaining: 0, limit: 50 } });
  assert.equal(quotaApplies(w, 'openrouter/provider/x:free'), true);
  assert.deepEqual(
    ['another/x:free', 'openrouter/provider/x:free-preview', 'openrouter/provider/x:free-high'].map((id) => quotaApplies(w, id)),
    [false, false, false],
  );
});
test('K08 • unmatched shared Gemini window never becomes a general Argon window', (t) => {
  const id = 'gemini-4-argon',
    { pool, store } = setup(t, { ...route([model(id)]), adapter: 'agy' });
  store.saveQuota('demo', snap([{ name: 'Gemini Models', remainingPercent: 0, models: ['gemini'] }]));
  const windows = quotaOverview(pool, { includeWindows: true }).connections[0].windows;
  assert.equal(
    windows.some((w) => quotaApplies(w, id)),
    false,
  );
});
test('K09 • expired zero-percent window agrees between selection and the panel', (t) => {
  const { pool, store } = setup(t);
  const q = snap([
    { name: 'daily', remainingPercent: 0, resetsAt: new Date(Date.now() - 2000).toISOString(), models: [target] },
  ]);
  store.saveQuota('demo', q);
  assert.equal(pool.select(pick).selected.id, target);
  assert.notEqual(compactCatalog(pool, { view: 'models' }).models[0].quota.status, 'rate_limited');
  assert.notEqual(modelIssueInfo(route(), model(target), q).state, 'quota_exhausted');
});
test('K09 • the exact account reset boundary stops reporting an exhausted balance', () => {
  const reset = Date.UTC(2030, 2, 10);
  const q = snap([{ name: 'daily', remainingPercent: 0, resetsAt: new Date(reset).toISOString() }],
    { status: 'rate_limited', scope: 'account' });
  assert.equal(effectiveQuotaStatus(q, reset - 1000), 'rate_limited');
  assert.equal(activeQuotaWindows(q.windows, reset - 1000).length, 1);
  for (const now of [reset, reset + 1000]) {
    assert.equal(effectiveQuotaStatus(q, now), 'unknown');
    assert.deepEqual(activeQuotaWindows(q.windows, now), []);
  }
  assert.equal(effectiveQuotaStatus({ ...q, windows: [] }, reset + 1000), 'rate_limited');
});
test('K10 • a sub-one-percent positive quota is not shown as an empty bucket', () => {
  const q = snap([{ name: 'seven_day', remainingPercent: 0.4 }]);
  assert.equal(modelIssueInfo(route(), model(target), q).state, 'healthy');
  const [w] = formatCompactQuotaWindows(q, target);
  assert.notEqual(w.remaining, 0);
});
test('K11 • a null balance is not a measured zero', () => {
  const items = parseOpenCodeGoUsage({ weekly: { limit: 100, remaining: null } });
  assert.equal(items.length, 0);
});
test('U05 • Ready (known quota) requires a known quota', () => {
  assert.equal(quotaMatches(snap([], { informational: true }), target, 'healthy', route(), model(target)), false);
});
test('K12 • hidden individual IDs stay out of both the cached and live responses', async (t) => {
  const other = 'opencode/other-free';
  const sample = snap([opencodeFreeCooldown([target, other])], {
    freeUsage: { models: [target, other], requests: 2 },
    modelId: other,
    note: other,
  });
  const { pool, store } = setup(t, route([model(target), { ...model(other), memberships: [] }]), {
    quota: async () => sample,
  });
  store.saveQuota('demo', sample);
  assert.equal(pool.pooledModels().length, 1);
  const q = quotaOverview(pool, { includeWindows: true });
  assert.equal(JSON.stringify(q).includes(other), false);
  const live = await invokeTool(poolTools(pool), 'pool_get_quotas', { routeId: 'demo' });
  assert.equal(JSON.stringify(live).includes(other), false);
  assert.deepEqual(live.freeUsage.models, [target]);
  assert.deepEqual(live.windows[0].models, [target]);
  assert.ok(store.quota('demo').windows[0].models.includes(other));
});
test('R01 • after an interrupted message commit retry reconnects the original task', async (t) => {
  const directory = tmp(t);
  let store = new RemoteStore(directory),
    chat = store.createChat({});
  const task = { id: '11111111-1111-4111-8111-111111111111', routeId: 'demo', modelId: target, state: 'queued' };
  let submits = 0,
    acceptedKey;
  const bridge = {
    getConfig: () => ({ workspaceRoots: [] }),
    connections: async () => [],
    submit: async (req) => {
      submits++;
      acceptedKey = req.idempotencyKey;
      return task;
    },
    findTask: async (key) => {
      assert.equal(key, acceptedKey);
      return task;
    },
    task: async () => task,
  };
  const start = async (s) => {
    const remote = createRemoteServer({
      directory,
      store: s,
      host: '127.0.0.1',
      port: 0,
      poolBridge: bridge,
      detectTailscale: () => null,
      detectTailscaleHttps: () => null,
    });
    const info = await remote.listen();
    const url = new URL(info.localUrl),
      origin = url.origin;
    const resp = await fetch(origin + '/r/redeem', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ code: url.searchParams.get('pair') }),
    });
    assert.equal(resp.status, 200);
    const cookie = resp.headers.get('set-cookie').split(';')[0];
    const send = (prompt = 'fixture') =>
      fetch(origin + '/r/chats/' + chat.id + '/send', {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, idempotencyKey: 'audit-retry-01' }),
      });
    return { remote, send };
  };
  const first = await start(store);
  const original = store.writeState.bind(store);
  store.writeState = (state = store.state) => {
    if (state.chats.some((c) => c.id === chat.id && c.messages.length)) throw new Error('mock interrupted write');
    return original(state);
  };
  try {
    assert.equal((await first.send()).ok, false);
    assert.equal(submits, 1);
    assert.equal(store.getChat(chat.id).messages.length, 0);
  } finally {
    await first.remote.close();
  }
  store = new RemoteStore(directory);
  assert.equal(store.getChat(chat.id).messages.length, 0);
  assert.equal(store.pendingTurn(chat.id).key, acceptedKey);
  const next = await start(store);
  try {
    const res = await next.send(),
      data = await res.json();
    assert.equal(data.task?.id, task.id, 'retry HTTP ' + res.status + ' ' + (data.error?.code || ''));
    assert.equal((await next.send()).ok, true);
    assert.equal((await next.send('changed')).ok, false);
    assert.equal(submits, 1);
    assert.equal(store.getChat(chat.id).messages.length, 2);
    const verifyStore = new RemoteStore(directory);
    try {
      assert.equal(verifyStore.getChat(chat.id).messages.length, 2);
    } finally {
      verifyStore.close();
    }
    assert.ok(!store.pendingTurn(chat.id));
  } finally {
    await next.remote.close();
  }
});
test('R02 • flush retries a failed scheduled live write', async (t) => {
  const dir = tmp(t),
    s = new RemoteStore(dir),
    chat = s.createChat({});
  s.appendMessage(chat.id, { role: 'assistant', taskId: 'fixture', state: 'queued' });
  const orig = s.writeState.bind(s);
  const failed = new Promise((resolve) => {
    s.writeState = () => {
      resolve();
      throw new Error('temporary I/O fault');
    };
  });
  s.scheduleWrite(10);
  s.updateTaskMessage(chat.id, 'fixture', { state: 'running' });
  let timer;
  try {
    await Promise.race([
      failed,
      new Promise((_, reject) => (timer = setTimeout(() => reject(new Error('write not attempted')), 2000))),
    ]);
  } finally {
    clearTimeout(timer);
  }
  s.writeState = orig;
  s.flush();
  s.close();
  const reopened = new RemoteStore(dir);
  try {
    assert.equal(reopened.getChat(chat.id).messages[0].state, 'running');
  } finally {
    reopened.close();
  }
});

test('C01 • stdin RPC recognizes the task recovery and follow-up names', async () => {
  const rejected = [];
  for (const tool of ['pool_find_task', 'pool_follow_up']) {
    const args = {
      idempotencyKey: 'audit-lookup',
      ...(tool === 'pool_follow_up'
        ? {
            prompt: 'fixture',
            clientLabel: 'demo',
            submitterDescription: 'test',
            taskId: '11111111-1111-4111-8111-111111111111',
          }
        : {}),
    };
    try {
      await rpcRequest(Readable.from([JSON.stringify({ tool, arguments: args })]));
    } catch (e) {
      rejected.push([tool, e.code]);
    }
  }
  assert.deepEqual(rejected, []);
});
test('C02 • an offline release check does not present the installed version as verified latest', async () => {
  resetUpdateCache();
  const check = (fetchImpl) => checkUpdateStatus({ installedRoot: process.cwd(), force: true, fetchImpl });
  try {
    for (const fail of [
      async () => {
        throw new Error('offline fixture');
      },
      async () => ({ ok: false, status: 429 }),
      async () => ({ ok: true, json: async () => [] }),
    ]) {
      assert.equal(
        (await check(async () => ({ ok: true, json: async () => [{ name: 'v99.0.0' }] }))).latestVersion,
        '99.0.0',
      );
      const v = await check(fail);
      assert.equal(v.remoteChecked, false);
      assert.ok(v.lastSuccessfulCheckAt);
      assert.equal(v.checkFailed, true);
      assert.ok(!v.latestVersion);
      assert.ok(!v.latestTag);
    }
  } finally {
    resetUpdateCache();
  }
});
test('CONTROL • freeOnly rejects paid routes, including when pinned', (t) => {
  const { pool } = setup(t, {
    ...route([model('fixture/paid', 'paid_api')]),
    billing: 'paid_api',
    autoSelect: true,
  });
  assert.throws(() => pool.select({ ...pick, freeOnly: true }), { code: 'NO_ROUTE' });
});
test('CONTROL • concurrent identical submissions result in one task ID', async (t) => {
  const { pool, directory } = setup(t);
  const req = { kind: 'text', prompt: 'fixture', workspace: directory, idempotencyKey: 'audit-duplicate' };
  const [a, b] = await Promise.all([pool.submitLive(req), pool.submitLive(req)]);
  assert.equal(a.id, b.id);
});

test('C03 • remember host, port and explicit stop without storing connection details', (t) => {
  const dir = tmp(t);
  assert.deepEqual(remoteEndpoint(dir), { host: '127.0.0.1', port: 43128, enabled: true });
  const chosen = { host: 'tailscale', port: 43112, enabled: false };
  saveRemoteEndpoint(dir, { ...chosen, localUrl: 'omit' });
  assert.deepEqual(remoteEndpoint(dir), chosen);
  assert.deepEqual(remoteEndpoint(dir, { enabled: true }), { ...chosen, enabled: true });
  for (const port of [0, -1, 65536, 12.1, NaN])
    assert.throws(() => remoteEndpoint(dir, { port }), { code: 'INVALID_REQUEST' });
  assert.throws(() => remoteEndpoint(dir, { host: '0.0.0.0' }), { code: 'INVALID_REQUEST' });
  assert.equal(remoteEndpoint(dir, { port: 0 }, true).port, 0);
});
test('R03 • a late file read belongs to the original chat', () => {
  const drafts = new ChatDrafts();
  const first = drafts.forChat('first');
  drafts.edit('first', 'A');
  assert.equal(drafts.forChat('second').text, '');
  first.attachments.push({ name: 'a' });
  assert.deepEqual(drafts.forChat('second').attachments, []);
  assert.equal(drafts.forChat('first').text, 'A');
  assert.equal(drafts.forChat('first').attachments.length, 1);
});
test('R04 • completing a send preserves the next edit and a later file with the same name', () => {
  const drafts = new ChatDrafts();
  drafts.edit(null, 'A');
  const original = drafts.forChat(null);
  original.attachments.push({ name: 'a' });
  const sent = drafts.snapshot(null);
  drafts.adopt('first');
  drafts.edit('first', 'B');
  drafts.edit('first', 'A');
  const later = { name: 'a' };
  original.attachments.push(later);
  drafts.acknowledge(sent);
  assert.equal(drafts.forChat('first').text, 'A');
  assert.deepEqual(original.attachments, [later]);
  assert.equal(original.attachments[0], later);
  drafts.acknowledge(drafts.snapshot('first'));
  assert.equal(drafts.busy(), false);
});
test('R05 • a pending file read and attachment in an inactive chat prevent automatic reload', () => {
  const drafts = new ChatDrafts();
  const a = drafts.forChat('a');
  a.reading++;
  assert.equal(drafts.busy(), true);
  a.reading--;
  a.attachments.push({ name: 'a' });
  drafts.forChat('b');
  assert.equal(drafts.busy(), true);
  drafts.discard('a');
  assert.equal(drafts.busy(), false);
});
test('D03 • displayed quota never crosses the thresholds for its status', () => {
  for (const v of [0, 0.4, 19.9, 20, 49.9, 50, 100])
    assert.equal(quotaLevel(quotaDisplayPercent(v)), quotaLevel(v));
});

test('C03 • Remote allows one writer per directory and releases the lock on close', (t) => {
  const directory = tmp(t);
  const first = acquireRemoteOwner(directory);
  try {
    assert.throws(() => acquireRemoteOwner(directory), { code: 'REMOTE_ENDPOINT_CONFLICT' });
  } finally {
    first.close();
  }
  acquireRemoteOwner(directory).close();
});

test('C03 • background startup honors a previous stop and local-only mode ignores an available VPN', async (t) => {
  const directory = tmp(t);
  saveRemoteEndpoint(directory, { host: 'tailscale', port: 43113, enabled: false });
  const info = await ensureRemoteDaemon(directory, { background: true });
  assert.equal(info.started, false);
  assert.equal(info.disabled, true);
  let probes = 0;
  const remote = createRemoteServer({
    directory, port: 0, host: '127.0.0.1',
    detectTailscale: () => { probes++; return '127.0.0.2'; },
    detectTailscaleHttps: () => { probes++; return null; },
  });
  try {
    const status = await remote.listen();
    await remote.syncTailscaleListener(true);
    assert.equal(probes, 0);
    assert.deepEqual(status.bindTargets, ['127.0.0.1']);
    assert.equal(status.tailscaleUrl, null);
    const url = new URL(status.localUrl);
    assert.equal((await fetch(new URL('/chat-drafts.js', url))).status, 401);
    const auth = await fetch(new URL('/r/redeem', url), {
      method: 'POST',
      headers: { origin: url.origin, 'content-type': 'application/json' },
      body: JSON.stringify({ code: url.searchParams.get('pair') }),
    });
    assert.equal(auth.status, 200);
    const cookie = auth.headers.get('set-cookie').split(';')[0];
    const module = await fetch(new URL('/chat-drafts.js', url), { headers: { cookie } });
    assert.equal(module.status, 200);
    assert.match(await module.text(), /export class ChatDrafts/);
  } finally {
    await remote.close();
  }
});
