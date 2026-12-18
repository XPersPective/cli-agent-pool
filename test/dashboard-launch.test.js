import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { dataDirectory } from '../src/config.js';
import { openDashboardWindow } from '../src/daemon.js';

test('dashboard launch uses the native singleton and reports process failures', async t => {
  const calls = [];
  let fail = false;
  t.mock.method(childProcess, 'spawn', (file, args, options) => {
    calls.push({ file, args, options });
    const child = new EventEmitter();
    child.unref = () => {};
    queueMicrotask(() => fail ? child.emit('error', new Error('launch failed')) : child.emit(process.platform === 'win32' ? 'exit' : 'spawn', 0));
    return child;
  });
  const runtimeLocator = path.join(os.homedir(), '.cli-agent-pool', 'runtime-path');
  t.mock.method(fs, 'existsSync', target => path.resolve(target) !== path.resolve(runtimeLocator));
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const result = await openDashboardWindow('http://127.0.0.1:43127/');
  assert.equal(result.launchRequested, true);
  assert.equal(result.opened, undefined);
  if (process.platform === 'win32' && result.mode === 'app-window') {
    assert.equal(calls[0].args[0], dataDirectory());
    assert.equal(calls[0].args[1], '--url');
    assert.match(calls[0].file, /dashboard-[a-f0-9]+\.exe$/);
    assert.equal(calls[0].options.windowsHide, false);
  }
  fail = true;
  await assert.rejects(openDashboardWindow('http://127.0.0.1:43127/'), /launch failed/);
});

test('pool CLI entrypoint executes when invoked through a directory symlink or junction', t => {
  const tempRoot = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'pool-symlink-cli-'));
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));
  const linkedRepo = path.join(tempRoot, 'linked-cli-agent-pool');
  fs.symlinkSync(path.resolve('.'), linkedRepo, process.platform === 'win32' ? 'junction' : 'dir');
  const linkedBin = path.join(linkedRepo, 'bin', 'pool.js');
  const result = childProcess.spawnSync(process.execPath, [linkedBin, 'mcp-config'], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.ok(parsed?.mcpServers?.['cli-agent-pool']);
});

test('normal dashboard launch ensures the daemon before activating or re-authenticating an existing window', () => {
  const source = fs.readFileSync(new URL('../src/dashboard.cs', import.meta.url), 'utf8');
  const ensure = source.indexOf('EnsureUrl(directory, args[1], args[2], isRemote ? "remote-ensure" : "ensure", out reauthNeeded)');
  const existingWindow = source.indexOf('var windows = Windows(profile);');
  const reopenCheck = source.indexOf('NeedsSessionReopen(windows, reauthNeeded)');
  const activateExisting = source.indexOf('Activate(windows); return 0;');

  assert.notEqual(ensure, -1, 'normal shortcut path should ensure the daemon; --url/--remote-url keeps the supplied URL');
  assert.ok(existingWindow > ensure, 'daemon ensure must run before looking for a window to activate');
  assert.ok(reopenCheck > existingWindow, 'stuck or expired windows must be detected before focusing');
  assert.ok(activateExisting > reopenCheck, 'healthy existing window activation must remain in place');
});

test('dashboard.cs resolves the Windows default browser instead of forcing Edge and compiles cleanly', () => {
  const source = fs.readFileSync(new URL('../src/dashboard.cs', import.meta.url), 'utf8');
  assert.match(source, /ResolveDefaultBrowser\(\)/);
  assert.match(source, /UrlAssociations/);
  assert.match(source, /IsChromiumBrowser\(/);
  assert.match(source, /OpenInDefaultBrowser\(/);
  assert.match(source, /CommandLine LIKE '%--user-data-dir%'/);
  assert.doesNotMatch(source, /Name='msedge\.exe' OR Name='chrome\.exe'/);

  if (process.platform === 'win32') {
    const compiler = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    if (fs.existsSync(compiler)) {
      const tempDir = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), 'pool-dash-csc-'));
      try {
        const outExe = path.join(tempDir, 'dashboard-test.exe');
        const csPath = path.resolve('src', 'dashboard.cs');
        const res = childProcess.spawnSync(compiler, [
          '/nologo', '/target:winexe', `/out:${outExe}`,
          '/reference:System.Web.Extensions.dll',
          '/reference:System.Management.dll',
          '/reference:System.Windows.Forms.dll',
          csPath,
        ], { encoding: 'utf8', windowsHide: true });
        assert.equal(res.status, 0, res.stdout + res.stderr);
        assert.equal(fs.existsSync(outExe), true);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  }
});

test('openDefaultBrowserUrl opens verified Google URLs via winlogin.py ShellExecuteW and rejects unsafe URLs', async () => {
  const { openDefaultBrowserUrl } = await import('../src/web.js');
  const calls = [];
  const fakeRun = async (file, args, options) => {
    calls.push({ file, args, options });
    return { stdout: JSON.stringify({ opened: true }) };
  };
  const validUrl = 'https://accounts.google.com/signin/continue?sarp=1';
  const result = await openDefaultBrowserUrl(validUrl, { platform: 'win32', run: fakeRun, python: 'python' });
  assert.equal(result.opened, true);
  assert.equal(result.url, validUrl);
  assert.equal(calls.length, 1);
  assert.match(calls[0].args[0], /winlogin\.py$/);
  const payload = JSON.parse(calls[0].options.env.CLI_AGENT_POOL_LOGIN_ARGV);
  assert.deepEqual(payload, { action: 'open_url', url: validUrl });

  await assert.rejects(
    openDefaultBrowserUrl('https://evil.example/phish', { platform: 'win32', run: fakeRun }),
    err => err.code === 'INVALID_URL',
  );
  await assert.rejects(
    openDefaultBrowserUrl('javascript:alert(1)', { platform: 'win32', run: fakeRun }),
    err => err.code === 'INVALID_URL',
  );

  const appSource = fs.readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  assert.match(appSource, /call\('open_verification'/);
  assert.doesNotMatch(appSource, /window\.open\(verifyUrl/);
});
