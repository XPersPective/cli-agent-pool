import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configSchema, initialize, loadConfig } from '../src/config.js';
import {
  parseSemverTag,
  checkUpdateStatus,
  resetUpdateCache,
  installReleaseTag,
  performSelfUpdate,
  createAutoUpdateRunner,
} from '../src/daemon.js';
import { startBackgroundMaintenance } from '../src/background.js';
import { browserUI } from '../src/web.js';
import { Store } from '../src/store.js';
import { Pool } from '../src/pool.js';

const root = fileURLToPath(new URL('..', import.meta.url));

test('tag-only release detection ignores non-semver tags, picks highest tag, and never downgrades', async t => {
  const fakeDir = mkdtempSync(path.join(tmpdir(), 'pool-tag-check-'));
  t.after(() => rm(fakeDir, { recursive: true, force: true }));
  writeFileSync(path.join(fakeDir, 'package.json'), JSON.stringify({ version: '2.40.3' }));

  assert.deepEqual(parseSemverTag('v2.41.0'), { tag: 'v2.41.0', version: '2.41.0' });
  assert.deepEqual(parseSemverTag('2.41.0'), { tag: '2.41.0', version: '2.41.0' });
  assert.equal(parseSemverTag('main'), null);
  assert.equal(parseSemverTag('v2.41.0-beta.1'), null);
  assert.equal(parseSemverTag('deadbeef1234'), null);
  assert.equal(parseSemverTag('../v2.41.0'), null);

  const requestedUrls = [];
  resetUpdateCache();
  const status = await checkUpdateStatus({
    runningVersion: '2.40.3',
    installedRoot: fakeDir,
    force: true,
    fetchImpl: async url => {
      requestedUrls.push(String(url));
      return {
        ok: true,
        json: async () => [
          { name: 'main' },
          { name: 'nightly-20261214' },
          { name: 'v2.41.0-rc.1' },
          { name: 'v2.40.9' },
          { name: 'v2.41.2' },
          { name: 'v2.41.0' },
        ],
      };
    },
  });
  assert.equal(requestedUrls.length, 1);
  assert.match(requestedUrls[0], /\/repos\/XPersPective\/cli-agent-pool\/tags\?per_page=30$/);
  assert.equal(status.latestVersion, '2.41.2');
  assert.equal(status.latestTag, 'v2.41.2');
  assert.equal(status.targetTag, 'v2.41.2');
  assert.equal(status.targetVersion, '2.41.2');
  assert.equal(status.remoteNewer, true);
  assert.equal(status.updateAvailable, true);

  // Never downgrade when installed/running is already newer than remote tags.
  resetUpdateCache();
  const newerLocal = await checkUpdateStatus({
    runningVersion: '2.42.0',
    installedRoot: (() => {
      writeFileSync(path.join(fakeDir, 'package.json'), JSON.stringify({ version: '2.42.0' }));
      return fakeDir;
    })(),
    force: true,
    fetchImpl: async () => ({
      ok: true,
      json: async () => [{ name: 'v2.41.2' }],
    }),
  });
  assert.equal(newerLocal.remoteNewer, false);
  assert.equal(newerLocal.restartRequired, false);
  assert.equal(newerLocal.updateAvailable, false);
  assert.equal(newerLocal.targetTag, null);
});

test('installReleaseTag downloads pinned GitHub tag tarball, installs via node npm-cli, verifies version, and cleans temp dir', async t => {
  await assert.rejects(installReleaseTag('main'), { code: 'INVALID_TAG' });
  await assert.rejects(
    installReleaseTag('v2.42.0', { fetchImpl: async () => ({ ok: false, status: 404 }) }),
    { code: 'UPDATE_DOWNLOAD_FAILED' },
  );
  await assert.rejects(
    installReleaseTag('v2.42.0', {
      fetchImpl: async () => ({
        ok: true,
        headers: new Headers(),
        arrayBuffer: async () => Buffer.from('not-a-gzip-archive'),
      }),
    }),
    { code: 'UPDATE_DOWNLOAD_FAILED' },
  );

  const globalRoot = mkdtempSync(path.join(tmpdir(), 'pool-global-npm-'));
  t.after(() => rm(globalRoot, { recursive: true, force: true }));
  const pkgRoot = path.join(globalRoot, 'cli-agent-pool');
  mkdirSync(path.join(pkgRoot, 'bin'), { recursive: true });
  mkdirSync(path.join(pkgRoot, 'skills', 'cli-agent-pool'), { recursive: true });
  writeFileSync(path.join(pkgRoot, 'bin', 'pool.js'), '');
  writeFileSync(path.join(pkgRoot, 'skills', 'cli-agent-pool', 'SKILL.md'), '');

  const fakeGzip = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const calls = [];
  const fetchedUrls = [];
  let seenTarball = '';
  let seenTempDir = '';

  // Version mismatch must fail verification.
  writeFileSync(path.join(pkgRoot, 'package.json'), JSON.stringify({ name: 'cli-agent-pool', version: '2.40.3' }));
  await assert.rejects(
    installReleaseTag('v2.42.0', {
      npm: path.join(path.dirname(process.execPath), 'npm-cli.js'),
      fetchImpl: async url => {
        fetchedUrls.push(String(url));
        return { ok: true, headers: new Headers({ 'content-length': String(fakeGzip.length) }), arrayBuffer: async () => fakeGzip };
      },
      run: async spec => ({ code: 0, output: spec.argv.includes('root') ? `${globalRoot}\n` : '', stopReason: null }),
    }),
    { code: 'PACKAGE_INSTALL_FAILED' },
  );

  // Matching version succeeds and cleans up temp tarball & directory.
  writeFileSync(path.join(pkgRoot, 'package.json'), JSON.stringify({ name: 'cli-agent-pool', version: '2.42.0' }));
  const res = await installReleaseTag('v2.42.0', {
    npm: path.join(path.dirname(process.execPath), 'npm-cli.js'),
    fetchImpl: async url => {
      fetchedUrls.push(String(url));
      return { ok: true, headers: new Headers({ 'content-length': String(fakeGzip.length) }), arrayBuffer: async () => fakeGzip };
    },
    run: async spec => {
      calls.push(spec);
      if (spec.argv.includes('install')) {
        seenTarball = spec.argv[4];
        seenTempDir = spec.cwd;
        assert.equal(existsSync(seenTarball), true);
      }
      return { code: 0, output: spec.argv.includes('root') ? `${globalRoot}\n` : '', stopReason: null };
    },
  });
  assert.equal(fetchedUrls.at(-1), 'https://github.com/XPersPective/cli-agent-pool/archive/refs/tags/v2.42.0.tar.gz');
  assert.equal(res.tag, 'v2.42.0');
  assert.equal(res.version, '2.42.0');
  assert.equal(res.installedRoot, pkgRoot);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].argv[0], process.execPath);
  assert.deepEqual(calls[0].argv.slice(2, 4), ['install', '-g']);
  assert.deepEqual(calls[0].argv.slice(5), ['--ignore-scripts', '--no-audit', '--no-fund']);
  assert.deepEqual(calls[1].argv.slice(2), ['root', '-g']);
  assert.equal(existsSync(seenTarball), false);
  assert.equal(existsSync(seenTempDir), false);
});

test('performSelfUpdate downloads newer tag, updates desktop/skills, and schedules restart from new package', async () => {
  const downloaded = [];
  const installed = [];
  const restarted = [];
  const newRoot = path.join(tmpdir(), 'pool-new-pkg');

  const res = await performSelfUpdate('runtime-dir', {
    runningVersion: '2.40.3',
    python: 'python',
    checkUpdate: async () => ({
      runningVersion: '2.40.3',
      installedVersion: '2.40.3',
      latestVersion: '2.41.0',
      latestTag: 'v2.41.0',
      targetVersion: '2.41.0',
      targetTag: 'v2.41.0',
      remoteNewer: true,
      restartRequired: false,
      updateAvailable: true,
    }),
    installTag: async tag => {
      downloaded.push(tag);
      return { tag, version: '2.41.0', installedRoot: newRoot };
    },
    installDesktop: async (dir, activeRoot) => {
      installed.push({ dir, activeRoot });
      return { runtimePath: activeRoot, installedVersion: '2.41.0', desktopShortcut: 'CLI Agent Pool.lnk' };
    },
    scheduleRestart: (dir, bin, python, opts) => {
      restarted.push({ dir, bin, python, opts });
      return { scheduled: true };
    },
  });

  assert.equal(res.updated, true);
  assert.equal(res.downloadedTag, 'v2.41.0');
  assert.equal(res.installedVersion, '2.41.0');
  assert.equal(res.restartRequired, true);
  assert.equal(res.restartScheduled, true);
  assert.deepEqual(downloaded, ['v2.41.0']);
  assert.deepEqual(installed, [{ dir: 'runtime-dir', activeRoot: newRoot }]);
  assert.deepEqual(restarted, [{
    dir: 'runtime-dir',
    bin: path.join(newRoot, 'bin', 'pool.js'),
    python: 'python',
    opts: { force: false },
  }]);

  // When already up-to-date, skips download and does not schedule restart.
  const noOp = await performSelfUpdate('runtime-dir', {
    runningVersion: '2.41.0',
    checkUpdate: async () => ({
      runningVersion: '2.41.0',
      installedVersion: '2.41.0',
      latestVersion: '2.41.0',
      latestTag: 'v2.41.0',
      targetVersion: '2.41.0',
      targetTag: null,
      remoteNewer: false,
      restartRequired: false,
      updateAvailable: false,
    }),
    installTag: async () => assert.fail('must not download when already current'),
    installDesktop: async () => ({ runtimePath: newRoot, installedVersion: '2.41.0' }),
    scheduleRestart: () => assert.fail('must not restart when version did not change'),
  });
  assert.equal(noOp.updated, true);
  assert.equal(noOp.downloadedTag, null);
  assert.equal(noOp.restartRequired, false);
  assert.equal(noOp.restartScheduled, false);
});

test('auto-update runner respects autoUpdate toggle, defers when busy, backs off on error, and integrates with background maintenance', async () => {
  const pool = {
    config: configSchema.parse({ routes: [] }),
    active: new Map(),
    store: { queued: () => [] },
    refreshAllQuotas: async () => {},
  };
  assert.equal(pool.config.autoUpdate, false);

  const statuses = [];
  let selfUpdateCalls = 0;
  let shouldFail = false;
  let clock = 10_000;

  const runner = createAutoUpdateRunner({
    directory: 'runtime-dir',
    pool,
    runningVersion: '2.40.3',
    onStatus: status => statuses.push(status),
    checkUpdate: async () => ({
      runningVersion: '2.40.3',
      installedVersion: '2.40.3',
      latestVersion: '2.41.0',
      latestTag: 'v2.41.0',
      targetVersion: '2.41.0',
      targetTag: 'v2.41.0',
      remoteNewer: true,
      restartRequired: false,
      updateAvailable: true,
    }),
    selfUpdate: async () => {
      selfUpdateCalls++;
      if (shouldFail) throw new Error('network error');
      return { updated: true, restartScheduled: true };
    },
    retryDelayMs: 60_000,
    now: () => clock,
  });

  // Auto-update OFF -> notify only, never self-updates.
  const offRes = await runner();
  assert.equal(offRes.action, 'notify_only');
  assert.equal(selfUpdateCalls, 0);
  assert.equal(statuses.at(-1).autoUpdate, false);
  assert.equal(statuses.at(-1).updateAvailable, true);

  // Auto-update ON + active task -> defers safely.
  pool.config.autoUpdate = true;
  pool.active.set('t1', {});
  const busyRes = await runner();
  assert.equal(busyRes.action, 'deferred_busy');
  assert.equal(selfUpdateCalls, 0);

  // Auto-update ON + queued task -> defers safely.
  pool.active.clear();
  pool.store.queued = () => [{ id: 'q1' }];
  const queuedRes = await runner();
  assert.equal(queuedRes.action, 'deferred_busy');
  assert.equal(selfUpdateCalls, 0);

  // Auto-update ON + idle + failure -> backs off until retryDelayMs elapses.
  pool.store.queued = () => [];
  shouldFail = true;
  const failRes = await runner();
  assert.equal(failRes.action, 'failed');
  assert.equal(selfUpdateCalls, 1);

  clock += 5_000;
  const backoffRes = await runner();
  assert.equal(backoffRes.action, 'backoff');
  assert.equal(selfUpdateCalls, 1);

  // After retryDelayMs -> succeeds.
  clock += 65_000;
  shouldFail = false;
  const okRes = await runner();
  assert.equal(okRes.action, 'updated');
  assert.equal(selfUpdateCalls, 2);

  // startBackgroundMaintenance schedules update timer cleanly.
  const scheduled = [];
  const cleared = [];
  const maint = startBackgroundMaintenance({
    pool,
    runUpdateCheck: runner,
    quotaIntervalMs: 0,
    catalogIntervalMs: 0,
    updateIntervalMs: 5000,
    initialUpdateDelayMs: 100,
    setTimer: (fn, ms) => { const id = { fn, ms }; scheduled.push(id); return id; },
    clearTimer: id => cleared.push(id),
  });
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ms, 100);
  maint.stop();
  assert.equal(cleared.length, 1);
});

test('browserUI exposes autoUpdate + update confirmation when tasks are active, and Ayarlar UI renders update controls', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pool-ui-upd-'));
  initialize(dir);
  const config = loadConfig(dir);
  const store = new Store(':memory:');
  const pool = new Pool(config, store, { directory: dir });
  t.after(async () => {
    await pool.close();
    store.close();
    await rm(dir, { recursive: true, force: true });
  });

  let receivedPayload = null;
  const ui = browserUI(pool, {
    directory: dir,
    token: 'b'.repeat(64),
    onUpdate: async payload => {
      receivedPayload = payload;
      return { installedVersion: '2.41.0', restartRequired: true, restartScheduled: true };
    },
  });

  ui.setUpdateStatus({
    runningVersion: '2.40.3',
    installedVersion: '2.40.3',
    latestVersion: '2.41.0',
    latestTag: 'v2.41.0',
    targetVersion: '2.41.0',
    targetTag: 'v2.41.0',
    remoteNewer: true,
    restartRequired: false,
    updateAvailable: true,
  });

  const snap = await ui.operation({ operation: 'snapshot' });
  assert.equal(snap.updateStatus.autoUpdate, false);
  assert.equal(snap.updateStatus.latestTag, 'v2.41.0');
  assert.equal(snap.updateStatus.updateAvailable, true);

  // Active task requires confirmation before restarting unless forced.
  pool.active.set('active-1', { cancel() {} });
  const confirmRes = await ui.operation({ operation: 'update_service', payload: { force: false } });
  assert.equal(confirmRes.updated, false);
  assert.equal(confirmRes.confirmRequired, true);
  assert.equal(confirmRes.activeCount, 1);
  assert.equal(receivedPayload, null);

  const forcedRes = await ui.operation({ operation: 'update_service', payload: { force: true } });
  assert.equal(forcedRes.updated, true);
  assert.equal(forcedRes.restartScheduled, true);
  assert.deepEqual(receivedPayload, { force: true });

  const html = readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  const app = readFileSync(path.join(root, 'web', 'app.js'), 'utf8');
  assert.match(html, /id="settings-updates"/);
  assert.match(app, /function renderSettingsUpdates\(/);
  assert.match(app, /auto-update-toggle/);
  assert.match(app, /\/api\/health/);
});
