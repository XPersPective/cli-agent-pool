import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { configSchema, configView, saveConfig, initialize } from '../src/config.js';
import { nextAccountRoute } from '../src/accounts.js';

const codexRoute = (id = 'codex-local', profile) => ({
  id,
  adapter: 'codex',
  executable: process.execPath,
  enabled: true,
  billing: 'subscription',
  ...(profile ? { profile } : {}),
  models: [{ id: 'astra', alias: 'Astra', group: 'high', kinds: ['text'], memberships: [{ group: 'high' }] }],
});

const workspace = t => {
  const directory = mkdtempSync(path.join(tmpdir(), 'pool-account-persist-'));
  t.after(() => rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  return directory;
};

test('added account route survives a restart-shaped reload and the update flow keeps it', t => {
  const directory = workspace(t);
  initialize(directory);
  const base = configSchema.parse({ categories: [{ id: 'high', name: 'Yüksek' }], routes: [codexRoute()] });
  saveConfig(directory, base, configView(directory).revision);

  // Panel flow (web.js account add): re-read the view, append the account route, save with its revision.
  const view = configView(directory);
  const account = nextAccountRoute(view.config, 'codex-local');
  saveConfig(directory, { ...view.config, routes: [...view.config.routes, account.route] }, view.revision);

  // Simulated service restart: a fresh process re-reads the file from disk.
  const afterRestart = configView(directory);
  const added = afterRestart.config.routes.find(route => route.id === 'codex-acc2');
  assert.ok(added, 'account route persisted across restart');
  assert.equal(added.profile, 'acc2');
  assert.equal(added.enabled, false);
  assert.deepEqual(added.models[0].memberships, [{ group: 'high' }], 'memberships copied with the account route');
  assert.notEqual(added.models, afterRestart.config.routes[0].models, 'account models must not share the base route reference');

  // Update flow: refresh owner edits the account route with the current revision; stale revision is refused.
  const updated = { ...added, billing: 'unknown', enabled: false };
  saveConfig(directory, { ...afterRestart.config, routes: afterRestart.config.routes.map(route => (route.id === added.id ? updated : route)) }, afterRestart.revision);
  assert.throws(
    () => saveConfig(directory, { ...afterRestart.config, routes: afterRestart.config.routes.map(route => (route.id === added.id ? { ...route, billing: 'paid_api' } : route)) }, afterRestart.revision),
    { code: 'CONFIG_CONFLICT' },
  );
  const final = configView(directory);
  assert.equal(final.config.routes.find(route => route.id === 'codex-acc2').billing, 'unknown', 'accepted update persisted');
  assert.equal(final.config.routes.length, 2, 'no route lost through the conflict cycle');
});

test('concurrent CLI and service writes reject one stale revision and can be rebased', async t => {
  const directory = workspace(t);
  initialize(directory);
  const base = configSchema.parse({ categories: [{ id: 'high', name: 'Yüksek' }], routes: [codexRoute()] });
  saveConfig(directory, base, configView(directory).revision);

  const view = configView(directory);
  const first = nextAccountRoute(view.config, 'codex-local');
  const second = nextAccountRoute(view.config, 'codex-local', 'native', [first.route.profile]);
  const childScript = `
    import { saveConfig } from ${JSON.stringify(new URL('../src/config.js', import.meta.url).href)};
    process.once('message', ({ directory, config, revision }) => {
      let outcome = 'saved';
      try { saveConfig(directory, config, revision); } catch (error) { outcome = error.code; }
      process.send(outcome, () => process.disconnect());
    });
    process.send('ready');
  `;
  const routes = [first.route, second.route];
  const children = routes.map(() => spawn(process.execPath, ['--input-type=module', '--eval', childScript], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true,
  }));
  t.after(() => children.forEach(child => child.kill()));
  await Promise.all(children.map(child => once(child, 'message')));
  const lock = new DatabaseSync(path.join(directory, 'config-write.sqlite'));
  let results;
  try {
    lock.exec('BEGIN IMMEDIATE');
    results = children.map(async (child, index) => {
      const reply = once(child, 'message');
      child.send({ directory, config: { ...view.config, routes: [...view.config.routes, routes[index]] }, revision: view.revision });
      const [outcome] = await reply;
      return outcome;
    });
    const earlyOutcome = await Promise.race([
      ...results,
      new Promise(resolve => setTimeout(resolve, 300, 'still locked')),
    ]);
    assert.equal(earlyOutcome, 'still locked');
  } finally {
    lock.close();
  }
  assert.deepEqual((await Promise.all(results)).sort(), ['CONFIG_CONFLICT', 'saved']);
  const onDisk = configView(directory);
  assert.equal(onDisk.config.routes.length, 2);
  assert.equal(readdirSync(directory).filter(name => name.endsWith('.tmp')).length, 0);

  const missing = routes.find(route => !onDisk.config.routes.some(saved => saved.id === route.id));
  saveConfig(directory, { ...onDisk.config, routes: [...onDisk.config.routes, missing] }, onDisk.revision);
  assert.deepEqual(configView(directory).config.routes.map(route => route.id).sort(), ['codex-acc2', 'codex-acc3', 'codex-local']);
});
