import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configSchema } from '../src/config.js';
import { Pool } from '../src/pool.js';
import { Store } from '../src/store.js';
import { quotaOverview, compactModel, categoryPage } from '../src/catalog.js';
import { poolTools, invokeTool } from '../src/server.js';
import { sortEfforts, stripEffortSuffix, modelIdentity, durationLabel } from '../web/pool-state.js';

const root = fileURLToPath(new URL('..', import.meta.url));

test('full 8-level effort ordering and suffix normalization preserve none..ultra consistently', () => {
  assert.deepEqual(
    sortEfforts(['ultra', 'high', 'none', 'max', 'low', 'xhigh', 'minimal', 'medium', 'default', 'high']),
    ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
  );
  for (const level of ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']) {
    assert.equal(stripEffortSuffix(`gemini-4-hydrogen-${level}`), 'gemini-4-hydrogen');
    assert.equal(modelIdentity(`gemini-4-hydrogen-${level}`), 'gemini-4-hydrogen');
  }
  assert.equal(durationLabel(45_000), '45 sn');
  assert.equal(durationLabel(3_665_000), '1 sa 1 dk 5 sn');
});

test('scope:model quotaOverview never reports one depleted model as account remainingPercent, strips expired cooldowns, and honors explicit stale', t => {
  const store = new Store(':memory:');
  const config = configSchema.parse({
    categories: [
      { id: 'high', name: 'Yüksek' },
      { id: 'medium', name: 'Orta' },
      { id: 'argon', name: 'Argon' },
    ],
    routes: [
      {
        id: 'agy-local',
        adapter: 'agy',
        executable: process.execPath,
        enabled: true,
        billing: 'subscription',
        models: [
          {
            id: 'gemini-4-hydrogen',
            alias: 'Gemini 4 Hydrogen',
            group: 'high',
            enabled: true,
            efforts: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
            memberships: [
              { group: 'high', effort: 'high' },
              { group: 'medium', effort: 'medium' },
            ],
            kinds: ['text', 'read', 'write'],
          },
          {
            id: 'gemini-4-argon',
            alias: 'Gemini 4 Argon',
            group: 'argon',
            enabled: true,
            efforts: ['low', 'high'],
            memberships: [{ group: 'argon', effort: 'high' }],
            kinds: ['text', 'read', 'write'],
          },
        ],
      },
      {
        id: 'codex-local',
        adapter: 'codex',
        executable: process.execPath,
        enabled: true,
        billing: 'subscription',
        models: [
          {
            id: 'gpt-5.3-codex',
            alias: 'GPT-5.3 Codex',
            group: 'high',
            enabled: true,
            efforts: ['low', 'high'],
            memberships: [{ group: 'high', effort: 'high' }],
            kinds: ['text', 'read', 'write'],
          },
        ],
      },
    ],
  });
  const pool = new Pool(config, store);
  t.after(async () => { await pool.close(); store.close(); });

  const now = Date.now();
  const future = new Date(now + 3600_000).toISOString();
  const past = new Date(now - 60_000).toISOString();
  store.saveQuota('agy-local', {
    status: 'available',
    scope: 'model',
    observedAt: new Date(now - 5_000).toISOString(),
    windows: [
      { name: 'Gemini Models:5h', remainingPercent: 84, resetsAt: future, models: ['gemini-4-hydrogen'] },
      { name: 'Argon:5h', remainingPercent: 0, resetsAt: future, models: ['gemini-4-argon'] },
      { name: 'Expired Cooldown', remainingPercent: 0, resetsAt: past, cooldown: true, models: ['gemini-4-hydrogen'] },
    ],
  });
  store.saveQuota('codex-local', {
    status: 'available',
    observedAt: new Date(now - 5_000).toISOString(),
    stale: true,
    windows: [
      { name: 'five_hour', remainingPercent: 72, resetsAt: future },
      { name: 'seven_day', remainingPercent: 45, resetsAt: future },
    ],
  });

  const over = quotaOverview(pool, { includeWindows: true });
  const agy = over.connections.find(c => c.routeId === 'agy-local');
  assert.equal(agy.status, 'available');
  assert.equal(agy.scope, 'model');
  assert.equal('remainingPercent' in agy, false, 'model-scoped route without account-wide window must not report a single model 0% as account balance');
  assert.equal(agy.windows.length, 2, 'expired cooldown must be excluded from active windows');

  const codex = over.connections.find(c => c.routeId === 'codex-local');
  assert.equal(codex.remainingPercent, 45);
  assert.equal(codex.stale, true, 'explicit snapshot.stale must be preserved even within 60s');

  const highPage = categoryPage(pool, { group: 'high' });
  const hydroHigh = highPage.models.find(m => m.modelId === 'gemini-4-hydrogen');
  assert.equal(hydroHigh.effort, 'high');
  assert.deepEqual(hydroHigh.efforts, ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
  assert.equal(hydroHigh.quota.status, 'available');
  assert.equal(hydroHigh.quota.remainingPercent, 84);

  const medPage = categoryPage(pool, { group: 'medium' });
  assert.equal(medPage.models.find(m => m.modelId === 'gemini-4-hydrogen').effort, 'medium');

  const argonModel = categoryPage(pool, { group: 'argon' }).models[0];
  assert.equal(argonModel.quota.status, 'rate_limited');
  assert.equal(argonModel.quota.remainingPercent, 0);

  // Once Argon's reset timestamp has passed, compactModel must no longer treat it as 0% rate_limited.
  store.saveQuota('agy-local', {
    status: 'available',
    scope: 'model',
    observedAt: new Date(now - 5_000).toISOString(),
    windows: [
      { name: 'Gemini Models:5h', remainingPercent: 84, resetsAt: future, models: ['gemini-4-hydrogen'] },
      { name: 'Argon:5h', remainingPercent: 0, resetsAt: past, models: ['gemini-4-argon'] },
    ],
  });
  const argonReset = compactModel(pool, pool.models().find(m => m.id === 'gemini-4-argon'));
  assert.notEqual(argonReset.quota.status, 'rate_limited');
});

test('pool_select reflects explicit requested effort while preserving category default when omitted', async t => {
  const store = new Store(':memory:');
  const config = configSchema.parse({
    categories: [{ id: 'high', name: 'Yüksek' }],
    routes: [{
      id: 'agy-local',
      adapter: 'agy',
      executable: process.execPath,
      enabled: true,
      billing: 'subscription',
      models: [{
        id: 'gemini-4-hydrogen',
        alias: 'Gemini 4 Hydrogen',
        group: 'high',
        enabled: true,
        efforts: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
        memberships: [{ group: 'high', effort: 'high' }],
        kinds: ['text'],
      }],
    }],
  });
  const pool = new Pool(config, store);
  t.after(async () => { await pool.close(); store.close(); });
  const tools = poolTools(pool, { cachedOnly: true });

  const defaultSel = await invokeTool(tools, 'pool_select', { kind: 'text', group: 'high' });
  assert.equal(defaultSel.selected.effort, 'high');

  const overrideSel = await invokeTool(tools, 'pool_select', { kind: 'text', group: 'high', effort: 'none' });
  assert.equal(overrideSel.selected.effort, 'none');

  await assert.rejects(
    invokeTool(tools, 'pool_select', { kind: 'text', group: 'high', effort: 'bogus' }),
    { code: 'NO_ROUTE' },
  );
});

test('dashboard UI imports durationLabel, restores #detail focus, avoids nested interactive buttons, and offers account recovery', () => {
  const app = readFileSync(path.join(root, 'web', 'app.js'), 'utf8');
  const css = readFileSync(path.join(root, 'web', 'style.css'), 'utf8');

  assert.match(app, /import\s*\{[\s\S]*\bdurationLabel\b[\s\S]*\}\s*from\s*'\/pool-state\.js'/);
  assert.match(app, /let lastActionTrigger = null;/);
  assert.match(app, /let detailOpenerId = '';/);
  assert.match(app, /Hesap ayarlarına git/);
  assert.match(app, /settings-tool-wrap/);
  assert.match(app, /settings-tool-add/);
  assert.match(app, /model-connection-actions/);
  assert.match(app, /Havuz: \$\{groupLabel\(task\.group\)\}/);
  assert.match(app, /Efor: \$\{effortLabel\(task\.effort\)\}/);

  assert.match(css, /-webkit-appearance:\s*none;/);
  assert.match(css, /select::picker-icon\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /\.settings-tool-wrap\s*\{\s*position:\s*relative;\s*\}/);

  const html = readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  assert.equal(html.includes('id="web-transfer"'), false, 'Web çıktısı aktarımı must be removed from Pool Settings');
  assert.equal(html.includes('Hesap planları ve web sohbetleri'), false, 'Web chat plans block must be removed from Pool Settings');
  assert.equal(html.includes('Kurulu CLI bağlantısı ekle'), false, 'Redundant manual installed CLI form must be removed');
  assert.match(html, /id="settings-updates"/);
  assert.match(html, /Özel API sağlayıcısı ekle/);
  assert.match(html, /Özel CLI aracı ekle/);
  assert.equal(app.includes('mountWebTransfer'), false);

  const remoteHtml = readFileSync(path.join(root, 'remote', 'public', 'index.html'), 'utf8');
  const remoteApp = readFileSync(path.join(root, 'remote', 'public', 'app.js'), 'utf8');
  const remoteCss = readFileSync(path.join(root, 'remote', 'public', 'style.css'), 'utf8');
  assert.equal(remoteHtml.includes('id="web-transfer"'), false, 'Web çıktısı aktarımı must be removed from Remote Settings');
  assert.equal(remoteApp.includes('mountWebTransfer'), false);
  assert.match(remoteApp, /\bdurationLabel\b/);
  assert.match(remoteApp, /memberGroups\.size > 0/);
  assert.match(remoteApp, /loadedRemoteVersion/);
  assert.match(remoteApp, /stillPooled/);
  assert.match(remoteCss, /select::picker-icon\s*\{\s*display:\s*none;\s*\}/);
});
