import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { configSchema } from '../src/config.js';
import { Store } from '../src/store.js';
import { Pool } from '../src/pool.js';
import { createServer } from '../src/server.js';
import { resolveRuntimeRoot } from '../src/daemon.js';
import { createRemoteServer } from '../remote/server.js';
import { DEFAULT_JSON_LIMIT_BYTES, readJsonBody } from '../remote/http-utils.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('single-truth constitution is enforced in AGENTS.md and docs/maintenance-plan.md', () => {
  const agents = readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  const plan = readFileSync(path.join(root, 'docs', 'maintenance-plan.md'), 'utf8');
  const gitignore = readFileSync(path.join(root, '.gitignore'), 'utf8');
  const secretsScript = readFileSync(path.join(root, 'scripts', 'secrets.js'), 'utf8');

  assert.match(agents, /docs\/maintenance-plan\.md/);
  assert.match(agents, /Mevcut Durum/);
  assert.match(agents, /Hedef ve Misyon/);
  assert.match(agents, /Yapılacaklar/);

  assert.match(plan, /## 1\. Mevcut Durum/);
  assert.match(plan, /## 2\. Hedef ve Misyon/);
  assert.match(plan, /## 3\. Yapılacaklar/);
  assert.equal(existsSync(path.join(root, 'docs', 'architecture-review.md')), false, 'redundant review doc must stay removed');
  assert.match(gitignore, /^audit\/$/m, 'local audit/ folder must be gitignored');
  assert.match(secretsScript, /GOCSPX-/, 'secrets scanner must catch Google OAuth client secrets');
});

test('resolveRuntimeRoot locates global npm installs on both Windows and POSIX platforms', () => {
  const winHit = path.resolve('C:/Users/tester/AppData/Roaming/npm/node_modules/cli-agent-pool');
  const resolvedWin = resolveRuntimeRoot(null, {
    platform: 'win32',
    env: { APPDATA: 'C:/Users/tester/AppData/Roaming' },
    home: 'C:/Users/tester',
    execPath: 'C:/Program Files/nodejs/node.exe',
    exists: p => path.resolve(p) === path.join(winHit, 'bin', 'pool.js'),
  });
  assert.equal(resolvedWin, winHit);

  const posixHit = path.resolve('/opt/npm-global/lib/node_modules/cli-agent-pool');
  const resolvedPosix = resolveRuntimeRoot(null, {
    platform: 'darwin',
    env: { npm_config_prefix: '/opt/npm-global' },
    home: '/Users/tester',
    execPath: '/usr/local/bin/node',
    exists: p => path.resolve(p) === path.join(posixHit, 'bin', 'pool.js'),
  });
  assert.equal(resolvedPosix, posixHit);
});

test('Pool HTTP server rejects oversized /manage JSON payloads with 413 REQUEST_TOO_LARGE', async t => {
  const cfg = configSchema.parse({ categories: [{ id: 'low', name: 'Low' }], routes: [] });
  const store = new Store(':memory:');
  const pool = new Pool(cfg, store, { directory: root, quota: async () => ({}), checkAuth: async () => {}, execute: () => { throw new Error('unused'); } });
  const srv = createServer(pool, 'a'.repeat(64), 0, { token: 'b'.repeat(64), directory: root });
  const addr = await srv.listen();
  t.after(async () => {
    await new Promise(resolve => srv.server.close(resolve));
    await pool.close?.();
    store.close();
  });

  const huge = Buffer.alloc(4 * 1024 * 1024 + 512, 'a');
  const res = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path: '/manage',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${'b'.repeat(64)}`,
        'Content-Type': 'application/json',
        'Content-Length': huge.length,
      },
    }, response => {
      const chunks = [];
      response.on('data', c => chunks.push(c));
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(huge);
  });
  assert.equal(res.status, 413);
  assert.match(res.body, /REQUEST_TOO_LARGE/);
});

test('Remote readJsonBody enforces default 2 MiB limit and Remote CSP forbids inline scripts', async t => {
  assert.equal(DEFAULT_JSON_LIMIT_BYTES, 2 * 1024 * 1024);
  const req = Readable.from([Buffer.alloc(DEFAULT_JSON_LIMIT_BYTES + 128, 'x')]);
  req.headers = { 'content-type': 'application/json' };
  await assert.rejects(readJsonBody(req), { code: 'REQUEST_TOO_LARGE' });

  const remoteServerSrc = readFileSync(path.join(root, 'remote', 'server.js'), 'utf8');
  assert.doesNotMatch(remoteServerSrc, /script-src[^;]*'unsafe-inline'/, 'Remote CSP must never allow script-src unsafe-inline');

  const remoteAppSrc = readFileSync(path.join(root, 'remote', 'public', 'app.js'), 'utf8');
  assert.match(remoteAppSrc, /\bcleanModelDisplayName\b/, 'Remote must reuse cleanModelDisplayName from web/pool-state.js');
  assert.doesNotMatch(remoteAppSrc, /const DISPLAY_WORDS\s*=/, 'Remote must not duplicate DISPLAY_WORDS');

  // Verify live Remote handoff page serves strict CSP and external /redeem.js
  const srv = createRemoteServer({
    directory: root,
    port: 0,
    host: '127.0.0.1',
    managementToken: 'm'.repeat(64),
    store: {
      verifyCookie: () => null,
      listChats: () => [],
      listDevices: () => [],
      listSharedFolders: () => [],
      listFavoriteFolders: () => [],
      listRecentFolders: () => [],
      flush: () => {},
      close: () => {},
    },
    poolBridge: {
      getConfig: () => ({ port: 43127, workspaceRoots: [] }),
      health: async () => ({ status: 'stopped' }),
    },
  });
  const info = await srv.listen();
  t.after(() => srv.close());

  const pairRes = await fetch(`http://127.0.0.1:${info.port}/?pair=${srv.initialPairingCode}`);
  assert.equal(pairRes.status, 200);
  const csp = pairRes.headers.get('content-security-policy') || '';
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  const html = await pairRes.text();
  assert.match(html, /src="\/redeem\.js"/);

  const redeemJs = await fetch(`http://127.0.0.1:${info.port}/redeem.js`);
  assert.equal(redeemJs.status, 200);
  assert.match(await redeemJs.text(), /fetch\('\/r\/redeem'/);
});
