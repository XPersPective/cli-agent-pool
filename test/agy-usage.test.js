import test from 'node:test';
import assert from 'node:assert/strict';
import { agyUsageWindows, antigravityGroupWindows, parseProviderQuotaRejection } from '../src/quotas.js';
import { compactModel, quotaOverview } from '../src/catalog.js';
import { matchingQuotaWindows, quotaApplies } from '../web/pool-state.js';

test('agy /usage report maps Gemini, Claude/GPT and Argon buckets with reset times', () => {
  const report = { command: { name: 'usage', data: { groups: [
    { name: 'Gemini Models', buckets: [
      { window: 'weekly', remaining_fraction: 0.7130506, reset_time: '2026-11-11T13:58:45Z' },
      { window: '5h', remaining_fraction: 0.98993, reset_time: '2026-11-06T02:49:31Z' }] },
    { name: 'Claude and GPT models', buckets: [{ window: 'weekly', remaining_fraction: 0.9185, reset_time: '2026-11-12T15:12:23Z' }] },
    { name: 'Gemini 4 Argon', buckets: [{ window: 'weekly', remaining_fraction: 0, reset_time: '2026-11-12T11:55:52Z' }] },
  ] } } };
  const windows = agyUsageWindows(report);
  assert.equal(windows.length, 4);
  assert.deepEqual(windows[0], { name: 'Gemini Models:weekly', remainingPercent: 71.3051, resetsAt: '2026-11-11T13:58:45Z', windowMinutes: 10080, models: ['gemini-flash', 'gemini-pro', 'hydrogen', 'neon', 'gemini'], excludeModels: ['argon'] });
  assert.equal(windows[1].windowMinutes, 300);
  assert.deepEqual(windows[3].models, ['gemini-4-argon']);
  assert.equal(windows[3].remainingPercent, 0);
  assert.deepEqual(agyUsageWindows({}), []);
});

const reset = new Date(Date.now() + 3 * 3600_000).toISOString();
const usage = groups => agyUsageWindows({ command: { data: { groups: groups.map(([name, fraction]) => ({ name, buckets: [{ window: '5h', remaining_fraction: fraction, reset_time: reset }] })) } } });
const cloud = groups => antigravityGroupWindows({ groups: groups.map(([displayName, remainingFraction]) => ({ displayName, buckets: [{ window: '5h', remainingFraction, resetTime: reset }] })) });
const names = (windows, id) => matchingQuotaWindows({ windows }, id).map(window => window.name);

for (const [source, parse] of [['/usage', usage], ['Cloud Code', cloud]]) {
  test(`${source}: Helium and later Gemini names use the shared Gemini bucket, Argon only its own`, () => {
    const windows = parse([['Gemini Models', 0.8], ['Claude and GPT models', 1], ['Gemini 4 Argon', 0.3]]);
    for (const id of ['gemini-helium', 'gemini-helium-xhigh', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-3.8-flash', 'gemini-5-xenon']) {
      assert.deepEqual(names(windows, id), ['Gemini Models:5h'], id);
    }
    assert.deepEqual(names(windows, 'gemini-4-argon-low'), ['Gemini 4 Argon:5h']);
    assert.deepEqual(names(windows, 'claude-opus-5-5'), ['Claude and GPT models:5h']);
    assert.deepEqual(names(parse([['Gemini Models', 0.8]]), 'gemini-4-argon'), [], 'no Argon balance is invented');
  });

  test(`${source}: a later Gemini model with its own bucket leaves the shared one`, () => {
    const windows = parse([['Gemini Models', 0.8], ['Gemini 5 Xenon', 0]]);
    assert.deepEqual(names(windows, 'gemini-5-xenon-high'), ['Gemini 5 Xenon:5h']);
    assert.deepEqual(names(windows, 'gemini-helium'), ['Gemini Models:5h']);
    assert.equal(quotaApplies(windows[0], 'gemini-5-xenon'), false);
  });
}

test('the catalog reports Helium quota with remaining percent and reset time', () => {
  const route = { id: 'agy-local', adapter: 'agy', billing: 'subscription', enabled: true };
  const helium = fraction => {
    const pool = { config: { routes: [route] }, pooledModels: () => ['gemini-helium', 'gemini-4-argon'].map(id => ({ id, routeId: route.id, enabled: true })), store: { quota: () => ({ status: 'available', scope: 'model', observedAt: new Date().toISOString(), windows: usage([['Gemini Models', fraction], ['Gemini 4 Argon', 0.3]]) }) } };
    assert.deepEqual(quotaOverview(pool, { includeWindows: true }).connections[0].windows.map(window => window.models), [['gemini-flash', 'gemini-pro', 'hydrogen', 'neon', 'gemini-helium'], ['gemini-4-argon']], 'plain-text readers never match Argon to the shared group');
    const { status, remainingPercent, resetsAt } = compactModel(pool, { id: 'gemini-helium', routeId: route.id }).quota;
    return { status, remainingPercent, resetsAt };
  };
  assert.deepEqual(helium(0.81), { status: 'available', remainingPercent: 81, resetsAt: reset });
  assert.deepEqual(helium(0), { status: 'rate_limited', remainingPercent: 0, resetsAt: reset });
});

test('an individual Helium rejection holds the Gemini family but not Argon', () => {
  const cooldown = parseProviderQuotaRejection('Individual quota reached. Resets in 2h', 'gemini-helium-high');
  assert.equal(quotaApplies(cooldown, 'gemini-helium'), true);
  assert.equal(quotaApplies(cooldown, 'gemini-4-neon'), true);
  assert.equal(quotaApplies(cooldown, 'gemini-4-argon'), false);
});
