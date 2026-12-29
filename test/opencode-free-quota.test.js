// Free-tier quota of OpenCode, the measured quotas beside it (Go, OpenRouter) and the
// small fixes shipped with it (Kimi key names, Remote labels, Remote live writes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildArguments, quota } from '../src/adapters.js';
import { configSchema } from '../src/config.js';
import { Pool, withCooldowns } from '../src/pool.js';
import { Store } from '../src/store.js';
import { apiRouteQuota, kimiLoggedIn, opencodeFreeCooldown, opencodeFreeUsage, opencodeFreeUsageNote, opencodeFreeUsageQuery, opencodeGoRouteWindows, openrouterFreeWindows, parseOpenCodeGoUsage } from '../src/quotas.js';
import { rejectionReason } from '../src/routing.js';
import { shortWindowLabel } from '../remote/server.js';
import { RemoteStore } from '../remote/store.js';
import { accountQuotaState, formatCompactQuotaWindows, freeUsageInfo, modelIssueInfo, quotaApplies, quotaBasisLabel, quotaMatches, sortModels } from '../web/pool-state.js';
import { translateText } from '../web/i18n.js';

const python = process.platform === 'win32' ? 'python' : 'python3';
const temp = t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pool-oc-free-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  return dir;
};
const free = ['opencode/first-free', 'opencode/second-free'];
const noon = Date.parse('2026-12-29T12:00:00Z');

test('a free-tier rejection holds until the next 00:00 UTC, an ambiguous one only 15 minutes', () => {
  assert.equal(opencodeFreeCooldown(free, { now: noon }).resetsAt, '2026-12-30T00:00:00.000Z');
  assert.equal(opencodeFreeCooldown(free, { now: noon, definite: false }).resetsAt, '2026-12-29T12:15:00.000Z');
  assert.equal(opencodeFreeCooldown(free, { now: Date.parse('2026-12-31T23:55:00Z'), definite: false }).resetsAt, '2027-01-01T00:00:00.000Z');
  const live = { status: 'available', windows: [], informational: true };
  const held = withCooldowns(live, { windows: [opencodeFreeCooldown(free, { now: noon })] }, noon);
  assert.equal(held.windows.length, 1);
  assert.equal(held.status, 'available', 'other providers on the same connection stay usable');
  assert.equal(accountQuotaState(held.windows, noon), 'quota_partial');
  assert.equal(withCooldowns(live, held, Date.parse('2026-12-30T00:00:01Z')), live);
});

test('one rejection skips every free sibling, survives a refresh and is released by a successful run', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  const root = temp(t);
  const model = (id, order) => ({ id, alias: id, group: 'low', memberships: [{ group: 'low', order }], efforts: [], kinds: ['text'], billing: 'free' });
  const config = configSchema.parse({ python, categories: [{ id: 'low', name: 'low' }], routes: [
    { id: 'oc', adapter: 'opencode', executable: process.execPath, enabled: true, billing: 'free', models: [model(free[0], 0), model(free[1], 1), model('openrouter/other:free', 2)] },
  ] });
  const store = new Store(':memory:');
  const calls = [];
  let limited = true;
  let definite = true;
  const pool = new Pool(config, store, {
    directory: root,
    checkAuth: async () => {},
    quota: async route => ({ connection: route.id, status: 'available', windows: [], informational: true, observedAt: new Date().toISOString() }),
    execute: (_route, item) => {
      calls.push(item.id);
      return { cancel() {}, done: Promise.resolve(limited ? { error: 'QUOTA_EXHAUSTED', detail: 'limit', cooldown: opencodeFreeCooldown(item.id === free[0] ? free : [...free].reverse(), { definite }) } : { result: 'OK' }) };
    },
  });
  t.after(async () => { await pool.close(); store.close(); });
  const settle = async task => {
    for (let i = 0; i < 200 && !['failed', 'succeeded'].includes(pool.get(task.id).state); i++) await new Promise(resolve => setTimeout(resolve, 10));
    return pool.get(task.id).state;
  };
  const pick = () => pool.select({ kind: 'text', group: 'low', freeOnly: true }).selected.id;
  await pool.getQuota('oc', true);
  assert.equal(pick(), free[0]);
  assert.equal(await settle(await pool.submitLive({ kind: 'text', group: 'low', freeOnly: true, prompt: 'x', workspace: root, idempotencyKey: 'free-limit-1' })), 'failed');
  assert.deepEqual(calls, [free[0]]);
  assert.equal(pick(), 'openrouter/other:free');
  await pool.getQuota('oc', true);
  assert.equal(pick(), 'openrouter/other:free', 'a background refresh must not forget the limit');
  assert.throws(() => pool.select({ kind: 'text', routeId: 'oc', modelId: free[1] }), error => error.code === 'NO_ROUTE' && /yenilenene kadar/.test(error.message));
  limited = false;
  assert.equal(await settle(await pool.probeModel({ routeId: 'oc', modelId: free[1] })), 'succeeded', 'the owner can check for an early reset');
  assert.equal(pick(), free[0]);
  for (const firstDefinite of [true, false]) {
    const midnight = opencodeFreeCooldown(free).resetsAt;
    for (const [offset, id] of free.entries()) {
      definite = offset === 0 ? firstDefinite : !firstDefinite;
      limited = true;
      assert.equal(await settle(await pool.probeModel({ routeId: 'oc', modelId: id })), 'failed');
      t.mock.timers.setTime(Date.now() + 1000);
    }
    const saved = store.quota('oc');
    assert.equal(saved.windows.length, 1);
    assert.equal(saved.windows[0].resetsAt, midnight);
    assert.ok(saved.note.includes(midnight));
    assert.equal(pick(), 'openrouter/other:free');
    limited = false;
    assert.equal(await settle(await pool.probeModel({ routeId: 'oc', modelId: free[1] })), 'succeeded');
    assert.equal(store.quota('oc').windows.length, 0);
    assert.doesNotMatch(store.quota('oc').note || '', /doldu/);
  }
});

test('a free sibling without a suffix receives the same cooldown in routing, quota filters and cards', t => {
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  const route = { id: 'oc', adapter: 'opencode', enabled: true, billing: 'free' };
  const model = { id: 'opencode/new-sibling', enabled: true, kinds: ['text'] };
  const other = { id: 'opencode/zen-model', billing: 'subscription' };
  const snapshot = { status: 'available', scope: 'model', informational: true, windows: [opencodeFreeCooldown(free)] };
  assert.equal(rejectionReason({ ...model, billing: route.billing }, route, snapshot, { kind: 'text' }), 'QUOTA_COOLDOWN');
  assert.equal(modelIssueInfo(route, model, snapshot).state, 'quota_exhausted');
  assert.equal(quotaMatches(snapshot, model.id, 'quota_low', route, model), true);
  assert.equal(quotaMatches(snapshot, other.id, 'quota_low', route, other), false);
  assert.equal(formatCompactQuotaWindows(snapshot, model.id, noon, route.billing)[0].remaining, 0);
  assert.equal(formatCompactQuotaWindows(snapshot, other.id, noon, other.billing).length, 0);
  const entries = [{ route, model: other }, { route, model }];
  assert.equal(sortModels(entries, 'quota_desc', false, { quotas: { oc: snapshot } })[0].model.id, model.id);
});

test('requests of today are counted from the OpenCode database as an estimate, never as a percentage', () => {
  assert.match(opencodeFreeUsageQuery(noon), new RegExp(`time_created >= ${Date.parse('2026-12-29T00:00:00Z')} `));
  const usage = opencodeFreeUsage(JSON.stringify([{ model: 'first-free', requests: 12 }, { model: 'second-free', requests: 3 }, { model: 'paid', requests: 90 }]), free, noon);
  assert.equal(usage.requests, 15);
  assert.equal(usage.basis, 'estimated');
  assert.equal(opencodeFreeUsage('not json', free, noon), null);
  assert.equal(opencodeFreeUsage('[]', free, noon).requests, 0);
  assert.match(opencodeFreeUsageNote(usage), /≈15 istek \(tahmini\)/);
  const snapshot = { status: 'available', windows: [], informational: true, freeUsage: usage };
  assert.equal(freeUsageInfo(snapshot, free[0], noon).text, '≈15 istek');
  assert.equal(freeUsageInfo(snapshot, free[0], Date.parse('2026-12-30T00:00:01Z')).requests, 0, 'the count restarts with the day');
  assert.equal(freeUsageInfo(snapshot, 'opencode/paid', noon), null);
  assert.equal(translateText('≈15 istek', 'en'), '≈15 requests');
});

test('official Go usage is read as used share and never limits the free models beside it', () => {
  const windows = opencodeGoRouteWindows(parseOpenCodeGoUsage({ usage: {
    rolling: { status: 'ok', percent: 30, resetsAt: '2026-12-29T15:00:00.000Z' },
    weekly: { status: 'rate-limited', percent: 100, resetsAt: '2027-01-04T00:00:00.000Z' },
    monthly: { status: 'ok', percent: 50, resetsAt: '2027-01-01T00:00:00.000Z' },
  } }));
  assert.deepEqual(windows.map(w => [w.name, w.remainingPercent]), [['OpenCode Go:5h', 70], ['OpenCode Go:weekly', 0], ['OpenCode Go:monthly', 50]]);
  const snapshot = { status: 'available', scope: 'model', informational: true, windows };
  assert.deepEqual(formatCompactQuotaWindows(snapshot, 'opencode-go/any').map(w => [w.label, w.remaining]), [['5s', 70], ['7g', 0], ['30g', 50]]);
  const route = { enabled: true, billing: 'free' };
  assert.equal(modelIssueInfo(route, { id: 'opencode-go/any' }, snapshot).state, 'quota_exhausted');
  assert.equal(modelIssueInfo(route, { id: free[0] }, snapshot).state, 'healthy');
});

test('OpenRouter free allowance becomes a measured daily window for :free models only', () => {
  const windows = openrouterFreeWindows({ free_model_daily_requests: { limit: 50, remaining: 42, used: 8 } }, noon);
  assert.equal(windows[0].remainingPercent, 84);
  assert.equal(windows[0].resetsAt, '2026-12-30T00:00:00.000Z');
  const snapshot = { status: 'available', scope: 'model', windows };
  const [item] = formatCompactQuotaWindows(snapshot, 'openrouter/a/b:free', noon);
  assert.equal(item.compactLabel, 'Günlük');
  assert.equal(quotaBasisLabel(item.basis), 'Ölçülen');
  assert.deepEqual(formatCompactQuotaWindows(snapshot, 'openrouter/a/b', noon), []);
  assert.equal(quotaApplies(windows[0], 'a/b:free'), false);
  assert.equal(quotaApplies(windows[0], 'openrouter/a/b:free-preview'), false);
  assert.deepEqual(openrouterFreeWindows({ free_model_daily_requests: null }), []);
  assert.deepEqual(openrouterFreeWindows({ free_model_daily_requests: { limit: 0, remaining: 0 } }), []);
});

test('a custom OpenRouter API route measures the original provider model IDs', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: noon });
  t.mock.method(globalThis, 'fetch', async url => Response.json({
    data: url.endsWith('/key') ? { free_model_daily_requests: { limit: 50, remaining: 0 } } : {},
  }));
  const snapshot = { ...(await apiRouteQuota('https://openrouter.ai/api/v1', 'fixture')), observedAt: new Date().toISOString() };
  const route = { adapter: 'opencode', billing: 'paid_api', minRemainingPercent: 0 };
  const model = { enabled: true, billing: 'free', kinds: ['text'] };
  const request = { kind: 'text', routeId: 'custom', freeOnly: true };
  assert.equal(rejectionReason({ ...model, id: 'a/b:free' }, route, snapshot, request), 'QUOTA_RESERVE');
  assert.equal(rejectionReason({ ...model, id: 'a/b:free-preview' }, route, snapshot, request), null);
  assert.equal(rejectionReason({ ...model, id: 'a/b' }, route, snapshot, request), null);
});

test('a free OpenCode run names its session itself, so no second request is spent on a title', () => {
  const route = { id: 'oc', adapter: 'opencode', executable: process.execPath, billing: 'free', models: [] };
  const args = buildArguments(route, { id: free[0], billing: 'free' }, { kind: 'text', prompt: 'x' });
  assert.equal(args[args.indexOf('--title') + 1], 'CLI Agent Pool');
});

test('quota() shows today\'s requests on OpenCode 1 and names OpenCode 2 as unsupported', async t => {
  const root = temp(t);
  const cli = (name, lines) => {
    const file = path.join(root, `${name}.cjs`);
    writeFileSync(file, ['const args = process.argv.slice(2);', ...lines].join('\n'));
    chmodSync(file, 0o755);
    return file;
  };
  const one = cli('one', [
    'if (args[0] === "providers") console.log("0 credentials");',
    'else if (args[0] === "db") console.log(JSON.stringify([{ model: "first-free", requests: 7 }]));',
    'else process.exit(1);',
  ]);
  const two = cli('two', ['if (args[0] === "--version") console.log("2.6.7"); else { console.error("Unknown option"); process.exit(1); }']);
  const previous = [process.env.XDG_DATA_HOME, process.env.XDG_CONFIG_HOME];
  process.env.XDG_DATA_HOME = path.join(root, 'data');
  process.env.XDG_CONFIG_HOME = path.join(root, 'config');
  t.after(() => ['XDG_DATA_HOME', 'XDG_CONFIG_HOME'].forEach((key, i) => { if (previous[i] === undefined) delete process.env[key]; else process.env[key] = previous[i]; }));
  const read = executable => quota({ id: 'oc', adapter: 'opencode', executable, enabled: true, billing: 'free', models: [{ id: free[0], billing: 'free' }] }, root, python, root);
  const [first, second] = await Promise.all([read(one), read(two)]);
  assert.equal(first.status, 'available');
  assert.equal(first.freeUsage.requests, 7);
  assert.match(first.note, /≈7 istek/);
  assert.equal(second.status, 'error');
  assert.match(second.note, /OpenCode 2 henüz desteklenmiyor/);
});

test('a Kimi credential name containing Z is found', t => {
  const home = temp(t);
  mkdirSync(path.join(home, '.kimi-code', 'credentials'), { recursive: true });
  writeFileSync(path.join(home, '.kimi-code', 'config.toml'), '[providers."managed:kimi-code".oauth]\nstorage = "file"\nkey = "oauth/aZb"\n\n[other]\nx = 1\n');
  writeFileSync(path.join(home, '.kimi-code', 'credentials', 'aZb.json'), '{"access_token":"fixture"}');
  assert.equal(kimiLoggedIn(home), true);
});

test('Remote labels quota windows by their real period', () => {
  const labels = ['five_hour', 'seven_day', 'thirty_day', 'weekly', 'monthly', 'primary', 'secondary', 'Gemini Models:weekly'].map(name => shortWindowLabel({ name }));
  assert.deepEqual(labels, ['5s', '7g', '30g', '7g', '30g', 'Kısa', '7g', '7g']);
  assert.equal(shortWindowLabel({ name: 'x', cooldown: true, shortName: 'Ücretsiz' }), 'Ücretsiz');
  assert.equal(shortWindowLabel({ name: 'limit_0' }), 'limit_0');
});

test('Remote joins live task updates into one write and stores the final state at once', t => {
  const dir = temp(t);
  const store = new RemoteStore(dir);
  const chat = store.createChat({ title: 'fixture' });
  store.appendMessage(chat.id, { role: 'assistant', taskId: 'task', state: 'queued' });
  const write = store.writeState.bind(store);
  let writes = 0;
  store.writeState = (...args) => { writes++; return write(...args); };
  for (let i = 0; i < 20; i++) store.updateTaskMessage(chat.id, 'task', { state: 'running', result: `part ${i}` });
  assert.equal(writes, 0);
  store.flush();
  assert.equal(writes, 1);
  const saved = () => {
    const reopened = new RemoteStore(dir);
    try { return reopened.getChat(chat.id).messages[0]; } finally { reopened.close(); }
  };
  assert.equal(saved().result, 'part 19');
  store.updateTaskMessage(chat.id, 'task', { state: 'succeeded', result: 'done' });
  assert.equal(writes, 2);
  assert.equal(saved().result, 'done');
  store.flush();
  assert.equal(writes, 2, 'nothing is left to write');
  store.close();
});
