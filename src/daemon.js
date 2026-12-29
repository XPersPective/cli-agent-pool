import { acquireRemoteOwner, remoteEndpoint, saveRemoteEndpoint, tryAcquireRemoteOwner } from './remote-endpoint.js';
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, renameSync, unlinkSync, rmSync, rmdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { connect } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { initialize, loadConfig, configView, saveConfig, allowedWorkspace, dataDirectory, PoolError } from './config.js';
import { importDiscoveredRoutes } from './adapters.js';
import { capture, runProcess, spawnDetachedHidden } from './process.js';
import { version } from './version.js';
import { taskHeader } from './task-header.js';
import { waitForTask } from './task-protocol.js';

const poolBinPath = fileURLToPath(new URL('../bin/pool.js', import.meta.url));
const repoRootPath = fileURLToPath(new URL('..', import.meta.url));

export function ensureInitialized(directory, autoImport = true) {
  initialize(directory);
  if (autoImport) {
    const view = configView(directory);
    const imported = importDiscoveredRoutes(view.config, directory);
    const changed = imported.addedRoutes > 0 || imported.addedModels > 0 || imported.refreshedModels > 0;
    if (changed) {
      saveConfig(directory, imported.config, view.revision);
    }
  }
  return loadConfig(directory);
}

export async function managementRequest(directory, config, body, { signal, timeoutMs = 4000 } = {}) {
  const managementToken = readFileSync(path.join(directory, 'management-token'), 'utf8').trim();
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = signal ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal;
  const response = await fetch(`http://127.0.0.1:${config.port}/manage`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${managementToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: combinedSignal,
  });
  if (!response.ok) {
    const text = await response.text();
    const err = new PoolError(response.status===401?'DAEMON_IDENTITY_CONFLICT':'MANAGE_FAILED', response.status===401?'Bu porttaki servis bu kurulumun veri diziniyle eşleşmiyor. Açık başka havuz örneğini kontrol edin; çalışan servis otomatik kapatılmadı.':`Yönetim isteği başarısız (${response.status}): ${text}`);
    err.status = response.status;
    err.body = text;
    throw err;
  }
  return response.json();
}

const ensuringDaemons = new Map();

export async function ensureDaemon(directory, config = ensureInitialized(directory), { signal, skipRemote = false } = {}) {
  const key = `${path.resolve(directory)}:${config.port}`;
  if (ensuringDaemons.has(key)) return ensuringDaemons.get(key);
  const work = (async () => {
    try {
      const info = await managementRequest(directory, config, { operation: 'pair_ui' }, { signal });
      return { ...info, started: false };
    } catch (error) {
      // A responding server may own active writes or even belong to another app.
      // Startup never kills a PID or an arbitrary listener to claim the port.
      if (signal?.aborted) throw error;
      if (error?.status) throw error;
    }
    spawnDetachedHidden([process.execPath, poolBinPath, 'serve'], {
      cwd: directory,
      env: { ...process.env, CLI_AGENT_POOL_HOME: directory, ...(skipRemote ? { CLI_AGENT_POOL_SKIP_REMOTE_START: '1' } : {}) },
      python: config.python,
    });

    for (let attempt = 0; attempt < 100; attempt++) {
      await delay(100, undefined, signal ? { signal } : undefined);
      try {
        const info = await managementRequest(directory, config, { operation: 'pair_ui' }, { signal });
        return { ...info, started: true };
      } catch (error) {
        if (signal?.aborted) throw error;
        if (error?.status) throw error;
        // Wait until HTTP listener is ready.
      }
    }
    throw new PoolError('DAEMON_START_TIMEOUT', 'CLI Agent Pool arka plan servisi başlatılamadı.');
  })();
  ensuringDaemons.set(key, work);
  try { return await work; } finally { ensuringDaemons.delete(key); }
}

export async function remoteManagementRequest(directory, body, port = remoteEndpoint(directory).port) {
  const managementToken = readFileSync(path.join(directory, 'management-token'), 'utf8').trim();
  const response = await fetch(`http://127.0.0.1:${port}/r/manage`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${managementToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) {
    const text = await response.text();
    const err = new PoolError(response.status === 401 ? 'DAEMON_IDENTITY_CONFLICT' : 'MANAGE_FAILED', `Remote yönetim isteği başarısız (${response.status}): ${text}`);
    err.status = response.status;
    throw err;
  }
  try { return await response.json(); }
  catch {
    const error = new PoolError('MANAGE_FAILED', 'Remote geçerli bir yönetim yanıtı göndermedi.');
    error.status = response.status;
    throw error;
  }
}

export async function ensureRemoteDaemon(directory, options = {}) {
  const { python, wait = true, background = !wait } = options;
  const { host, port, enabled } = remoteEndpoint(directory, options);
  if (background && !enabled) return { started: false, disabled: true, port, host };
  // Fail early when a second port would point at the same live chat store.
  if (options.port !== undefined && remoteEndpoint(directory).port !== port) {
    acquireRemoteOwner(directory).close();
  }
  const config = ensureInitialized(directory, false);
  const confirmed = (info, started) => {
    if (!info?.host) {
      throw new PoolError('REMOTE_ENDPOINT_CONFLICT', 'Çalışan eski Remote adres seçimini bildirmiyor. remote-stop çalıştırıp Remote’u yeniden açın.');
    }
    if (info.host !== host || info.port !== port) {
      throw new PoolError('REMOTE_ENDPOINT_CONFLICT', 'Remote farklı bir adreste çalışıyor. Önce remote-stop kullanın.');
    }
    if (!background) saveRemoteEndpoint(directory, { host, port, enabled: true });
    return { ...info, started };
  };
  const pair = async () => {
    try { return await remoteManagementRequest(directory, { operation: 'pair_local' }, port); }
    catch (error) {
      if (error.cause?.code === 'ECONNREFUSED') return;
      throw error;
    }
  };
  const existing = await pair();
  if (existing !== undefined) return confirmed(existing, false);
  spawnDetachedHidden([process.execPath, poolBinPath, 'remote', '--host', host, '--port', String(port)], {
    cwd: directory,
    env: { ...process.env, CLI_AGENT_POOL_HOME: directory, CLI_AGENT_POOL_REMOTE_BACKGROUND: background ? '1' : '0' },
    python: python || config.python,
  });
  if (!wait) return { started: true, port };
  for (let attempt = 0; attempt < 60; attempt++) {
    await delay(100);
    const info = await pair();
    if (info !== undefined) return confirmed(info, true);
  }
  throw new PoolError('REMOTE_START_TIMEOUT', 'CLI Agent Remote arka plan servisi başlatılamadı.');
}

function remotePortClosed(port) {
  return new Promise(resolve => {
    const socket = connect({ host: '127.0.0.1', port });
    const finish = closed => { socket.destroy(); resolve(closed); };
    socket.setTimeout(250, () => finish(false));
    socket.once('connect', () => finish(false));
    socket.once('error', error => finish(error.code === 'ECONNREFUSED'));
  });
}

export async function stopRemoteDaemon(directory, port = remoteEndpoint(directory).port, { disable = false } = {}) {
  const deadline = performance.now() + 5000;
  let accepted;
  do {
    let missingToken;
    if (!accepted) {
      try {
        const reply = await remoteManagementRequest(directory, { operation: 'shutdown' }, port);
        if (reply?.stopped !== true) throw new PoolError('MANAGE_FAILED', 'Remote durdurma isteğini onaylamadı.');
        accepted = reply;
      } catch (error) {
        if (error.code === 'ENOENT') missingToken = error;
        else if (error.cause?.code !== 'ECONNREFUSED') throw error;
      }
    }
    if (await remotePortClosed(port)) {
      const owner = tryAcquireRemoteOwner(directory);
      if (owner) {
        try {
          if (disable) {
            const current = remoteEndpoint(directory);
            if (current.port === port) saveRemoteEndpoint(directory, { ...current, enabled: false });
          }
          return accepted || { stopped: true, alreadyStopped: true };
        } finally { owner.close(); }
      }
    } else if (missingToken) throw missingToken;
    await delay(100);
  } while (performance.now() < deadline);
  throw new PoolError('REMOTE_STOP_TIMEOUT', 'Remote kapanmadı veya veri kilidini bırakmadı.');
}

const CONHOST_GUID = '{B23D10C0-E52E-411E-9D5B-209FDF7094FF}';

export async function windowsConsoleHostStatus(python = 'python', { platform = process.platform, runCapture = capture } = {}) {
  if (platform !== 'win32') return { supported: false, fixed: true, needsFix: false };
  try {
    const res = await runCapture(['reg.exe', 'query', 'HKCU\\Console\\%%Startup'], homedir(), python, {}, 5000);
    const text = res.output || '';
    const cons = /DelegationConsole\s+REG_SZ\s+(\S+)/i.exec(text)?.[1] || '';
    const term = /DelegationTerminal\s+REG_SZ\s+(\S+)/i.exec(text)?.[1] || '';
    const fixed = cons.toUpperCase() === CONHOST_GUID && term.toUpperCase() === CONHOST_GUID;
    return { supported: true, fixed, needsFix: !fixed, delegationConsole: cons || 'default', delegationTerminal: term || 'default' };
  } catch {
    return { supported: true, fixed: false, needsFix: true, delegationConsole: 'default', delegationTerminal: 'default' };
  }
}

export async function applyWindowsConsoleHostFix(python = 'python', { platform = process.platform, runCapture = capture } = {}) {
  if (platform !== 'win32') return { supported: false, fixed: true, applied: false };
  const key = 'HKCU\\Console\\%%Startup';
  const r1 = await runCapture(['reg.exe', 'add', key, '/v', 'DelegationConsole', '/t', 'REG_SZ', '/d', CONHOST_GUID, '/f'], homedir(), python, {}, 5000);
  const r2 = await runCapture(['reg.exe', 'add', key, '/v', 'DelegationTerminal', '/t', 'REG_SZ', '/d', CONHOST_GUID, '/f'], homedir(), python, {}, 5000);
  if (r1.code !== 0 || r2.code !== 0) {
    throw new PoolError('CONSOLE_FIX_FAILED', 'Windows konsol delegasyon ayarı güncellenemedi.');
  }
  return { supported: true, fixed: true, applied: true, delegationConsole: CONHOST_GUID, delegationTerminal: CONHOST_GUID };
}

async function dashboardExecutable(directory, python = undefined) {
  const source = readFileSync(new URL('./dashboard.cs', import.meta.url));
  const cache = path.join(directory, 'ui');
  const digest = createHash('sha256').update(source).digest('hex').slice(0,16);
  const executable = path.join(cache, 'dashboard-' + digest + '.exe');
  if (!existsSync(executable)) {
    mkdirSync(cache, { recursive:true, mode:0o700 });
    const filename = path.join(cache, 'dashboard-' + digest + '.cs');
    writeFileSync(filename,source,{mode:0o600});
    const compiler = path.join(process.env.SystemRoot || 'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
    const tempExe = path.join(cache, `dashboard-${digest}-${randomBytes(6).toString('hex')}.exe`);
    try {
      const result = await capture([compiler,'/nologo','/target:winexe','/out:'+tempExe,'/reference:System.Web.Extensions.dll','/reference:System.Management.dll','/reference:System.Windows.Forms.dll',filename],directory,python);
      if(result.code!==0) throw new PoolError('DASHBOARD_BUILD_FAILED','Windows panel baslaticisi hazirlanamadi.');
      try { renameSync(tempExe, executable); } catch { if (!existsSync(executable)) throw new PoolError('DASHBOARD_BUILD_FAILED','Windows panel baslaticisi hazirlanamadi.'); }
    } finally {
      if (existsSync(tempExe)) { try { unlinkSync(tempExe); } catch { /* ignore */ } }
    }
  }
  return executable;
}

export async function openDashboardWindow(url, { remote = false, reauth = false, directory = dataDirectory() } = {}) {
  const windows = process.platform === 'win32';
  const executable = windows ? await dashboardExecutable(directory) : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const winArgs = remote
    ? [directory, '--remote-url', url, 'remote']
    : [directory, '--url', url, ...(reauth ? ['--reauth'] : [])];
  const proc = spawn(executable, windows ? winArgs : [url], { detached:true, stdio:'ignore', windowsHide:false });
  if(windows) {
    const [code] = await once(proc,'exit');
    if(code!==0) throw new PoolError('DASHBOARD_FAILED', remote ? 'Remote penceresi acilamadi.' : 'Panel penceresi acilamadi.');
  } else await once(proc,'spawn');
  proc.unref();
  return { launchRequested:true, mode:windows?'app-window':'default-browser' };
}

export async function openRemoteWindow(url, options = {}) {
  return openDashboardWindow(url, { ...options, remote: true });
}

export async function apiRequest(directory, routePath, { method = 'GET', body, timeoutMs = 0, owner = false } = {}) {
  const config = ensureInitialized(directory, !existsSync(path.join(directory, 'config.json')));
  if (owner) await ensureDaemon(directory, config);
  const send = () => {
    const token = readFileSync(path.join(directory, owner ? 'management-token' : 'access-token'), 'utf8').trim();
    return fetch(`http://127.0.0.1:${config.port}${routePath}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...taskHeader(),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(timeoutMs > 0 ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    });
  };
  let response;
  try {
    response = await send();
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new PoolError('REQUEST_TIMEOUT', 'Havuz isteği zaman aşımına uğradı.');
    }
    if (owner) throw error;
    await ensureDaemon(directory, config);
    response = await send();
  }
  if (response.status === 401) {
    throw new PoolError('DAEMON_IDENTITY_CONFLICT', 'Bu porttaki servis bu kurulumun veri diziniyle eşleşmiyor. Açık başka havuz örneğini kontrol edin; çalışan servis otomatik kapatılmadı.');
  }
  const parsed = await response.json();
  if (!response.ok) {
    throw new PoolError(parsed?.error?.code || 'TOOL_FAILED', parsed?.error?.message || `Havuz isteği başarısız (${response.status}).`);
  }
  return parsed;
}

async function openMcpClient(directory, config) {
  const token = readFileSync(path.join(directory, 'access-token'), 'utf8').trim();
  const client = new Client({ name: 'cli-agent-pool-cli', version });
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${config.port}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}`, ...taskHeader() } },
  });
  await client.connect(transport, { timeout: 15_000 });
  return client;
}

export async function withMcpClient(directory, callback) {
  const config = ensureInitialized(directory, !existsSync(path.join(directory, 'config.json')));
  await ensureDaemon(directory, config);
  const client = await openMcpClient(directory, config);
  try {
    return await callback(client, config);
  } finally {
    try { await client.close(); } catch { /* ignore close errors */ }
  }
}

export async function callPoolTool(client, name, args = {}, { timeout = 2_147_483_647 } = {}) {
  const res = await client.callTool({ name, arguments: args }, undefined, { timeout });
  const text = res.content?.[0]?.text;
  let parsed;
  try { parsed = text ? JSON.parse(text) : res.structuredContent?.data; }
  catch {
    // MCP validation/transport errors can be plain text, not our JSON envelope.
    throw new PoolError('TOOL_FAILED', 'MCP yanıtı beklenen JSON biçiminde değil. Araç adını ve argümanlarını kontrol edin.');
  }
  if (res.isError) {
    throw new PoolError(parsed?.error?.code || 'TOOL_FAILED', parsed?.error?.message || 'Havuz işlemi başarısız.');
  }
  return parsed;
}

export async function waitTaskWithReconnect(directory, initialClient, config, taskId, { waitSeconds = 0, sleep = delay } = {}) {
  let client = initialClient;
  let ownsClient = false;
  const getTask = async id => {
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await callPoolTool(client, 'pool_get_task', { taskId: id, compact: true }, { timeout: 8000 });
      } catch (error) {
        if (error instanceof PoolError) throw error;
        lastError = error;
        if (attempt === 4) break;
        if (ownsClient) { try { await client.close(); } catch { /* ignore */ } }
        await sleep(500);
        await ensureDaemon(directory, config);
        client = await openMcpClient(directory, config);
        ownsClient = true;
      }
    }
    throw lastError;
  };
  try {
    return await waitForTask(getTask, taskId, { waitSeconds, sleep });
  } catch (error) {
    if (error instanceof PoolError) throw error;
    return { id: taskId, state: 'unknown', outcomeVerified: false, error: 'STATUS_UNAVAILABLE',
      resume: { tool: 'pool_get_task', arguments: { taskId, compact: true } } };
  } finally {
    if (ownsClient) { try { await client.close(); } catch { /* ignore */ } }
  }
}

export async function runTaskFromCli(directory, options) {
  const waitSeconds = Number(options.waitSeconds ?? 0);
  if (!Number.isInteger(waitSeconds) || waitSeconds < 0 || waitSeconds > Math.floor(2147483647 / 1000))
    throw new PoolError('INVALID_REQUEST', '--wait 0 (süresiz) veya pozitif saniye olmalı ve native timer aralığında kalmalı.');
  const workspace = allowedWorkspace(options.workspace || process.cwd());
  // withMcpClient already ensures the service. Avoid a second owner handshake.
  return withMcpClient(directory, async (client, cfg) => {
    const request = {
      prompt: options.prompt,
      clientLabel: options.clientLabel || 'CLI',
      submitterDescription: options.submitterDescription || 'Yerel CLI istemcisi',
      ...(options.freeOnly ? { freeOnly: true } : {}),
      idempotencyKey: options.idempotencyKey || `cli-${randomUUID()}`,
    };
    let submitted;
    try {
      submitted = options.afterTaskId || options.conversationId
        ? await callPoolTool(client, 'pool_follow_up', { ...request, ...(options.afterTaskId ? { taskId: options.afterTaskId } : {}), ...(options.conversationId ? { conversationId: options.conversationId } : {}), ...(options.timeoutSeconds !== undefined ? { timeoutSeconds: Number(options.timeoutSeconds) } : {}) }, { timeout: 15000 })
        : await callPoolTool(client, 'pool_submit', {
          ...request,
          workspace,
          kind: options.kind || (options.mode === 'execute' ? 'write' : options.mode === 'response' ? 'text' : 'read'),
          ...(options.mode ? { mode: options.mode } : {}),
          ...(options.routeId ? { routeId: options.routeId } : {}),
          ...(options.modelId ? { modelId: options.modelId } : {}),
          ...(options.group ? { group: options.group } : {}),
          ...(options.effort ? { effort: options.effort } : {}),
          ...(options.timeoutSeconds !== undefined ? { timeoutSeconds: Number(options.timeoutSeconds) } : {}),
        }, { timeout: 15000 });
    } catch (error) {
      if (error instanceof PoolError) throw error;
      try {
        submitted = await apiRequest(directory, `/api/tasks/by-key?idempotencyKey=${encodeURIComponent(request.idempotencyKey)}`, { timeoutMs: 8000 });
      } catch {
        return { state: 'unknown', outcomeVerified: false, error: 'SUBMISSION_UNCONFIRMED',
          idempotencyKey: request.idempotencyKey, resume: { tool: 'pool_find_task', arguments: { idempotencyKey: request.idempotencyKey } } };
      }
    }
    if (options.detach) return submitted;
    return waitTaskWithReconnect(directory, client, cfg, submitted.id, { waitSeconds, sleep: delay });
  });
}

export function compareSemver(a, b) {
  const parse = v => String(v || '').replace(/^v/i, '').split('.').map(n => Number.parseInt(n, 10) || 0);
  const pa = parse(a), pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

export function updateNeedsRestart(runningVersion, installedVersion) {
  if (typeof installedVersion !== 'string' || !installedVersion) return false;
  if (typeof runningVersion !== 'string' || !runningVersion) return true;
  return installedVersion !== runningVersion;
}

export function resolveRuntimeRoot(installedRoot = null, {
  platform = process.platform,
  env = process.env,
  home = homedir(),
  execPath = process.execPath,
  exists = existsSync,
} = {}) {
  if (installedRoot) return path.resolve(installedRoot);
  const candidates = [];
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    candidates.push(path.join(appData, 'npm', 'node_modules', 'cli-agent-pool'));
  } else {
    if (env.npm_config_prefix) candidates.push(path.join(env.npm_config_prefix, 'lib', 'node_modules', 'cli-agent-pool'));
    candidates.push(
      path.resolve(path.dirname(execPath), '..', 'lib', 'node_modules', 'cli-agent-pool'),
      '/usr/local/lib/node_modules/cli-agent-pool',
      path.join(home, '.npm-global', 'lib', 'node_modules', 'cli-agent-pool'),
    );
  }
  for (const candidate of candidates) {
    if (exists(path.join(candidate, 'bin', 'pool.js'))) return path.resolve(candidate);
  }
  return repoRootPath;
}

export function readInstalledVersion(installedRoot = null) {
  const activeRoot = resolveRuntimeRoot(installedRoot);
  try {
    return JSON.parse(readFileSync(path.join(activeRoot, 'package.json'), 'utf8')).version || null;
  } catch {
    return null;
  }
}

export async function liveServiceVersion(config, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(`http://127.0.0.1:${config.port}/api/health`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.version === 'string' && data.version ? data.version : null;
  } catch {
    return null;
  }
}

export function pidRunning(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

export function parseSemverTag(tagName) {
  if (typeof tagName !== 'string') return null;
  const raw = tagName.trim();
  const match = /^(v)?(\d+\.\d+\.\d+)$/i.exec(raw);
  if (!match) return null;
  return { tag: raw, version: match[2] };
}

export function findNpmCli(env = process.env) {
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    env.npm_execpath,
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.resolve(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  const entry = candidates.find(candidate => candidate && path.isAbsolute(candidate) && path.basename(candidate) === 'npm-cli.js' && existsSync(candidate));
  if (!entry) throw new PoolError('NPM_REQUIRED', 'Node.js npm-cli.js bulunamadı; otomatik güncelleme için Node.js/npm kurulu olmalı.');
  return entry;
}

const RELEASE_REPO = 'XPersPective/cli-agent-pool';
const MAX_RELEASE_TARBALL_BYTES = 50 * 1024 * 1024;
let remoteUpdateCache = { checkedAt: 0, latestVersion: null, latestTag: null };

export function resetUpdateCache() {
  remoteUpdateCache = { checkedAt: 0, latestVersion: null, latestTag: null };
}

export async function checkUpdateStatus({ runningVersion = version, installedRoot = null, fetchImpl = fetch, checkRemote = true, force = false } = {}) {
  const installedVersion = readInstalledVersion(installedRoot) || runningVersion;
  const restartRequired = updateNeedsRestart(runningVersion, installedVersion);
  let latestVersion = remoteUpdateCache.latestVersion;
  let latestTag = remoteUpdateCache.latestTag;
  const now = Date.now();
  if (checkRemote && (force || now - remoteUpdateCache.checkedAt > 10 * 60_000)) {
    try {
      // Only GitHub semver tags trigger updates; branch pushes and commits are ignored.
      const res = await fetchImpl(`https://api.github.com/repos/${RELEASE_REPO}/tags?per_page=30`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': `cli-agent-pool/${runningVersion}` },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) throw new Error('Tag check failed');
      const tags = await res.json();
      const parsedTags = (Array.isArray(tags) ? tags : [])
        .map(t => parseSemverTag(t?.name))
        .filter(Boolean)
        .sort((a, b) => compareSemver(b.version, a.version));
      if (!parsedTags.length) throw new Error('No valid release tag');
      latestVersion = parsedTags[0].version;
      latestTag = parsedTags[0]?.tag || null;
      remoteUpdateCache = { checkedAt: now, lastSuccess: now, latestVersion, latestTag };
    } catch {
      remoteUpdateCache = { checkedAt: now, lastSuccess: remoteUpdateCache.lastSuccess, latestVersion: null, latestTag: null, checkFailed: true };
      latestVersion = latestTag = null;
    }
  }
  const remoteNewer = Boolean(latestVersion && latestTag && compareSemver(latestVersion, installedVersion || runningVersion) > 0);
  const updateAvailable = restartRequired || remoteNewer;
  const targetVersion = remoteNewer ? latestVersion : installedVersion;
  const targetTag = remoteNewer ? latestTag : null;
  return {
    runningVersion,
    installedVersion,
    latestVersion,
    checkFailed: Boolean(remoteUpdateCache.checkFailed),
    remoteChecked: Boolean(remoteUpdateCache.checkedAt && !remoteUpdateCache.checkFailed),
    latestTag,
    restartRequired,
    remoteNewer,
    updateAvailable,
    targetVersion,
    targetTag,
    checkedAt: remoteUpdateCache.checkedAt ? new Date(remoteUpdateCache.checkedAt).toISOString() : null,
    lastSuccessfulCheckAt: remoteUpdateCache.lastSuccess ? new Date(remoteUpdateCache.lastSuccess).toISOString() : null,
  };
}

export async function installReleaseTag(tagName, {
  fetchImpl = fetch,
  run = spec => runProcess(spec).done,
  npm = null,
  python = undefined,
  expectedSha256 = null,
} = {}) {
  const parsed = parseSemverTag(tagName);
  if (!parsed) throw new PoolError('INVALID_TAG', 'Geçerli bir sürüm etiketi (vX.Y.Z) gerekli.');
  const url = `https://github.com/${RELEASE_REPO}/archive/refs/tags/${parsed.tag}.tar.gz`;
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { 'User-Agent': `cli-agent-pool/${version}` },
      redirect: 'follow',
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new PoolError('UPDATE_DOWNLOAD_FAILED', `Sürüm paketi indirilemedi (${parsed.tag}). İnternet bağlantısını kontrol edin.`);
  }
  if (!response?.ok) {
    throw new PoolError('UPDATE_DOWNLOAD_FAILED', `Sürüm etiketi indirilemedi (${parsed.tag}, HTTP ${response?.status || 'hata'}).`);
  }
  const declaredLength = Number(response.headers?.get?.('content-length') || 0);
  if (declaredLength > MAX_RELEASE_TARBALL_BYTES) {
    throw new PoolError('UPDATE_DOWNLOAD_FAILED', 'İndirilen sürüm paketi beklenen boyut sınırını aştı.');
  }
  const arrayBuffer = await response.arrayBuffer();
  const bytes = Buffer.from(arrayBuffer);
  if (bytes.length < 2 || bytes.length > MAX_RELEASE_TARBALL_BYTES || bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    throw new PoolError('UPDATE_DOWNLOAD_FAILED', `İndirilen sürüm paketi geçerli bir gzip arşivi değil (${parsed.tag}).`);
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const headerDigest = response.headers?.get?.('x-checksum-sha256') || '';
  const targetDigest = (typeof expectedSha256 === 'string' && expectedSha256.trim())
    || (/^[a-f0-9]{64}$/i.test(headerDigest.trim()) ? headerDigest.trim() : '');
  if (targetDigest) {
    if (!/^[a-f0-9]{64}$/i.test(targetDigest) || targetDigest.toLowerCase() !== sha256) {
      throw new PoolError('UPDATE_INTEGRITY_FAILED', `İndirilen sürüm paketinin SHA-256 doğrulaması başarısız oldu (${parsed.tag}).`);
    }
  }

  const npmCli = npm || findNpmCli();
  const tempDir = mkdtempSync(path.join(tmpdir(), 'cli-agent-pool-release-'));
  const tarball = path.join(tempDir, `cli-agent-pool-${parsed.version}.tar.gz`);
  try {
    writeFileSync(tarball, bytes);
    const installRes = await run({
      argv: [process.execPath, npmCli, 'install', '-g', tarball, '--ignore-scripts', '--no-audit', '--no-fund'],
      cwd: tempDir,
      timeoutMs: 180_000,
      ...(python ? { python } : {}),
    });
    if (installRes.code !== 0 || installRes.stopReason) {
      throw new PoolError('PACKAGE_INSTALL_FAILED', `Sürüm ${parsed.tag} global npm kurulumu tamamlanamadı.`);
    }
    const rootRes = await run({
      argv: [process.execPath, npmCli, 'root', '-g'],
      cwd: tempDir,
      timeoutMs: 30_000,
      ...(python ? { python } : {}),
    });
    if (rootRes.code !== 0 || rootRes.stopReason) {
      throw new PoolError('PACKAGE_INSTALL_FAILED', 'Global npm kurulum yolu doğrulanamadı.');
    }
    const globalRoot = rootRes.output.trim();
    const installedRoot = path.resolve(globalRoot, 'cli-agent-pool');
    let manifest;
    try { manifest = JSON.parse(readFileSync(path.join(installedRoot, 'package.json'), 'utf8')); } catch { /* verified below */ }
    if (
      !path.isAbsolute(globalRoot)
      || manifest?.name !== 'cli-agent-pool'
      || manifest?.version !== parsed.version
      || !existsSync(path.join(installedRoot, 'bin', 'pool.js'))
      || !existsSync(path.join(installedRoot, 'skills', 'cli-agent-pool', 'SKILL.md'))
    ) {
      throw new PoolError('PACKAGE_INSTALL_FAILED', `Kurulan paket doğrulanamadı (beklenen: v${parsed.version}, bulunan: v${manifest?.version || 'yok'}).`);
    }
    return { tag: parsed.tag, version: parsed.version, installedRoot, sha256 };
  } finally {
    if (existsSync(tarball)) {
      try { rmSync(tarball, { force: true }); } catch { /* ignore */ }
    }
    try { rmdirSync(tempDir); } catch { /* ignore */ }
  }
}

let activeSelfUpdate = null;

export async function performSelfUpdate(directory, {
  runningVersion = version,
  installedRoot = null,
  python = undefined,
  force = false,
  scheduleOnRestart = true,
  fetchImpl = fetch,
  run = spec => runProcess(spec).done,
  npm = null,
  checkUpdate = checkUpdateStatus,
  installTag = installReleaseTag,
  installDesktop = installDesktopAndSkills,
  scheduleRestart = scheduleServiceRestart,
} = {}) {
  if (activeSelfUpdate) return activeSelfUpdate;
  const work = (async () => {
    const status = await checkUpdate({ runningVersion, installedRoot, fetchImpl, checkRemote: true, force: true });
    if (status.checkFailed && !status.restartRequired) throw new PoolError('UPDATE_CHECK_FAILED', 'Güncelleme denetlenemedi.');
    let activeRoot = installedRoot;
    let downloadedTag = null;
    if (status.remoteNewer && status.targetTag) {
      const downloaded = await installTag(status.targetTag, { fetchImpl, run, npm, python });
      downloadedTag = downloaded.tag;
      activeRoot = downloaded.installedRoot;
    }
    const desktopRes = await installDesktop(directory, activeRoot);
    const resolvedRoot = desktopRes?.runtimePath || activeRoot;
    const installedVersion = desktopRes?.installedVersion || readInstalledVersion(resolvedRoot) || status.installedVersion || runningVersion;
    const restartRequired = updateNeedsRestart(runningVersion, installedVersion);
    let restartScheduled = false;
    if (restartRequired && scheduleOnRestart) {
      const targetBin = resolvedRoot ? path.join(resolvedRoot, 'bin', 'pool.js') : poolBinPath;
      scheduleRestart(directory, targetBin, python, { force });
      restartScheduled = true;
    }
    return {
      updated: true,
      downloadedTag,
      checkFailed: Boolean(status.checkFailed),
      remoteChecked: status.remoteChecked,
      runningVersion,
      latestVersion: status.latestVersion,
      latestTag: status.latestTag,
      ...desktopRes,
      installedVersion,
      restartRequired,
      restartScheduled,
    };
  })();
  activeSelfUpdate = work;
  try { return await work; } finally { activeSelfUpdate = null; }
}

export function createAutoUpdateRunner({
  directory,
  pool,
  runningVersion = version,
  onStatus = () => {},
  checkUpdate = checkUpdateStatus,
  selfUpdate = performSelfUpdate,
  retryDelayMs = 60 * 60_000,
  now = () => Date.now(),
} = {}) {
  const failedAtByVersion = new Map();
  return async function runUpdateCheck() {
    const status = await checkUpdate({ runningVersion, force: true });
    const enriched = { ...status, autoUpdate: Boolean(pool.config.autoUpdate) };
    onStatus(enriched);
    if (!pool.config.autoUpdate) return { status: enriched, action: 'notify_only' };
    if (!status.updateAvailable) return { status: enriched, action: 'up_to_date' };
    const activeCount = pool.active?.size || 0;
    const queuedCount = pool.store?.queued?.()?.length || 0;
    if (activeCount > 0 || queuedCount > 0) {
      return { status: enriched, action: 'deferred_busy', activeCount, queuedCount };
    }
    const targetKey = status.targetVersion || status.latestVersion || 'unknown';
    const lastFailed = failedAtByVersion.get(targetKey) || 0;
    if (lastFailed && now() - lastFailed < retryDelayMs) {
      return { status: enriched, action: 'backoff', targetVersion: targetKey };
    }
    try {
      const result = await selfUpdate(directory, { runningVersion, python: pool.config.python });
      failedAtByVersion.delete(targetKey);
      return { status: enriched, action: 'updated', result };
    } catch (error) {
      failedAtByVersion.set(targetKey, now());
      return { status: enriched, action: 'failed', error: error instanceof Error ? error.message : String(error) };
    }
  };
}

export function scheduleServiceRestart(directory, targetPoolBin = poolBinPath, python = undefined, { force = false } = {}) {
  const entry = targetPoolBin || poolBinPath;
  const argv = [process.execPath, entry, 'restart', ...(force ? ['--force'] : [])];
  spawnDetachedHidden(argv, {
    cwd: directory,
    env: { ...process.env, CLI_AGENT_POOL_HOME: directory },
    ...(python ? { python } : {}),
  });
  return { scheduled: true };
}

export function skillTargets(inventory, previous = []) {
  // A valid inventory is authoritative. Never reactivate disabled integrations.
  const keys = Array.isArray(inventory)
    ? inventory.filter(agent => agent?.installed === true && agent.enabled === true).map(agent => agent.key)
    : previous;
  return [...new Set(keys.filter(key => typeof key === 'string' && /^[a-zA-Z0-9_.-]+$/.test(key)))];
}

export async function installDesktopAndSkills(directory, installedRoot = null, { fixConsole = false } = {}) {
  const config = ensureInitialized(directory, true);
  const daemonInfo = await ensureDaemon(directory, config);
  let remoteInfo = null;
  try { remoteInfo = await ensureRemoteDaemon(directory, { python: config.python, background: true }); } catch { /* optional */ }
  const activeRoot = resolveRuntimeRoot(installedRoot);
  const activePoolBin = path.join(activeRoot, 'bin', 'pool.js');
  const installedVersion = readInstalledVersion(activeRoot);
  const liveVersion = (await liveServiceVersion(config)) || version;
  const consoleHost = fixConsole
    ? await applyWindowsConsoleHostFix(config.python)
    : await windowsConsoleHostStatus(config.python);

  const results = {
    dataDirectory: directory,
    runtimePath: activeRoot,
    endpoint: daemonInfo.endpoint,
    remotePort: remoteInfo?.port || 43128,
    routesConfigured: config.routes.length,
    runningVersion: liveVersion,
    installedVersion,
    restartRequired: updateNeedsRestart(liveVersion, installedVersion),
    windowsConsoleHost: consoleHost,
    desktopShortcut: null,
    startMenuShortcut: null,
    remoteDesktopShortcut: null,
    remoteStartMenuShortcut: null,
    skillsManager: null,
  };

  if (process.platform === 'win32') {
    const launcher = await dashboardExecutable(directory, config.python);
    const quoteArg = value => `"${String(value).replace(/\\+$/, m => m + m)}"`;
    const psScript = [
      "$ErrorActionPreference = 'Stop'",
      '$sh = New-Object -ComObject WScript.Shell',
      "$desktop = [Environment]::GetFolderPath('Desktop')",
      "$startMenu = Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'",
      '$launcher = $env:POOL_SHORTCUT_LAUNCHER',
      '$workDir = $env:POOL_SHORTCUT_WORKDIR',
      '$poolArgs = $env:POOL_SHORTCUT_ARGS',
      '$remoteArgs = $env:POOL_SHORTCUT_REMOTE_ARGS',
      '$icon = "$env:SystemRoot\\System32\\shell32.dll,13"',
      'try {',
      "  $progId = (Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice' -ErrorAction SilentlyContinue).ProgId",
      '  if ($progId) {',
      '    $cmd = (Get-ItemProperty -Path "Registry::HKEY_CLASSES_ROOT\\$progId\\shell\\open\\command" -ErrorAction SilentlyContinue)."(default)"',
      '    if ($cmd -match \'"([^"]+\\.exe)"\') { $browserExe = $Matches[1] } elseif ($cmd -match \'([^\\s"]+\\.exe)\') { $browserExe = $Matches[1] }',
      '    if ($browserExe -and (Test-Path $browserExe)) { $icon = "$browserExe,0" }',
      '  }',
      '} catch {}',
      'foreach ($targetDir in @($desktop, $startMenu)) {',
      '  if ($targetDir -and (Test-Path $targetDir)) {',
      "    $lnkPath = Join-Path $targetDir 'CLI Agent Pool.lnk'",
      '    $sc = $sh.CreateShortcut($lnkPath)',
      '    $sc.TargetPath = $launcher',
      '    $sc.Arguments = $poolArgs',
      '    $sc.WorkingDirectory = $workDir',
      "    $sc.Description = 'CLI Agent Pool - Yerel AI CLI ve Model Havuzu'",
      '    $sc.IconLocation = $icon',
      '    $sc.Save()',
      "    $remoteLnk = Join-Path $targetDir 'CLI Agent Remote.lnk'",
      '    $rsc = $sh.CreateShortcut($remoteLnk)',
      '    $rsc.TargetPath = $launcher',
      '    $rsc.Arguments = $remoteArgs',
      '    $rsc.WorkingDirectory = $workDir',
      "    $rsc.Description = 'CLI Agent Remote - Mobil ve Masaustu Ajan Sohbeti'",
      '    $rsc.IconLocation = $icon',
      '    $rsc.Save()',
      '  }',
      '}',
      '$runtimeDir = [IO.Path]::GetDirectoryName([IO.Path]::GetDirectoryName($launcher))',
      "Write-Output (ConvertTo-Json @{ desktop = (Join-Path $desktop 'CLI Agent Pool.lnk'); startMenu = (Join-Path $startMenu 'CLI Agent Pool.lnk'); remoteDesktop = (Join-Path $desktop 'CLI Agent Remote.lnk'); remoteStartMenu = (Join-Path $startMenu 'CLI Agent Remote.lnk'); runtimeDirectory = $runtimeDir })",
    ].join('\n');
    const shortcutEnv = {
      POOL_SHORTCUT_LAUNCHER: launcher,
      POOL_SHORTCUT_WORKDIR: directory,
      POOL_SHORTCUT_ARGS: `${quoteArg(directory)} ${quoteArg(process.execPath)} ${quoteArg(activePoolBin)}`,
      POOL_SHORTCUT_REMOTE_ARGS: `${quoteArg(directory)} ${quoteArg(process.execPath)} ${quoteArg(activePoolBin)} "remote"`,
    };
    const shortcutRes = await capture(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', psScript], directory, config.python, shortcutEnv);
    if (shortcutRes.code !== 0) throw new PoolError('SHORTCUT_FAILED', 'Windows kisayollari olusturulamadi.');
    if (shortcutRes.code === 0) {
      try {
        const parsed = JSON.parse(shortcutRes.output.trim());
        results.desktopShortcut = parsed.desktop;
        results.startMenuShortcut = parsed.startMenu;
        results.remoteDesktopShortcut = parsed.remoteDesktop;
        results.remoteStartMenuShortcut = parsed.remoteStartMenu;
        if (parsed.runtimeDirectory && !process.env.CLI_AGENT_POOL_HOME) {
          const locator = path.join(homedir(),'.cli-agent-pool');
          mkdirSync(locator,{recursive:true,mode:0o700});
          writeFileSync(path.join(locator,'runtime-path'),parsed.runtimeDirectory+'\n',{mode:0o600});
        }
      } catch {
        results.desktopShortcut = 'CLI Agent Pool.lnk';
      }
    }
  }

  const skillFolder = existsSync(path.join(activeRoot, 'skills', 'cli-agent-pool'))
    ? path.join(activeRoot, 'skills', 'cli-agent-pool')
    : path.join(repoRootPath, 'skills', 'cli-agent-pool');
  const agyConfigSkills = path.join(homedir(), '.gemini', 'config', 'skills');
  if (existsSync(path.join(skillFolder, 'SKILL.md')) && existsSync(agyConfigSkills)) {
    const targetDir = path.join(agyConfigSkills, 'cli-agent-pool');
    mkdirSync(targetDir, { recursive: true });
    writeFileSync(path.join(targetDir, 'SKILL.md'), readFileSync(path.join(skillFolder, 'SKILL.md')));
    if (existsSync(path.join(skillFolder, 'references'))) cpSync(path.join(skillFolder, 'references'), path.join(targetDir, 'references'), { recursive: true });
  }
  const smCli = path.join(homedir(), '.skills-manager', 'bin', process.platform === 'win32' ? 'skills-manager-cli.exe' : 'skills-manager-cli');
  if (existsSync(skillFolder) && existsSync(smCli)) {
    const listRes = await capture([smCli, '--json', 'skills', 'list'], activeRoot, config.python);
    if (listRes.code !== 0) throw new PoolError('SKILL_LIST_FAILED', 'Skills Manager kütüphanesi okunamadı.');
    const existing = JSON.parse(listRes.output).find(skill => skill.name === 'cli-agent-pool');
    let inventory;
    try {
      const result = await capture([smCli, '--json', 'agents', 'list'], activeRoot, config.python);
      if (result.code === 0) inventory = JSON.parse(result.output);
    } catch { /* Older Skills Manager versions may only expose previous deployments. */ }
    const agents = skillTargets(inventory, existing?.deployed_to);
    const installRes = existing
      ? await capture([smCli, '--json', 'skills', 'update', 'cli-agent-pool'], activeRoot, config.python, {}, 60_000)
      : await capture([smCli, '--json', 'skills', 'install', skillFolder, '--local'], activeRoot, config.python, {}, 60_000);
    const installed = installRes.code === 0;
    let deployed = false;
    if (installed) {
      await capture([smCli, '--json', 'presets', 'add-skill', 'Default', 'cli-agent-pool'], activeRoot, config.python);
      if (agents.length) {
        const deployArgs = [smCli, '--json', 'skills', 'deploy', 'cli-agent-pool'];
        for (const agent of agents) deployArgs.push('--agent', agent);
        deployed = (await capture(deployArgs, activeRoot, config.python, {}, 90_000)).code === 0;
      }
    }
    results.skillsManager = { installed, deployed, agentsCount: agents.length, inventoryAvailable: Array.isArray(inventory) };
  }

  return results;
}
