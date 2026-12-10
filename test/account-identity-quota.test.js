// 2.39.0: account identity, Google verification, model-quota mapping, provider cooldowns,
// catalog discovery and compact account cards. Fixtures only; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { configSchema, migrateConfig, configView } from '../src/config.js';
import { quota, parseAgyUsageResult, mergeCatalogModels } from '../src/adapters.js';
import { extractGoogleVerificationUrl, parseProviderQuotaRejection, parseResetDurationMs, mergeCooldownWindows } from '../src/quotas.js';
import { Pool, withCooldowns } from '../src/pool.js';
import { Store } from '../src/store.js';
import { rejectionReason } from '../src/routing.js';
import { compactModel, quotaOverview } from '../src/catalog.js';
import { stripEmails } from '../src/http-api.js';
import { serviceHelp } from '../src/service-help.js';
import { startBackgroundMaintenance } from '../src/background.js';
import { profileDirectory } from '../src/profiles.js';
import {
  accountLabel, cleanRouteLabel, validateGoogleVerificationUrl, quotaWindows, matchingQuotaWindows,
  modelIssueInfo, formatResetPhrase, formatObservedAgo, formatAccountCompactBars, toolGroupsForRoutes,
} from '../web/pool-state.js';

const python = process.platform === 'win32' ? 'python' : 'python3';
const temp = t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pool-identity-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return dir;
};
const VERIFY = 'https://accounts.google.com/v3/signin/continue?plt=fixture-state&flowName=Verify';
const ELIGIBILITY = `Eligibility check failed: Your current account is not eligible for Antigravity. Verify your account to continue. ${VERIFY}`;

test('account label is the real identity everywhere and never a profile number', () => {
  assert.equal(accountLabel({ id: 'agy-acc3', adapter: 'agy', profile: 'acc1' }), 'Antigravity — giriş yapılmamış hesap');
  assert.equal(accountLabel({ id: 'agy-acc3', adapter: 'agy', profile: 'acc1' }, 'owner@example.com'), 'owner@example.com');
  assert.equal(accountLabel({ id: 'agy-acc3', adapter: 'agy', profile: 'acc1', email: 'saved@example.com' }), 'saved@example.com');
  assert.equal(accountLabel({ id: 'agy-acc3', adapter: 'agy', label: 'Ekip hesabı', email: 'saved@example.com' }, 'live@example.com'), 'Ekip hesabı');
  assert.equal(accountLabel({ id: 'codex-acc2', adapter: 'codex', profile: 'acc2' }, 'not-an-email'), 'Codex — giriş yapılmamış hesap');
  assert.equal(cleanRouteLabel({ id: 'deepseek-api', adapter: 'opencode', api: { baseUrl: 'https://api.example.com' } }), 'deepseek-api · API');
  const groups = toolGroupsForRoutes([
    { id: 'agy-acc5', adapter: 'agy', profile: 'acc5' },
    { id: 'agy-acc8', adapter: 'agy', profile: 'acc8', email: 'b@example.com' },
    { id: 'agy-local', adapter: 'agy' },
  ], { 'agy-local': 'a@example.com' });
  const labels = groups[0].routes.map(route => route.subscriptionLabel);
  assert.deepEqual(labels, ['a@example.com', 'b@example.com', 'Antigravity — giriş yapılmamış hesap']);
  assert.ok(labels.every(label => !/Abonelik #|acc\d/.test(label)));
});

test('route e-mail and label persist in the schema; invalid identities are migrated away', () => {
  const base = { routes: [{ id: 'agy-acc1', adapter: 'agy', executable: process.execPath, billing: 'subscription', profile: 'acc1', email: ' user@example.com ', label: '  ', models: [] }] };
  const parsed = configSchema.parse(migrateConfig(base));
  assert.equal(parsed.routes[0].email, 'user@example.com');
  assert.equal(parsed.routes[0].label, undefined);
  const broken = configSchema.parse(migrateConfig({ routes: [{ ...base.routes[0], email: 'acc1' }] }));
  assert.equal(broken.routes[0].email, undefined);
  assert.throws(() => configSchema.parse({ routes: [{ ...base.routes[0], email: 'not mail' }] }));
});

test('the serving pool writes a learned e-mail into config.json once; others never write', async t => {
  const dir = temp(t);
  const config = configSchema.parse({ routes: [{ id: 'agy-acc1', adapter: 'agy', executable: process.execPath, billing: 'subscription', profile: 'acc1', enabled: true, models: [] }] });
  writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2));
  const store = new Store(':memory:');
  const reader = async route => ({ connection: route.id, status: 'available', windows: [], email: 'user@example.com', observedAt: new Date().toISOString() });
  const passive = new Pool(structuredClone(config), store, { directory: dir, quota: reader });
  const pool = new Pool(structuredClone(config), store, { directory: dir, quota: reader, persistIdentity: true });
  t.after(async () => { await passive.close(); await pool.close(); store.close(); });
  await passive.getQuota('agy-acc1', true);
  assert.equal(configView(dir).config.routes[0].email, undefined);
  await pool.getQuota('agy-acc1', true);
  assert.equal(configView(dir).config.routes[0].email, 'user@example.com');
  assert.equal(pool.accountLabel('agy-acc1'), 'user@example.com');
  const revision = configView(dir).revision;
  await pool.getQuota('agy-acc1', true);
  assert.equal(configView(dir).revision, revision, 'unchanged e-mail does not rewrite the file');
});

test('Google verification URLs are accepted only as https on accounts.google.com', () => {
  assert.equal(validateGoogleVerificationUrl(VERIFY), VERIFY);
  for (const bad of ['http://accounts.google.com/x', 'https://accounts.google.com.evil.example/x', 'https://evil.example/?u=https://accounts.google.com/',
    'https://user@accounts.google.com/x', 'https://accounts.google.com:8443/x', 'javascript:alert(1)', 'https://accounts.google.com/a b']) {
    assert.equal(validateGoogleVerificationUrl(bad), '', bad);
  }
  // agy prints JSON whose string escapes "&" as a backslash-u0026 sequence.
  const escaped = `{"status":"ERROR","error":"${ELIGIBILITY.replace('&flowName', '\\u0026flowName')}"}`;
  assert.equal(extractGoogleVerificationUrl(escaped), VERIFY);
  assert.equal(extractGoogleVerificationUrl('Verify at https://accounts.google.com.evil.example/x'), '');
});

test('agy /usage eligibility error becomes verification_required instead of an available Cloud Code quota', async t => {
  const dir = temp(t);
  const route = { id: 'agy-acc1', adapter: 'agy', profile: 'acc1', billing: 'subscription', enabled: true, executable: path.join(dir, 'agy.cjs') };
  const tokenDir = path.join(profileDirectory(route, dir), '.gemini', 'antigravity-cli');
  mkdirSync(tokenDir, { recursive: true });
  writeFileSync(path.join(tokenDir, 'antigravity-oauth-token'), JSON.stringify({ access_token: 'fixture-token', expiry: Date.now() + 3_600_000 }));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const target = String(url);
    const body = target.includes('loadCodeAssist') ? { cloudaicompanionProject: 'fixture-project', currentTier: { id: 'free-tier' } }
      : target.includes('fetchAvailableModels') ? { models: { 'gemini-4-hydrogen-sonar': { quotaInfo: { remainingFraction: 0.8 } }, 'claude-opus-5-5-low': { quotaInfo: { remainingFraction: 0.5 } } } }
        : null;
    return new Response(body ? JSON.stringify(body) : 'not found', { status: body ? 200 : 404 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  writeFileSync(route.executable, `if (process.argv.includes('/usage')) { console.log(JSON.stringify({ status: 'ERROR', error: ${JSON.stringify(ELIGIBILITY)} })); process.exitCode = 1; }`);
  const blocked = await quota(route, dir, python, dir);
  assert.equal(blocked.status, 'verification_required');
  assert.equal(blocked.verificationUrl, VERIFY);
  assert.deepEqual(blocked.windows, []);
  assert.equal(modelIssueInfo(route, null, blocked).badge, 'Google hesap doğrulaması gerekli');
  assert.notEqual(modelIssueInfo(route, null, blocked).badge, modelIssueInfo(route, null, { status: 'auth_required' }).badge);

  // Without /usage windows, Cloud Code's internal per-model IDs still map to the CLI model IDs.
  writeFileSync(route.executable, `if (process.argv.includes('/usage')) { console.log('{}'); process.exitCode = 1; }`);
  const cloudOnly = await quota(route, dir, python, dir);
  assert.equal(cloudOnly.status, 'available');
  assert.deepEqual(quotaWindows(cloudOnly, 'gemini-4-hydrogen').map(window => window.remaining), [80]);
  assert.deepEqual(quotaWindows(cloudOnly, 'claude-opus-5-5-high').map(window => window.remaining), [50]);
  assert.deepEqual(quotaWindows(cloudOnly, 'gemini-4-neon'), []);
});

test('parseAgyUsageResult keeps a normal usage report and ignores unrelated failures', () => {
  const report = { command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ window: '5h', remaining_fraction: 0.96 }] }] } } };
  assert.equal(parseAgyUsageResult({ code: 0, output: JSON.stringify(report) }).windows[0].remainingPercent, 96);
  assert.deepEqual(parseAgyUsageResult({ code: 1, output: 'boom' }), { verificationRequired: false, windows: [] });
  assert.equal(parseAgyUsageResult({ code: 1, output: '', stderr: ELIGIBILITY }).verificationRequired, true);
});

test('model quota mapping strips effort, prefers exact/group windows and maps internal IDs at a dash boundary', () => {
  const snapshot = { scope: 'model', windows: [
    { name: 'gemini-4-hydrogen-sonar', remainingPercent: 70, models: ['gemini-4-hydrogen-sonar'] },
    { name: 'gemini-4-neon', remainingPercent: 40, models: ['gemini-4-neon'] },
    { name: 'gemini-4-neon-lite', remainingPercent: 10, models: ['gemini-4-neon-lite'] },
    { name: 'claude-opus-5-5', remainingPercent: 55, models: ['claude-opus-5-5'] },
  ] };
  assert.deepEqual(quotaWindows(snapshot, 'gemini-4-hydrogen').map(w => w.remaining), [70]);
  assert.deepEqual(quotaWindows(snapshot, 'gemini-4-neon-xhigh').map(w => w.remaining), [40], 'exact beats prefix');
  assert.deepEqual(quotaWindows(snapshot, 'claude-opus-5-5-max').map(w => w.remaining), [55]);
  const grouped = { scope: 'model', windows: [
    { name: 'Gemini Models:5h', remainingPercent: 96, windowMinutes: 300, models: ['gemini-flash', 'gemini-pro', 'hydrogen', 'neon'] },
    { name: 'Gemini 4 Argon:weekly', remainingPercent: 30, windowMinutes: 10080, models: ['gemini-4-argon'] },
    { name: 'gemini-4-hydrogen-sonar', remainingPercent: 5, models: ['gemini-4-hydrogen-sonar'] },
  ] };
  assert.deepEqual(matchingQuotaWindows(grouped, 'gemini-4-hydrogen').map(w => w.name), ['Gemini Models:5h'], 'group windows keep priority');
  assert.deepEqual(matchingQuotaWindows(grouped, 'gemini-4-argon-low').map(w => w.name), ['Gemini 4 Argon:weekly']);
});

test('third-party, 5-hour third-party and individual rejections become family cooldown windows', () => {
  const now = Date.parse('2026-12-10T08:00:00Z');
  assert.equal(parseResetDurationMs('Resets in 161h30m53s'), (161 * 3600 + 30 * 60 + 53) * 1000);
  const weekly = parseProviderQuotaRejection('RESOURCE_EXHAUSTED (429): Third-party quota reached for this account. Resets in 161h30m53s', 'claude-opus-5-5-high', now);
  assert.equal(weekly.cooldownKind, 'third_party');
  assert.equal(weekly.remainingPercent, 0);
  assert.equal(weekly.resetsAt, new Date(now + (161 * 3600 + 30 * 60 + 53) * 1000).toISOString());
  assert.deepEqual(weekly.models, ['claude', 'gpt', 'opus', 'sonnet', 'haiku', 'fable']);
  const fiveHour = parseProviderQuotaRejection('5-hour third-party usage limit reached. Resets in 1h14m55s', 'gpt-oss-120b', now);
  assert.equal(fiveHour.cooldownKind, 'third_party_5h');
  assert.equal(fiveHour.resetsAt, new Date(now + 4495_000).toISOString());
  const individual = parseProviderQuotaRejection('Individual quota reached. Please upgrade your subscription to continue. Resets in 79h37m31s.', 'gemini-4-hydrogen', now);
  assert.equal(individual.cooldownKind, 'individual');
  assert.ok(individual.models.includes('hydrogen') && individual.models.includes('gemini-4-hydrogen'));
  assert.ok(!individual.models.includes('claude'));
  assert.equal(parseProviderQuotaRejection('Rate limit exceeded', 'claude-opus-5-5', now), null);
});

test('a cooldown survives a fresh quota read until reset, blocks only its family and moves selection to another route', async t => {
  const now = Date.now();
  const cooldown = parseProviderQuotaRejection('Third-party quota reached. Resets in 2h', 'claude-opus-5-5', now);
  const fresh = { status: 'available', scope: 'model', observedAt: new Date(now).toISOString(), windows: [
    { name: 'Claude and GPT models:weekly', remainingPercent: 50, windowMinutes: 10080, models: ['claude', 'gpt'] },
  ] };
  const kept = withCooldowns(fresh, { windows: [cooldown] }, now);
  assert.equal(kept.windows.length, 2);
  assert.equal(kept.status, 'rate_limited', 'every scoped family is held');
  assert.equal(withCooldowns(fresh, { windows: [cooldown] }, now + 3 * 3600_000), fresh, 'expired cooldowns disappear');
  assert.deepEqual(mergeCooldownWindows([], [cooldown, cooldown]).length, 1);

  const route = { id: 'agy-acc1', adapter: 'agy', minRemainingPercent: 0 };
  const claude = { id: 'claude-opus-5-5-high', enabled: true, billing: 'subscription', kinds: ['text'], efforts: [] };
  const gemini = { id: 'gemini-4-hydrogen', enabled: true, billing: 'subscription', kinds: ['text'], efforts: [] };
  const stale = { ...kept, observedAt: new Date(now - 5 * 3600_000).toISOString() };
  assert.equal(rejectionReason(claude, route, stale, { kind: 'text' }), 'QUOTA_COOLDOWN', 'held even when the snapshot is old');
  assert.equal(rejectionReason(gemini, route, stale, { kind: 'text' }), null);
  assert.ok(serviceHelp('QUOTA_COOLDOWN').action);

  const root = temp(t);
  const models = [{ id: 'claude-opus-5-5', alias: 'Claude Opus 5.5', group: 'high', memberships: [{ group: 'high' }], efforts: [], kinds: ['text'] }];
  const config = configSchema.parse({ workspaceRoots: [root], routes: [
    { id: 'agy-acc1', adapter: 'agy', profile: 'acc1', executable: process.execPath, enabled: true, billing: 'subscription', models: structuredClone(models) },
    { id: 'agy-acc2', adapter: 'agy', profile: 'acc2', executable: process.execPath, enabled: true, billing: 'subscription', priority: 200, models: structuredClone(models) },
  ] });
  const store = new Store(':memory:');
  const execute = () => ({ cancel() {}, done: Promise.resolve({ error: 'QUOTA_EXHAUSTED', detail: 'Third-party quota reached', cooldown: parseProviderQuotaRejection('Third-party quota reached. Resets in 3h', 'claude-opus-5-5') }) });
  const pool = new Pool(config, store, { directory: root, execute, checkAuth: async () => {}, quota: async r => ({ connection: r.id, status: 'available', scope: 'model', windows: [], observedAt: new Date().toISOString() }) });
  t.after(async () => { await pool.close(); store.close(); });
  assert.equal(pool.select({ kind: 'text', group: 'high' }).selected.routeId, 'agy-acc1');
  const task = await pool.submitLive({ kind: 'text', group: 'high', prompt: 'fixture', workspace: root, clientLabel: 'test', submitterDescription: 'fixture', idempotencyKey: 'cooldown-fixture-1' });
  for (let i = 0; i < 100 && !['failed', 'succeeded'].includes(pool.get(task.id).state); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(pool.get(task.id).error, 'QUOTA_EXHAUSTED');
  assert.equal(pool.get(task.id).accountLabel, 'Antigravity — giriş yapılmamış hesap');
  const saved = store.quota('agy-acc1');
  assert.ok(saved.windows.some(window => window.cooldown && window.cooldownKind === 'third_party'));
  assert.equal(pool.select({ kind: 'text', group: 'high' }).selected.routeId, 'agy-acc2');
  await pool.getQuota('agy-acc1', true);
  assert.ok(store.quota('agy-acc1').windows.some(window => window.cooldown), 'a live refresh keeps the cooldown');
  assert.equal(pool.select({ kind: 'text', group: 'high' }).selected.routeId, 'agy-acc2');
});

test('verification_required is excluded from selection with its own reason, help code and agent-safe surfaces', () => {
  const now = new Date().toISOString();
  const route = { id: 'agy-acc1', adapter: 'agy', enabled: true, billing: 'subscription', minRemainingPercent: 0, profile: 'acc1', models: [] };
  const model = { id: 'gemini-4-hydrogen', routeId: 'agy-acc1', enabled: true, billing: 'subscription', kinds: ['text'], efforts: [], account: 'acc1' };
  const snapshot = { status: 'verification_required', auth: 'verification_required', email: 'user@example.com', verificationUrl: VERIFY, windows: [], observedAt: now };
  assert.equal(rejectionReason(model, route, snapshot, { kind: 'text' }), 'VERIFICATION_REQUIRED');
  assert.match(serviceHelp('VERIFICATION_REQUIRED').action, /accounts\.google\.com/);
  const pool = { config: { routes: [route] }, store: { quota: () => snapshot }, pooledModels: () => [model], accountLabel: () => 'user@example.com' };
  const overview = quotaOverview(pool);
  assert.equal(overview.connections[0].status, 'verification_required');
  assert.equal(overview.connections[0].accountLabel, 'user@example.com');
  assert.equal(JSON.stringify(overview).includes('fixture-state'), false, 'agents never receive the verification link');
  const card = compactModel(pool, model);
  assert.equal(card.accountLabel, 'user@example.com');
  const publicCard = stripEmails({ ...card, verificationUrl: VERIFY, nested: [{ accountLabel: 'x@example.com' }, { accountLabel: 'Antigravity — giriş yapılmamış hesap' }] });
  assert.equal(publicCard.email, undefined);
  assert.equal(publicCard.accountLabel, undefined);
  assert.equal(publicCard.verificationUrl, undefined);
  assert.deepEqual(publicCard.nested, [{}, { accountLabel: 'Antigravity — giriş yapılmamış hesap' }]);
});

test('new catalog models arrive with original IDs, uncategorized and marked new; vanished ones stay but become unavailable', () => {
  const route = { id: 'agy-acc1', adapter: 'agy', models: [] };
  mergeCatalogModels(route, { models: [{ id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', efforts: [] }, { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', efforts: [] }] });
  assert.ok(route.models.every(model => !model.isNew), 'the first fill is not "new"');
  route.models.find(model => model.id === 'claude-opus-5-5').memberships = [{ group: 'high' }];
  route.models.find(model => model.id === 'claude-opus-5-5').group = 'high';
  mergeCatalogModels(route, { models: [{ id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', efforts: [] }, { id: 'gemini-4-xenon-preview', name: 'Gemini 4 Xenon (Preview)', efforts: [] }] });
  const added = route.models.find(model => model.id === 'gemini-4-xenon-preview');
  assert.equal(added.isNew, true);
  assert.equal(added.group, 'unassigned');
  assert.deepEqual(added.memberships, []);
  const gone = route.models.find(model => model.id === 'claude-opus-5-5');
  assert.equal(gone.catalogAvailable, false, 'vanished model is kept and marked');
  assert.deepEqual(gone.memberships, [{ group: 'high' }], 'manual category kept');
  mergeCatalogModels(route, { models: [{ id: 'claude-opus-5-5', name: 'Claude Opus 5.5', efforts: [] }] });
  const back = route.models.find(model => model.id === 'claude-opus-5-5');
  assert.equal(back.catalogAvailable, undefined, 'a returning model is available again');
  assert.deepEqual(back.memberships, [{ group: 'high' }]);
  assert.equal(back.alias, 'Claude Opus 5.5', 'the CLI name is kept, not renamed');
});

test('background maintenance refreshes every enabled route, including blocked ones, and discovers catalogs on a schedule', async t => {
  const root = temp(t);
  const config = configSchema.parse({ workspaceRoots: [root], routes: ['auth_required', 'verification_required', 'unknown', 'available'].map((status, index) => ({
    id: `agy-acc${index + 1}`, adapter: 'agy', profile: `acc${index + 1}`, executable: process.execPath, enabled: true, billing: 'subscription', models: [],
  })).concat([{ id: 'codex-off', adapter: 'codex', executable: process.execPath, enabled: false, billing: 'subscription', models: [] }]) });
  const store = new Store(':memory:');
  const seen = [];
  const pool = new Pool(config, store, { directory: root, quota: async route => { seen.push(route.id); return { connection: route.id, status: 'available', windows: [], observedAt: new Date().toISOString() }; } });
  t.after(async () => { await pool.close(); store.close(); });
  store.saveQuota('agy-acc1', { status: 'auth_required', windows: [], observedAt: new Date(Date.now() - 3 * 3600_000).toISOString() });
  store.saveQuota('agy-acc2', { status: 'verification_required', windows: [], observedAt: new Date().toISOString() });
  const timers = [];
  let scans = 0;
  const maintenance = startBackgroundMaintenance({ pool, runCatalogScan: async () => { scans++; }, setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {} });
  assert.deepEqual(timers.map(timer => timer.ms), [20_000, 45_000]);
  await timers[0].fn();
  await timers[1].fn();
  assert.deepEqual(seen.sort(), ['agy-acc1', 'agy-acc2', 'agy-acc3', 'agy-acc4']);
  assert.equal(store.quota('agy-acc1').status, 'available', 'a stale auth_required clears without a manual live check');
  assert.equal(scans, 1);
  assert.deepEqual(timers.slice(2).map(timer => timer.ms), [600_000, 6 * 3600_000]);
  maintenance.stop();
});

test('compact account cards show remaining percent and a suffix-free reset time', () => {
  const now = new Date(2026, 11, 10, 6, 0, 0).getTime();
  const soon = new Date(2026, 11, 10, 8, 47, 0).getTime();
  const later = new Date(2026, 11, 17, 9, 0, 0).getTime();
  assert.equal(formatResetPhrase(new Date(soon).toISOString(), now), 'Yenilenme 08:47');
  assert.equal(formatResetPhrase(new Date(later).toISOString(), now), 'Yenilenme 17 Ara');
  assert.equal(formatResetPhrase(new Date(now - 1000).toISOString(), now), '');
  assert.equal(formatObservedAgo(new Date(now - 12 * 60_000).toISOString(), now), '12 dk önce');
  const bars = formatAccountCompactBars({ windows: [
    { name: 'five_hour', remainingPercent: 96, windowMinutes: 300, resetsAt: new Date(soon).toISOString() },
    { name: 'seven_day', remainingPercent: 50, windowMinutes: 10080, resetsAt: new Date(later).toISOString() },
  ] }, now);
  assert.deepEqual(bars.map(bar => bar.text), ['5 sa: %96 · Yenilenme 08:47', 'Haftalık: %50 · Yenilenme 17 Ara']);
  const cooldown = parseProviderQuotaRejection('Third-party quota reached. Resets in 1h', 'claude-opus-5-5', now);
  const modelBars = formatAccountCompactBars({ scope: 'model', windows: [cooldown] }, now);
  assert.equal(modelBars[0].text, 'Üçüncü taraf kotası: %0 · Yenilenme 07:00');
  assert.equal(modelBars[0].thirdParty, true);
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  assert.match(app, /Google hesap doğrulaması gerekli/);
  assert.match(app, /button\('Doğrula'/);
  assert.match(app, /validateGoogleVerificationUrl\(/);
  assert.equal(app.includes('Abonelik #'), false);
});
