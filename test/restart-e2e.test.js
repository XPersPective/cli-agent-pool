import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { initialize, loadConfig, saveConfig, configView } from '../src/config.js';
import { pidRunning, managementRequest } from '../src/daemon.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const poolBin = path.join(root, 'bin', 'pool.js');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

test('bin/pool.js restart cleanly stops old daemon PID, releases SQLite lock, and verifies new daemon listening', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pool-restart-e2e-'));
  const port = await freePort();
  initialize(dir);
  const view = configView(dir);
  saveConfig(dir, { ...view.config, port }, view.revision);
  const config = loadConfig(dir);

  const env = {
    ...process.env,
    CLI_AGENT_POOL_HOME: dir,
    CLI_AGENT_POOL_NO_BACKGROUND: '1',
  };

  const cleanupDaemon = async () => {
    try {
      await managementRequest(dir, config, { operation: 'shutdown', force: true }, { timeoutMs: 2000 });
    } catch { /* already stopped */ }
    const pidFile = path.join(dir, 'daemon.pid');
    for (let i = 0; i < 40; i++) {
      let pid = 0;
      try { pid = Number(readFileSync(pidFile, 'utf8').trim()); } catch { pid = 0; }
      if (!pid || !pidRunning(pid)) break;
      await delay(100);
    }
    try {
      const leftover = Number(readFileSync(pidFile, 'utf8').trim());
      if (leftover && pidRunning(leftover)) process.kill(leftover);
    } catch { /* ignore */ }
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  t.after(cleanupDaemon);

  // Start initial daemon.
  const initial = spawn(process.execPath, [poolBin, 'serve'], {
    cwd: dir,
    env,
    stdio: 'ignore',
    windowsHide: true,
  });
  initial.unref();

  let started = false;
  for (let i = 0; i < 60; i++) {
    await delay(100);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(500) });
      if (res.ok) { started = true; break; }
    } catch { /* wait */ }
  }
  assert.equal(started, true, 'initial daemon should listen on ephemeral port');
  const pidFile = path.join(dir, 'daemon.pid');
  const oldPid = Number(readFileSync(pidFile, 'utf8').trim());
  assert.ok(Number.isInteger(oldPid) && oldPid > 0, 'daemon.pid should contain initial PID');
  assert.equal(pidRunning(oldPid), true);

  // Trigger real restart command and verify old PID exits and new daemon is live on the same port.
  const restartRun = spawnSync(process.execPath, [poolBin, 'restart', '--delay', '0'], {
    cwd: dir,
    env,
    encoding: 'utf8',
    timeout: 12_000,
    windowsHide: true,
  });
  assert.equal(restartRun.status, 0, `restart failed: ${restartRun.stdout}\n${restartRun.stderr}`);
  const parsed = JSON.parse(restartRun.stdout.trim());
  assert.equal(parsed.restarted, true);
  assert.equal(parsed.endpoint, `http://127.0.0.1:${port}/mcp`);

  assert.equal(pidRunning(oldPid), false, 'old daemon PID must have exited');
  const newPid = Number(readFileSync(pidFile, 'utf8').trim());
  assert.ok(Number.isInteger(newPid) && newPid > 0 && newPid !== oldPid, 'daemon.pid must hold the new daemon PID');
  assert.equal(pidRunning(newPid), true, 'new daemon PID must be alive');

  const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
  assert.equal(healthRes.ok, true);
  const health = await healthRes.json();
  assert.equal(health.version, parsed.version);
});
