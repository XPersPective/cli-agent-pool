import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { ensureRemoteDaemon, remoteManagementRequest, stopRemoteDaemon } from '../src/daemon.js';
import { acquireRemoteOwner, remoteEndpoint, saveRemoteEndpoint } from '../src/remote-endpoint.js';

function fixtureDirectory(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'cap-remote-endpoint-'));
  t.after(() => rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  writeFileSync(path.join(directory, '.acl-hardened'), 'fixture');
  writeFileSync(path.join(directory, 'management-token'), 'test-management-value');
  return directory;
}

async function fixtureServer(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = async () => {
    if (!server.listening) return;
    await new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    });
  };
  t.after(close);
  return { port: server.address().port, close };
}

function reply(res, body) {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test('remote-stop waits for the listener and its state lock before disabling the endpoint', { timeout: 8000 }, async t => {
  const directory = fixtureDirectory(t);
  const requestSeen = Promise.withResolvers();
  const { port, close } = await fixtureServer(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    reply(res, { stopped: true });
    requestSeen.resolve(JSON.parse(body));
  });
  saveRemoteEndpoint(directory, { host: '127.0.0.1', port, enabled: true });
  const owner = acquireRemoteOwner(directory);
  let finished = false;
  const stopped = stopRemoteDaemon(directory, port, { disable: true });
  void stopped.then(() => { finished = true; }, () => {});
  try {
    assert.deepEqual(await requestSeen.promise, { operation: 'shutdown' });
    await delay(150);
    assert.equal(finished, false);
    await close();
    await delay(150);
    assert.equal(finished, false);
    assert.equal(remoteEndpoint(directory).enabled, true);
  } finally {
    owner.close();
  }
  assert.deepEqual(await stopped, { stopped: true });
  assert.deepEqual(remoteEndpoint(directory), { host: '127.0.0.1', port, enabled: false });
  assert.deepEqual(await stopRemoteDaemon(directory, port), { stopped: true, alreadyStopped: true });
});

test('remote-stop waits for a legacy listener that has no state lock', { timeout: 8000 }, async t => {
  const directory = fixtureDirectory(t);
  const requestSeen = Promise.withResolvers();
  const { port, close } = await fixtureServer(t, (_req, res) => {
    reply(res, { stopped: true });
    requestSeen.resolve();
  });
  let finished = false;
  const stopped = stopRemoteDaemon(directory, port);
  void stopped.then(() => { finished = true; }, () => {});
  await requestSeen.promise;
  await delay(150);
  assert.equal(finished, false);
  await close();
  assert.deepEqual(await stopped, { stopped: true });
});

test('explicit ensure reenables a matching live endpoint', async t => {
  const directory = fixtureDirectory(t);
  const { port } = await fixtureServer(t, (_req, res) => reply(res, { host: '127.0.0.1', port }));
  saveRemoteEndpoint(directory, { host: '127.0.0.1', port, enabled: false });
  const status = await ensureRemoteDaemon(directory);
  assert.equal(status.started, false);
  assert.deepEqual(remoteEndpoint(directory), { host: '127.0.0.1', port, enabled: true });
});

test('ensure rejects a legacy response whose configured host cannot be confirmed', async t => {
  const directory = fixtureDirectory(t);
  const { port } = await fixtureServer(t, (_req, res) => reply(res, { bindTargets: ['127.0.0.1'], port }));
  saveRemoteEndpoint(directory, { host: '127.0.0.1', port, enabled: false });
  await assert.rejects(ensureRemoteDaemon(directory), { code: 'REMOTE_ENDPOINT_CONFLICT', message: /remote-stop/ });
  assert.equal(remoteEndpoint(directory).enabled, false);
});

test('Remote management rejects redirects without making the redirected request', async t => {
  const directory = fixtureDirectory(t);
  const requests = [];
  const { port } = await fixtureServer(t, (req, res) => {
    requests.push(req.url);
    if (req.url === '/r/manage') {
      res.writeHead(307, { Location: '/redirected' });
      res.end();
    } else reply(res, { stopped: true });
  });
  await assert.rejects(remoteManagementRequest(directory, { operation: 'shutdown' }, port), { code: 'MANAGE_FAILED', status: 307 });
  assert.deepEqual(requests, ['/r/manage']);
});

test('first foreground launch initializes its own management channel and records the real port', { timeout: 30000 }, async t => {
  const directory = mkdtempSync(path.join(tmpdir(), 'cap-foreground-'));
  const bin = fileURLToPath(new URL('../bin/pool.js', import.meta.url));
  const child = spawn(process.execPath, [bin, 'remote', '--port', '0'], {
    windowsHide: true,
    env: { ...process.env, CLI_AGENT_POOL_HOME: directory, CLI_AGENT_POOL_REMOTE_BACKGROUND: '0' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const exited = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  // Readiness is signalled only after saving the endpoint. Discard pairing data.
  await Promise.race([once(child.stdout, 'data'), exited]);
  child.stdout.resume();
  assert.equal(child.exitCode, null);
  assert.ok(existsSync(path.join(directory, 'remote-endpoint.json')));
  const endpoint = remoteEndpoint(directory);
  assert.equal(endpoint.host, '127.0.0.1');
  assert.ok(endpoint.port > 0);
  assert.equal(endpoint.enabled, true);
  const stopped = await stopRemoteDaemon(directory, endpoint.port, { disable: true });
  assert.equal(stopped.stopped, true);
  assert.ok(!stopped.alreadyStopped);
  assert.equal((await exited)[0], 0);
  assert.equal(remoteEndpoint(directory).enabled, false);
});
