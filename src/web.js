import { workspaceSkills, readWorkspaceSkill } from './skills.js';
import { randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { configView, saveConfig, configSchema, PoolError, dataDirectory } from './config.js';
import { discover, routeCatalog, importDiscoveredRoutes, loginCommands, mergeCatalogModels, routeCommand, accountLoggedIn, routeAccountEmail, quota } from './adapters.js';
import { nextAccountRoute, isolatedLoginRoute, prepareWslProfile, prepareNativeAgyProfile } from './accounts.js';
import { accountProfileAdapters, clearProfileAuth, clearProfileDirectory, wslPrefix, wslLoginPath } from './profiles.js';
import { codexControl } from './codex-control.js';
import { saveSecret, hasSecret, deleteSecret } from './secrets-store.js';
import { childEnvironment, resolveWindowsPython, runProcess } from './process.js';
import { installDesktopAndSkills, performSelfUpdate, scheduleServiceRestart, checkUpdateStatus, readInstalledVersion, updateNeedsRestart, ensureRemoteDaemon, openRemoteWindow, windowsConsoleHostStatus, applyWindowsConsoleHostFix } from './daemon.js';
import { compactModel } from './catalog.js';
import { validateGoogleVerificationUrl } from '../web/pool-state.js';
import { z } from 'zod';

const winLoginScript = fileURLToPath(new URL('./winlogin.py', import.meta.url));

const execPicker = async (file, args, options) => {
  if (options.windowsHide === false && /\.exe$/i.test(file)) {
    const { stdout } = await promisify(execFile)(file, args, {
      cwd: process.cwd(),
      env: options.env,
      encoding: 'utf8',
      timeout: options.timeout,
      maxBuffer: options.maxBuffer,
      windowsHide: false,
    });
    return { stdout };
  }
  const result = await runProcess({ argv: [file, ...args], cwd: process.cwd(), extraEnv: options.env, timeoutMs: options.timeout, maxBytes: options.maxBuffer, windowsHide: options.windowsHide }).done;
  if (result.code !== 0 || result.stopReason) throw new Error('Picker process failed');
  return { stdout: result.output };
};

export async function pickWindowsFolder(initialPath = '', { run = execPicker, platform = process.platform, directory = dataDirectory() } = {}) {
  if (platform !== 'win32') throw new PoolError('PICKER_UNAVAILABLE', 'Windows klasör seçicisi yalnızca Windows üzerinde kullanılabilir.');
  const source = readFileSync(new URL('./folder-picker.cs', import.meta.url));
  const digest = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const cache = path.join(directory, 'ui');
  const executable = path.join(cache, `folder-picker-${digest}.exe`);
  const env = childEnvironment({ CLI_AGENT_POOL_PICKER_START: initialPath });
  if (!existsSync(executable)) {
    mkdirSync(cache, { recursive: true, mode: 0o700 });
    const filename = path.join(cache, `folder-picker-${digest}.cs`);
    writeFileSync(filename, source, { mode: 0o600 });
    const compiler = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    try { await run(compiler, ['/nologo', '/target:winexe', `/out:${executable}`, '/reference:System.Web.Extensions.dll', '/reference:System.Windows.Forms.dll', filename], { env, windowsHide: true, timeout: 30000, maxBuffer: 16384 }); }
    catch { throw new PoolError('PICKER_FAILED', 'Windows klasör seçicisi hazırlanamadı.'); }
  }
  let result;
  // The GUI helper uses the Windows shell dialog; its supervisor owns and retires the process tree.
  try { result = await run(executable, [], { env, windowsHide: false, encoding: 'utf8', timeout: 180_000, maxBuffer: 16384 }); }
  catch { throw new PoolError('PICKER_FAILED', 'Windows klasör seçicisi tamamlanamadı. Yeniden deneyin.'); }
  let selected;
  try { selected = JSON.parse(result.stdout).path; } catch { throw new PoolError('PICKER_FAILED', 'Windows klasör seçicisi geçerli sonuç döndürmedi.'); }
  if (selected == null) return { path: null };
  if (typeof selected !== 'string' || !path.isAbsolute(selected)) throw new PoolError('INVALID_WORKSPACE', 'Geçerli bir klasör seçin.');
  const actual = realpathSync(selected);
  if (!statSync(actual).isDirectory()) throw new PoolError('INVALID_WORKSPACE', 'Bir klasör seçin.');
  return { path: actual };
}

export async function openCliLogin(route, { platform = process.platform, run = promisify(execFile), directory = dataDirectory(), prepare = prepareWslProfile, python = 'python' } = {}) {
  const command = loginCommands[route.adapter];
  if (route.api || !command || ['custom','lmstudio','ollama'].includes(route.adapter)) throw new PoolError('LOGIN_UNAVAILABLE', 'Bu bağlantının anahtar veya yerel uygulama ayarlarını Ayarlar ekranından düzenleyin.');
  // Each account profile logs in through its own CLI process: profile env for
  // Codex/Claude, the profile HOME inside WSL for Antigravity.
  const { argv: base, env: profileEnv } = route.runtime === 'wsl' ? { argv: [...wslPrefix(route), `PATH=${wslLoginPath(route)}`, route.executable], env: {} } : routeCommand(route, directory);
  const argv = [...base, ...command.split(' ').slice(1)];
  if (route.runtime === 'wsl' && platform === 'win32') await prepare(route, python, directory);
  else if (route.adapter === 'agy' && route.profile && platform === 'win32') {
    try { prepareNativeAgyProfile(route, directory); } catch {}
  }
  const prefix = Object.entries(profileEnv).map(([key, value]) => `${key}="${value}" `).join('');
  if (platform !== 'win32') return { opened: false, message: `Terminalde ${prefix}${command} çalıştırın, girişten sonra Kontrol et düğmesine basın.` };
  if (argv.some(arg => /["\r\n\u0000]/.test(arg))) throw new PoolError('LOGIN_UNAVAILABLE', `Terminalde ${command} çalıştırın.`);
  // Fixed platform helper only: arguments travel as JSON data, never executable shell text.
  // winlogin.py invokes CreateProcessW with lpDesktop="WinSta0\\Default" and CREATE_NEW_CONSOLE
  // so the CLI sign-in terminal is always visible even when the daemon runs on an off-screen desktop.
  const launcher = resolveWindowsPython(python, { platform, preferWindowless: true });
  try {
    const result = await run(launcher, [winLoginScript], {
      cwd: homedir(),
      env: childEnvironment({ ...profileEnv, CLI_AGENT_POOL_LOGIN_ARGV: JSON.stringify({ file: argv[0], arguments: argv.slice(1) }) }),
      windowsHide: true,
      timeout: 15000,
      maxBuffer: 4096,
    });
    if (!JSON.parse(result.stdout).opened) throw new Error('Not opened');
  } catch {
    const winEnvHint = Object.entries(profileEnv).map(([key, value]) => `$env:${key}="${value}"; `).join('');
    throw new PoolError('LOGIN_FAILED', `Giriş penceresi açılamadı. Terminalde ${winEnvHint}${command} çalıştırın.`);
  }
  return { opened: true, message: 'Resmî CLI giriş penceresi açıldı. Girişi orada tamamlayıp Kontrol et düğmesine basın.' };
}

export async function openDefaultBrowserUrl(url, { platform = process.platform, run = promisify(execFile), python = 'python' } = {}) {
  const safeUrl = validateGoogleVerificationUrl(url);
  if (!safeUrl) throw new PoolError('INVALID_URL', 'Yalnızca geçerli https://accounts.google.com doğrulama bağlantıları açılabilir.');
  if (platform === 'win32') {
    const launcher = resolveWindowsPython(python, { platform, preferWindowless: true });
    try {
      const result = await run(launcher, [winLoginScript], {
        cwd: homedir(),
        env: childEnvironment({ CLI_AGENT_POOL_LOGIN_ARGV: JSON.stringify({ action: 'open_url', url: safeUrl }) }),
        windowsHide: true,
        timeout: 15000,
        maxBuffer: 4096,
      });
      if (!JSON.parse(result.stdout).opened) throw new Error('Not opened');
    } catch {
      throw new PoolError('BROWSER_OPEN_FAILED', 'Varsayılan tarayıcıda doğrulama sayfası açılamadı.');
    }
    return { opened: true, url: safeUrl };
  }
  const opener = platform === 'darwin' ? 'open' : 'xdg-open';
  try {
    await run(opener, [safeUrl], { cwd: homedir(), env: childEnvironment(), timeout: 15000, maxBuffer: 4096 });
  } catch {
    throw new PoolError('BROWSER_OPEN_FAILED', 'Varsayılan tarayıcıda doğrulama sayfası açılamadı.');
  }
  return { opened: true, url: safeUrl };
}

function annotateView(view, directory) {
  return {
    ...view,
    secretStates: Object.fromEntries(view.config.routes.map(route => [
      route.id,
      route.api?.secretRef ? hasSecret(directory, route.api.secretRef) : false,
    ])),
  };
}

// Private management operations; caller relay state lives outside Pool.
const ownerDirectorOperations = Object.assign(Object.create(null), {
  preflight: (pool, body) => pool.preflight(body.input || {}),
  submit_director: (pool, body) => pool.submitDirector(body.input || {}),
});

export function managementOperation(pool, management, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PoolError('INVALID_OPERATION', 'Geçersiz yönetim işlemi.');
  if (typeof body.operation === 'string' && Object.hasOwn(ownerDirectorOperations, body.operation)) return ownerDirectorOperations[body.operation](pool, body);
  if (body.operation === 'clear_history') return pool.store.clearHistory(z.enum(['all', 'succeeded', 'failed']).default('all').parse(body.category));
  if (body.operation === 'delete_task') {
    const hook = pool.store.hook?.(body.taskId);
    if (hook && hook.state !== 'done') return { removed: 0 };
    return pool.deleteTask ? pool.deleteTask(body.taskId) : pool.store.deleteTask(body.taskId);
  }
  if (body.operation === 'resolve') return pool.resolveInspected({ taskId: body.taskId, reviewed: body.reviewed, note: body.note });
  if (body.operation === 'refresh_route_auth') {
    const route = pool.config.routes.find(item => item.id === body.routeId);
    if (!route) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
    pool.verifiedAuth?.clear?.();
    return pool.getQuota(route.id, true);
  }
  if (body.operation === 'login_route') {
    const view = configView(management.directory);
    const route = view.config.routes.find(item => item.id === body.routeId);
    if (!route) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
    pool.verifiedAuth?.clear?.();
    try {
      if (pool.store.quota?.(route.id)?.status === 'auth_required') pool.store.deleteQuota?.(route.id);
    } catch { /* best-effort */ }
    return openCliLogin(route, { directory: management.directory, python: pool.config.python });
  }
  if (body.operation === 'shutdown') {
    const activeCount = pool.active?.size || 0;
    if (activeCount > 0 && !body.force) {
      return { stopping: false, confirmRequired: true, activeCount, message: `${activeCount} çalışan görev var.` };
    }
    setTimeout(() => { void management.onShutdown?.(); }, 100).unref?.();
    return { stopping: true, activeCount, message: 'CLI Agent Pool servisi güvenli şekilde kapatıldı.' };
  }
  if (body.operation === 'catalog_models') {
    const duplicateRoutes = typeof pool.duplicateRouteMap === 'function' ? pool.duplicateRouteMap() : new Map();
    return pool.catalogModels()
      .filter(m => m.enabled && !duplicateRoutes.has(m.routeId))
      .map(m => compactModel(pool, m));
  }
  if (body.operation === 'save') {
    if (body.config?.port !== pool.config.port || body.config?.python !== pool.config.python) throw new PoolError('RESTART_REQUIRED', 'Port veya Python yolunu değiştirmek için servisi durdurup yerel ayarları değiştirin.');
    // Validate config and revision before mutating secrets on disk.
    configSchema.parse(body.config);
    if (configView(management.directory).revision !== body.revision) throw new PoolError('CONFIG_CONFLICT', 'Ayarlar başka bir yerde değişti. Yenileyip tekrar kaydedin.');
    if (body.secrets && typeof body.secrets === 'object') {
      for (const [secretRef, value] of Object.entries(body.secrets)) {
        if (typeof value === 'string' && value.trim()) saveSecret(management.directory, secretRef, value);
      }
    }
    pool.config = saveConfig(management.directory, body.config, body.revision);
    pool.schedule();
  } else if (body.operation !== 'get') throw new PoolError('INVALID_OPERATION', 'Geçersiz yönetim işlemi.');
  return annotateView(configView(management.directory), management.directory);
}

const SESSION_COOKIE_MAX_AGE = 31536000; // 365 days (within Chromium's 400-day cap)
const SESSION_REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function browserUI(pool, management, { openLogin = openCliLogin, openUrl = openDefaultBrowserUrl, refreshIntervalMs = SESSION_REFRESH_INTERVAL_MS } = {}) {
  let folderPicker = null;
  const pendingAccounts = new Map();
  const pendingSwitches = new Map();
  const cleanupUnusedProfile = (routes, candidate) => {
    if (!candidate?.profile || candidate.runtime === 'wsl') return;
    if ((routes || []).some(route => route.adapter === candidate.adapter && route.profile === candidate.profile && route.runtime !== 'wsl')) return;
    clearProfileDirectory(candidate, management.directory);
  };
  const resolveRouteEmail = async route => {
    const cached = pool.store.quota(route.id)?.email;
    if (cached) return cached;
    const fromFile = routeAccountEmail(route, management.directory);
    if (fromFile) return fromFile;
    if (route.adapter === 'agy' && !route.api) {
      try {
        const snapshot = await quota(route, management.directory, pool.config.python, management.directory);
        if (snapshot?.email) {
          return snapshot.email;
        }
      } catch {}
    }
    return null;
  };
  const findDuplicateEmailRoute = async (routes, candidate, candidateEmail, excludeRouteId = null) => {
    if (!candidateEmail) return null;
    const target = candidateEmail.toLowerCase();
    for (const route of routes) {
      if (route.adapter !== candidate.adapter || route.api || route.id === excludeRouteId) continue;
      const existingEmail = await resolveRouteEmail(route);
      if (existingEmail && existingEmail.toLowerCase() === target) return route;
    }
    return null;
  };
  const liveCatalogAdapters = new Set(['codex', 'claude', 'agy', 'qoder', 'opencode', 'mimo', 'lmstudio', 'ollama']);
  const prepareCatalogRoute = async route => {
    if (route.runtime === 'wsl') await prepareWslProfile(route, pool.config.python, management.directory);
    else if (route.adapter === 'agy' && route.profile) {
      try { prepareNativeAgyProfile(route, management.directory); } catch {}
    }
  };
  const catalogFor = async route => {
    const cwd = management.directory;
    if (route.adapter === 'codex' && !route.api) {
      try { return await codexControl(route, cwd, pool.config.python, 'models', management.directory); }
      catch { return routeCatalog(route, cwd, pool.config.python, management.directory); }
    }
    return routeCatalog(route, cwd, pool.config.python, management.directory);
  };
  let launchToken = randomBytes(32).toString('hex');
  let cachedUpdateStatus = null;
  let cachedInstalled = null;
  let cachedInstalledAt = 0;
  let cachedInstalledVer = null;
  let cachedInstalledVerAt = 0;
  let cachedConfigRev = null;
  let cachedConfigStamp = '';
  const cachedEmails = new Map();
  let lastAuthorizedAt = 0;
  let lastUnauthorizedAt = 0;
  const refreshedAt = new Map();
  const invalidateDiscoveryCache = () => { cachedInstalled = null; cachedInstalledAt = 0; };
  const invalidateConfigCache = () => { cachedConfigRev = null; cachedConfigStamp = ''; };
  const invalidateEmailCache = routeId => { if (routeId) cachedEmails.delete(routeId); else cachedEmails.clear(); };
  const installedList = () => {
    const now = Date.now();
    if (cachedInstalled && now - cachedInstalledAt < 60_000) return cachedInstalled;
    cachedInstalled = discover();
    cachedInstalledAt = now;
    return cachedInstalled;
  };
  const installedVersionCached = () => {
    const now = Date.now();
    if (cachedInstalledVer !== null && now - cachedInstalledVerAt < 30_000) return cachedInstalledVer;
    cachedInstalledVer = readInstalledVersion() || '';
    cachedInstalledVerAt = now;
    return cachedInstalledVer;
  };
  const configRevisionCached = () => {
    const configPath = path.join(management.directory, 'config.json');
    try {
      const st = statSync(configPath);
      const stamp = `${st.mtimeMs}:${st.size}`;
      if (cachedConfigRev && cachedConfigStamp === stamp) return cachedConfigRev;
      cachedConfigRev = configView(management.directory).revision;
      cachedConfigStamp = stamp;
      return cachedConfigRev;
    } catch {
      return configView(management.directory).revision;
    }
  };
  const routeEmailCached = route => {
    const now = Date.now();
    const hit = cachedEmails.get(route.id);
    if (hit && now - hit.at < 30_000) return hit.value;
    const value = routeAccountEmail(route, management.directory) || null;
    cachedEmails.set(route.id, { value, at: now });
    return value;
  };
  const cookieSecret = createHmac('sha256', Buffer.from(management.token, 'hex')).update('cli-agent-pool-browser-cookie-v1').digest();
  const assets = new Map([
    ['/categories.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/categories.js', import.meta.url))]],
    ['/i18n.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/i18n.js', import.meta.url))]],
    ['/capabilities.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/capabilities.js', import.meta.url))]],
    ['/dialogs.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/dialogs.js', import.meta.url))]],
    ['/', ['text/html; charset=utf-8', readFileSync(new URL('../web/index.html', import.meta.url))]],
    ['/pool-state.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/pool-state.js', import.meta.url))]],
    ['/ui-catalog.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/ui-catalog.js', import.meta.url))]],
    ['/view-focus.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/view-focus.js', import.meta.url))]],
    ['/app.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/app.js', import.meta.url))]],
    ['/tokens.css', ['text/css; charset=utf-8', readFileSync(new URL('../web/tokens.css', import.meta.url))]],
    ['/ui-catalog.css', ['text/css; charset=utf-8', readFileSync(new URL('../web/ui-catalog.css', import.meta.url))]],
    ['/style.css', ['text/css; charset=utf-8', readFileSync(new URL('../web/style.css', import.meta.url))]],
  ]);
  const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const sign = payload => createHmac('sha256', cookieSecret).update(payload).digest('hex');
  const formatSessionCookie = (port, sessionId) =>
    `pool_${port}=v2.${sessionId}.${sign(`${port}:v2:${sessionId}`)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE}`;
  const markRefreshed = sessionId => {
    if (refreshedAt.size >= 128 && !refreshedAt.has(sessionId)) {
      const oldest = refreshedAt.keys().next().value;
      if (oldest) refreshedAt.delete(oldest);
    }
    refreshedAt.set(sessionId, Date.now());
  };
  const parseSession = (req, port) => {
    const cookie = (req.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith(`pool_${port}=`));
    if (!cookie) return null;
    const raw = cookie.slice(cookie.indexOf('=') + 1);
    const parts = raw.split('.');
    if (parts.length === 3 && parts[0] === 'v2') {
      const [, sessionId, mac] = parts;
      if (/^[a-f0-9]{32}$/.test(sessionId) && equal(mac, sign(`${port}:v2:${sessionId}`))) {
        return { version: 2, sessionId };
      }
      return null;
    }
    // Legacy v1 timestamped cookie (<13-digit-expires>.<hmac>): accept while valid and upgrade seamlessly to v2.
    if (parts.length === 2) {
      const [expires, mac] = parts;
      if (/^\d{13}$/.test(expires) && Number(expires) > Date.now() && equal(mac, sign(`${port}:${expires}`))) {
        return { version: 1, sessionId: null };
      }
    }
    return null;
  };
  const renewalCookie = (req, port, force = false) => {
    const session = parseSession(req, port);
    if (!session) return null;
    if (session.version === 1) {
      const id = randomBytes(16).toString('hex');
      markRefreshed(id);
      return formatSessionCookie(port, id);
    }
    const last = refreshedAt.get(session.sessionId) || 0;
    if (force || Date.now() - last >= refreshIntervalMs) {
      markRefreshed(session.sessionId);
      return formatSessionCookie(port, session.sessionId);
    }
    return null;
  };
  return {
    launchURL(port) {
      if (!launchToken) launchToken = randomBytes(32).toString('hex');
      return `http://127.0.0.1:${port}/?token=${launchToken}`;
    },
    authorized(req, port) {
      return Boolean(parseSession(req, port));
    },
    noteAuth(ok) {
      if (ok) lastAuthorizedAt = Date.now();
      else lastUnauthorizedAt = Date.now();
    },
    needsReauth() {
      return lastUnauthorizedAt > lastAuthorizedAt;
    },
    refreshCookie(req, port, force = false) {
      return renewalCookie(req, port, force);
    },
    setUpdateStatus(status) {
      if (status && typeof status === 'object') {
        cachedUpdateStatus = status;
        if (status.installedVersion) {
          cachedInstalledVer = status.installedVersion;
          cachedInstalledVerAt = Date.now();
        }
      }
    },
    serve(req, res, port) {
      let url;
      try { url = new URL(req.url, `http://127.0.0.1:${port}`); } catch { return false; }
      if ((req.method !== 'GET' && req.method !== 'HEAD') || !assets.has(url.pathname)) return false;
      const pairing = url.searchParams.get('token');
      if (url.pathname === '/' && pairing) {
        const purpose = String(req.headers['sec-purpose'] || req.headers.purpose || req.headers['x-purpose'] || '').toLowerCase();
        if (req.method === 'HEAD' || /prefetch|preview|prerender/.test(purpose)) {
          res.writeHead(204, { 'Cache-Control': 'no-store' });
          res.end(); return true;
        }
        if (launchToken && equal(pairing, launchToken)) {
          launchToken = null;
          const sessionId = randomBytes(16).toString('hex');
          markRefreshed(sessionId);
          lastAuthorizedAt = Date.now();
          res.writeHead(303, { Location: '/', 'Set-Cookie': formatSessionCookie(port, sessionId), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
          res.end(); return true;
        }
        if (parseSession(req, port)) {
          lastAuthorizedAt = Date.now();
          const renewed = renewalCookie(req, port, true);
          res.writeHead(303, { Location: '/', ...(renewed ? { 'Set-Cookie': renewed } : {}), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
          res.end(); return true;
        }
      }
      if (req.method !== 'GET') return false;
      if (!parseSession(req, port)) {
        lastUnauthorizedAt = Date.now();
        res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Yönetim ekranını masaüstü kısayolundan veya "cli-agent-pool open" komutuyla açın.'); return true;
      }
      lastAuthorizedAt = Date.now();
      const renewed = url.pathname === '/' ? renewalCookie(req, port, true) : null;
      const [type, bytes] = assets.get(url.pathname);
      res.writeHead(200, {
        'Content-Type': type, ...(renewed ? { 'Set-Cookie': renewed } : {}), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      });
      res.end(bytes); return true;
    },
    async operation(body) {
      const { operation, payload = {} } = body;
      if (operation === 'history_page') {
        const { offset } = z.object({ offset: z.number().int().min(0).max(1_000_000) }).strict().parse(payload);
        const rows = pool.list(101, offset, true);
        return { tasks: rows.slice(0, 100), hasMore: rows.length > 100 };
      }
      if (operation === 'snapshot') {
        const resolvedEmails = new Map();
        const quotas = Object.fromEntries(pool.config.routes.map(route => {
          const cached = pool.store.quota(route.id);
          const email = cached?.email || routeEmailCached(route);
          if (email) resolvedEmails.set(route.id, email);
          return [route.id, cached ? (email && !cached.email ? { ...cached, email } : cached) : null];
        }).filter(([, q]) => q));
        const installedVersion = installedVersionCached() || version;
        const restartRequired = updateNeedsRestart(version, installedVersion);
        const autoUpdate = Boolean(pool.config.autoUpdate);
        const updateStatus = cachedUpdateStatus
          ? {
            ...cachedUpdateStatus,
            runningVersion: version,
            installedVersion,
            restartRequired,
            autoUpdate,
            updateAvailable: Boolean(restartRequired || cachedUpdateStatus.remoteNewer),
            targetVersion: cachedUpdateStatus.remoteNewer ? cachedUpdateStatus.latestVersion : installedVersion,
          }
          : {
            runningVersion: version,
            installedVersion,
            latestVersion: null,
            remoteChecked: false,
            latestTag: null,
            targetTag: null,
            restartRequired,
            remoteNewer: false,
            autoUpdate,
            updateAvailable: restartRequired,
            targetVersion: installedVersion,
          };
        const duplicateRoutes = typeof pool.duplicateRouteMap === 'function' ? pool.duplicateRouteMap() : new Map();
        const quotasWithDup = Object.fromEntries(pool.config.routes.map(route => {
          const base = quotas[route.id] || null;
          const dupOf = duplicateRoutes.get(route.id);
          if (!dupOf) return [route.id, base];
          return [route.id, {
            ...(base || { connection: route.id, windows: [], observedAt: new Date().toISOString() }),
            status: 'duplicate_account',
            duplicateOf: dupOf,
            note: `Paylaşımlı masaüstü oturumu ${dupOf} ile aynı hesaba geçti; kopya modeller otomatik gizlendi. Ayrı kalıcı hesap için "İzole oturuma geç / Giriş yap" kullanın.`,
          }];
        }));
        return {
          version,
          updateStatus,
          revision: configRevisionCached(),
          connections: pool.config.routes.map(route => {
            const { id, adapter, enabled, billing, autoSelect, api, profile, runtime } = route;
            const email = quotasWithDup[id]?.email || resolvedEmails.get(id) || null;
            const duplicateOf = duplicateRoutes.get(id) || null;
            return {
              id, adapter, enabled, billing, account: profile || 'default', runtime: runtime || 'native',
              ...(email ? { email } : {}),
              ...(duplicateOf ? { duplicateOf } : {}),
              autoSelect: autoSelect ?? (billing !== 'paid_api'),
              protocol: api?.protocol || null,
              baseUrl: api?.baseUrl || null,
              hasSecret: api?.secretRef ? hasSecret(management.directory, api.secretRef) : false,
              loginCommand: loginCommands[adapter],
            };
          }),
          quotas: quotasWithDup,
          models: pool.models(),
          tasks: pool.list(160,0,true),
          installed: installedList(),
          workspaceRoots: pool.config.workspaceRoots,
          categories: pool.config.categories,
        };
      }
      if (operation === 'clear_history') {
        if (payload.includeReview === true && pool.store.list) {
          for (const held of pool.store.list(500).filter(t => t.state === 'needs_review' && !pool.active?.has(t.id))) {
            try {
              if (pool.resolveInspected) pool.resolveInspected({ taskId: held.id, reviewed: true, note: 'Yönetim panelinden toplu temizleme ile kapatıldı.' });
              else pool.store.update(held.id, 'cancelled', held.result || 'İnceleme yönetim panelinden kapatıldı.', held.error ?? null);
            } catch {}
          }
        }
        return managementOperation(pool, management, { operation, category: payload.category });
      }
      if (operation === 'resolve') {
        return managementOperation(pool, management, { operation: 'resolve', taskId: payload.taskId, reviewed: true, note: payload.note || 'Yönetim panelinden incelenerek kapatıldı.' });
      }
      if (operation === 'delete_task') {
        const hook = pool.store.hook?.(payload.taskId);
        if (hook && hook.state !== 'done') return { removed: 0 };
        if (payload.resolveFirst === true && pool.store.get?.(payload.taskId)?.state === 'needs_review' && !pool.active?.has(payload.taskId)) {
          try {
            if (pool.resolveInspected) pool.resolveInspected({ taskId: payload.taskId, reviewed: true, note: 'Yönetim panelinden incelenerek silindi.' });
            else pool.store.update(payload.taskId, 'cancelled', 'İnceleme yönetim panelinden kapatıldı.', null);
          } catch {}
        }
        return pool.deleteTask ? pool.deleteTask(payload.taskId) : pool.store.deleteTask(payload.taskId);
      }
      if (operation === 'acknowledge_new_models') {
        // Owner has seen the newly discovered models: drop their "new" flag; nothing else changes.
        const view = configView(management.directory);
        let cleared = 0;
        for (const route of view.config.routes) {
          if (payload.routeId && route.id !== payload.routeId) continue;
          for (const model of route.models) if (model.isNew) { delete model.isNew; cleared++; }
        }
        if (cleared) {
          pool.config = saveConfig(management.directory, view.config, view.revision);
          invalidateConfigCache();
        }
        return { ...annotateView(configView(management.directory), management.directory), cleared };
      }
      if (operation === 'delete_route') {
        const routeId = payload.routeId;
        if (typeof routeId !== 'string' || !routeId) throw new PoolError('INVALID_REQUEST', 'Silinecek bağlantıyı seçin.');
        const view = configView(management.directory);
        const deletedRoute = view.config.routes.find(route => route.id === routeId);
        if (!deletedRoute) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
        const active = (pool.list?.(500, 0, true) || []).some(task => task.routeId === routeId && ['queued', 'starting', 'running', 'cancelling', 'needs_review'].includes(task.state)) ||
          (pool.store.held?.() || []).some(held => { try { return JSON.parse(pool.store.get(held.id)?.request || '{}').routeId === routeId; } catch { return false; } });
        if (active) throw new PoolError('ROUTE_BUSY', `${routeId} üzerinde çalışan, bekleyen veya inceleme bekleyen görev var. Önce görevi kapatın.`);
        const nextRoutes = view.config.routes.filter(route => route.id !== routeId);
        const nextFilters = (view.config.modelFilters || []).filter(rule => rule.routeId !== routeId);
        pool.config = saveConfig(management.directory, { ...view.config, routes: nextRoutes, modelFilters: nextFilters }, view.revision);
        try { pool.store.deleteQuota?.(routeId); } catch {}
        pendingAccounts.delete(routeId);
        pendingSwitches.delete(routeId);
        cleanupUnusedProfile(nextRoutes, deletedRoute);
        if (deletedRoute.api?.secretRef && !nextRoutes.some(item => item.api?.secretRef === deletedRoute.api.secretRef)) {
          try { deleteSecret(management.directory, deletedRoute.api.secretRef); } catch { /* best-effort */ }
        }
        pool.schedule();
        invalidateConfigCache();
        invalidateEmailCache(routeId);
        return { ...annotateView(configView(management.directory), management.directory), deletedRoute: routeId };
      }
      if (operation === 'settings') return managementOperation(pool, management, { operation: 'get' });
      if (operation === 'pick_folder') {
        const initial = payload.path ?? '';
        if (typeof initial !== 'string' || initial.length > 4096 || /[\u0000-\u001f]/.test(initial) || (initial && !path.isAbsolute(initial))) throw new PoolError('INVALID_WORKSPACE', 'Geçerli bir klasör yolu girin.');
        if (folderPicker) throw new PoolError('PICKER_BUSY', 'Windows klasör seçme penceresi zaten açık.');
        folderPicker = pickWindowsFolder(initial, { directory: management.directory });
        try { return await folderPicker; } finally { folderPicker = null; }
      }
      if (operation === 'login') {
        const view = configView(management.directory);
        const route = view.config.routes.find(route => route.id === payload.routeId);
        if (!route) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
        if (payload.isolated === true && !route.api && route.runtime !== 'wsl' && accountProfileAdapters.has(route.adapter)) {
          const existingPending = pendingSwitches.get(route.id);
          const extraUsed = [
            ...pendingAccounts.values(),
            ...[...pendingSwitches.entries()].filter(([id]) => id !== route.id).map(([, item]) => item),
          ]
            .filter(item => item.adapter === route.adapter)
            .map(item => item.profile);
          const reusePending = Boolean(
            existingPending
            && existingPending.adapter === route.adapter
            && existingPending.profile
            && !view.config.routes.some(item => item.adapter === route.adapter && item.profile === existingPending.profile),
          );
          const staging = reusePending ? existingPending : isolatedLoginRoute(view.config, route.id, extraUsed);
          if (!reusePending) cleanupUnusedProfile(view.config.routes, staging);
          if (staging.adapter === 'agy') prepareNativeAgyProfile(staging, management.directory);
          const opened = await openLogin(staging, { directory: management.directory, python: pool.config.python, prepare: async () => {} });
          pendingSwitches.set(route.id, staging);
          return { pending: route.id, profile: staging.profile, isolated: true, opened: opened.opened, message: opened.message };
        }
        pool.verifiedAuth?.clear?.();
        try {
          if (pool.store.quota?.(route.id)?.status === 'auth_required') pool.store.deleteQuota?.(route.id);
        } catch { /* best-effort */ }
        return openLogin(route, { directory: management.directory, python: pool.config.python });
      }
      if (operation === 'open_verification') {
        const rawUrl = typeof payload.url === 'string' && payload.url
          ? payload.url
          : (typeof payload.routeId === 'string' ? pool.store.quota?.(payload.routeId)?.verificationUrl : '');
        return openUrl(rawUrl, { python: pool.config.python });
      }
      if (operation === 'finish_switch') {
        const candidate = pendingSwitches.get(payload.routeId);
        if (!candidate) throw new PoolError('NO_PENDING_ACCOUNT', 'Bekleyen hesap değişimi yok.');
        if (!await accountLoggedIn(candidate, management.directory, pool.config.python, management.directory)) return { pending: payload.routeId };
        const view = configView(management.directory);
        const target = view.config.routes.find(route => route.id === payload.routeId);
        if (!target) {
          cleanupUnusedProfile(view.config.routes, candidate);
          pendingSwitches.delete(payload.routeId);
          throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
        }
        const candidateEmail = await resolveRouteEmail(candidate);
        const duplicate = await findDuplicateEmailRoute(view.config.routes, candidate, candidateEmail, target.id);
        if (duplicate) {
          cleanupUnusedProfile(view.config.routes, candidate);
          pendingSwitches.delete(payload.routeId);
          throw new PoolError('DUPLICATE_ACCOUNT', `Bu hesap (${candidateEmail}) zaten ${duplicate.id} bağlantısında ekli. Kopya hesap bağlanmadı.`);
        }
        if (candidate.adapter === 'agy' && candidate.runtime !== 'wsl') {
          try { prepareNativeAgyProfile(candidate, management.directory); } catch {}
        }
        const previous = structuredClone(target);
        target.profile = candidate.profile;
        delete target.runtime;
        delete target.wsl;
        pool.config = saveConfig(management.directory, view.config, view.revision);
        try { pool.store.deleteQuota?.(target.id); } catch {}
        pendingSwitches.delete(payload.routeId);
        cleanupUnusedProfile(pool.config.routes, previous);
        pool.schedule();
        invalidateConfigCache();
        invalidateEmailCache(target.id);
        return { ...annotateView(configView(management.directory), management.directory), switchedRoute: target.id, profile: target.profile, ...(candidateEmail ? { email: candidateEmail } : {}) };
      }
      if (operation === 'logout_route') {
        const routeId = payload.routeId;
        const route = pool.config.routes.find(item => item.id === routeId);
        if (!route) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
        if (!route.profile || route.api || route.runtime === 'wsl') throw new PoolError('LOGOUT_UNSUPPORTED', 'Yalnızca izole hesap profillerinin oturumu buradan kapatılabilir.');
        const active = (pool.list?.(500, 0, true) || []).some(task => task.routeId === routeId && ['queued', 'starting', 'running', 'cancelling', 'needs_review'].includes(task.state));
        if (active) throw new PoolError('ROUTE_BUSY', `${routeId} üzerinde çalışan veya bekleyen görev var.`);
        clearProfileAuth(route, management.directory);
        pool.verifiedAuth?.clear?.();
        try { pool.store.deleteQuota?.(routeId); } catch {}
        invalidateEmailCache(routeId);
        return { ...annotateView(configView(management.directory), management.directory), loggedOutRoute: routeId };
      }
      if (operation === 'add_account') {
        const view = configView(management.directory);
        // Step 1: open the official sign-in for a new profile. Nothing is saved yet.
        const baseRoute = view.config.routes.find(item => item.id === payload.routeId);
        const existingPending = pendingAccounts.get(payload.routeId);
        const extraUsed = baseRoute ? [
          ...[...pendingAccounts.entries()].filter(([id]) => id !== payload.routeId).map(([, item]) => item),
          ...pendingSwitches.values(),
        ]
          .filter(item => item.adapter === baseRoute.adapter)
          .map(item => item.profile) : [];
        const reusePending = Boolean(
          existingPending
          && baseRoute
          && existingPending.adapter === baseRoute.adapter
          && existingPending.profile
          && !view.config.routes.some(item => item.id === existingPending.id || (item.adapter === existingPending.adapter && item.profile === existingPending.profile)),
        );
        const route = reusePending ? existingPending : nextAccountRoute(view.config, payload.routeId, 'native', extraUsed).route;
        if (!reusePending) cleanupUnusedProfile(view.config.routes, route);
        if (route.adapter === 'agy' && route.runtime !== 'wsl') prepareNativeAgyProfile(route, management.directory);
        else if (route.runtime === 'wsl') await prepareWslProfile(route, pool.config.python, management.directory);
        const opened = await openLogin(route, { directory: management.directory, python: pool.config.python, prepare: async () => {} });
        pendingAccounts.set(payload.routeId, route);
        return { pending: route.id, profile: route.profile, opened: opened.opened, message: opened.message };
      }
      if (operation === 'finish_account') {
        // Step 2: add the route only after the CLI reports a login for that profile.
        const candidate = pendingAccounts.get(payload.routeId);
        if (!candidate) throw new PoolError('NO_PENDING_ACCOUNT', 'Bekleyen hesap girişi yok. Önce Başka hesap ekle düğmesine basın.');
        if (!await accountLoggedIn(candidate, management.directory, pool.config.python, management.directory)) return { pending: candidate.id };
        const view = configView(management.directory);
        const base = view.config.routes.find(route => route.id === payload.routeId);
        if (view.config.routes.some(route => route.id === candidate.id || (route.adapter === candidate.adapter && route.profile === candidate.profile && (route.runtime || 'native') === (candidate.runtime || 'native')))) {
          cleanupUnusedProfile(view.config.routes, candidate);
          pendingAccounts.delete(payload.routeId);
          throw new PoolError('ACCOUNT_EXISTS', `${candidate.id} zaten ekli.`);
        }
        const candidateEmail = await resolveRouteEmail(candidate);
        const duplicate = await findDuplicateEmailRoute(view.config.routes, candidate, candidateEmail);
        if (duplicate) {
          cleanupUnusedProfile(view.config.routes, candidate);
          pendingAccounts.delete(payload.routeId);
          throw new PoolError('DUPLICATE_ACCOUNT', `Bu hesap (${candidateEmail}) zaten ${duplicate.id} bağlantısında ekli. Kopya bağlantı eklenmedi.`);
        }
        if (candidate.adapter === 'agy' && candidate.runtime !== 'wsl') {
          try { prepareNativeAgyProfile(candidate, management.directory); } catch {}
        }
        const route = { ...candidate, enabled: Boolean(base?.enabled) };
        pool.config = saveConfig(management.directory, { ...view.config, routes: [...view.config.routes, route] }, view.revision);
        pool.schedule();
        pendingAccounts.delete(payload.routeId);
        invalidateConfigCache();
        invalidateEmailCache(route.id);
        return { ...annotateView(configView(management.directory), management.directory), addedRoute: route.id, ...(candidateEmail ? { email: candidateEmail } : {}) };
      }
      if (operation === 'sync_permissions') {
        const routes = pool.config.routes.filter(route => (route.runtime === 'wsl' || (route.adapter === 'agy' && route.profile)) && (!payload.routeId || route.id === payload.routeId));
        const results = {};
        for (const route of routes) {
          results[route.id] = route.runtime === 'wsl'
            ? await prepareWslProfile(route, pool.config.python, management.directory)
            : prepareNativeAgyProfile(route, management.directory);
        }
        return { synced: results };
      }
      if (operation === 'skills') return workspaceSkills(payload.workspace || '', pool.config.workspaceRoots);
      if (operation === 'skill') return readWorkspaceSkill(payload.workspace || '', pool.config.workspaceRoots, payload.id);
      if (operation === 'select') return pool.selectLive(payload);
      if (operation === 'save') {
        const saved = managementOperation(pool, management, { ...payload, operation: 'save' });
        invalidateConfigCache();
        invalidateDiscoveryCache();
        return saved;
      }
      if (operation === 'scan_import') {
        invalidateDiscoveryCache();
        invalidateEmailCache();
        const initialView = configView(management.directory);
        const targetRoutes = initialView.config.routes.filter(route =>
          !route.api && (payload.routeId ? route.id === payload.routeId : liveCatalogAdapters.has(route.adapter)),
        );
        const catalogErrors = [];
        const fetched = await Promise.all(targetRoutes.map(async route => {
          try {
            await prepareCatalogRoute(route);
            return { routeId: route.id, catalog: await catalogFor(route), error: null };
          } catch (error) {
            return { routeId: route.id, catalog: null, error: error instanceof PoolError ? error.message : 'Model sürümleri alınamadı.' };
          }
        }));
        // Re-read latest config AFTER slow network/CLI scans so user edits made in the meantime are never overwritten.
        const latestView = configView(management.directory);
        const imported = importDiscoveredRoutes(latestView.config, management.directory);
        for (const { routeId, catalog, error } of fetched) {
          if (error) { catalogErrors.push({ routeId, message: error }); continue; }
          const target = imported.config.routes.find(r => r.id === routeId);
          if (!target) continue;
          try {
            imported.addedModels += mergeCatalogModels(target, catalog, imported.config.modelFilters);
          } catch (mergeError) {
            catalogErrors.push({ routeId: target.id, message: mergeError instanceof PoolError ? mergeError.message : 'Model kataloğu birleştirilemedi.' });
          }
        }
        pool.config = saveConfig(management.directory, imported.config, latestView.revision);
        pool.verifiedAuth?.clear?.();
        // Refresh any auth_required routes immediately (bounded) so login status updates across Pool & Remote.
        const authStaleRoutes = pool.config.routes.filter(r => r.enabled && (!payload.routeId || r.id === payload.routeId) && pool.store.quota?.(r.id)?.status === 'auth_required');
        if (authStaleRoutes.length) {
          let t;
          await Promise.race([
            Promise.allSettled(authStaleRoutes.map(r => pool.getQuota(r.id, true))),
            new Promise(resolve => { t = setTimeout(resolve, 4000); t.unref?.(); }),
          ]);
          clearTimeout(t);
        }
        pool.schedule();
        invalidateConfigCache();
        invalidateDiscoveryCache();
        return { ...annotateView(configView(management.directory), management.directory), addedRoutes: imported.addedRoutes, addedModels: imported.addedModels, refreshedModels: imported.refreshedModels, discoveredCount: imported.discoveredCount, catalogErrors };
      }
      if (operation === 'check_update') {
        cachedInstalledVer = null;
        cachedInstalledVerAt = 0;
        const status = await checkUpdateStatus({ runningVersion: version, force: Boolean(payload.force) });
        cachedUpdateStatus = { ...status, autoUpdate: Boolean(pool.config.autoUpdate) };
        return cachedUpdateStatus;
      }
      if (operation === 'open_remote') {
        const info = await ensureRemoteDaemon(management.directory, { python: pool.config.python });
        const win = await openRemoteWindow(info.localUrl, { directory: management.directory });
        return { opened: true, port: info.port, localUrl: info.localUrl, tailscaleIp: info.tailscaleIp, ...win };
      }
      if (operation === 'console_status') {
        return windowsConsoleHostStatus(pool.config.python);
      }
      if (operation === 'fix_console') {
        return applyWindowsConsoleHostFix(pool.config.python);
      }
      if (operation === 'secret') {
        saveSecret(management.directory, payload.secretRef, payload.secret);
        return { saved: payload.secretRef };
      }
      if (operation === 'submit') return pool.submitLive(payload);
      if (operation === 'follow_up') {
        const { taskId, ...input } = z.object({ taskId: z.string().uuid(), prompt: z.string().trim().min(1),
          timeoutSeconds: z.number().int().min(0).max(Math.floor(2147483647 / 1000)).optional(),
          clientLabel: z.string().trim().min(1).max(100), submitterDescription: z.string().trim().min(1).max(300),
          idempotencyKey: z.string().min(8).max(128),
        }).strict().parse(payload);
        return pool.followUp(taskId, input);
      }
      if (operation === 'probe_model') return pool.probeModel(payload);
      if (operation === 'task') return pool.get(payload.taskId);
      if (operation === 'task_file') return pool.artifact(payload.taskId, payload.file);
      if (operation === 'cancel') return pool.cancel(payload.taskId);
      if (operation === 'quota') {
        invalidateEmailCache(payload.routeId);
        return pool.getQuota(payload.routeId, payload.force === true);
      }
      if (operation === 'quotas') {
        const includeDisabled = payload.includeDisabled !== false || Boolean(payload.routeId);
        const routes = pool.config.routes.filter(route => (payload.routeId ? route.id === payload.routeId : (includeDisabled || route.enabled)));
        const quotas = {}, errors = {};
        const probeRoute = async route => {
          try {
            invalidateEmailCache(route.id);
            quotas[route.id] = await pool.getQuota(route.id, payload.force === true);
          } catch (error) { errors[route.id] = error instanceof PoolError ? error.message : 'Kota sorgulanamadı'; }
        };
        const agyRoutes = routes.filter(route => route.adapter === 'agy');
        const otherRoutes = routes.filter(route => route.adapter !== 'agy');
        const runBounded = async (list, limit) => {
          let index = 0;
          await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
            while (index < list.length) {
              const route = list[index++];
              await probeRoute(route);
            }
          }));
        };
        await Promise.all([
          Promise.all(otherRoutes.map(probeRoute)),
          runBounded(agyRoutes, 2),
        ]);
        return { quotas, errors };
      }
      if (operation === 'shutdown') {
        return managementOperation(pool, management, { operation: 'shutdown', force: Boolean(payload.force) });
      }
      if (operation === 'update_service') {
        const activeCount = pool.active?.size || 0;
        if (activeCount > 0 && !payload.force) {
          return {
            updated: false,
            confirmRequired: true,
            activeCount,
            message: `Şu anda ${activeCount} çalışan görev var. Güncelleme servisi yeniden başlatacaktır; yine de devam etmek istiyor musunuz?`,
          };
        }
        invalidateDiscoveryCache();
        cachedInstalledVer = null;
        cachedInstalledVerAt = 0;
        const res = management.onUpdate
          ? await management.onUpdate(payload)
          : await performSelfUpdate(management.directory, { python: pool.config.python, force: Boolean(payload.force) });
        const installedVersion = res.installedVersion || version;
        const restartRequired = Boolean(res.restartRequired);
        let restartScheduled = Boolean(res.restartScheduled);
        // Yeni sürüm kurulduysa çalışan servis eski varlıkları sunmaya devam eder; servisi yeni kurulumdan başlat.
        if (restartRequired && !restartScheduled) {
          scheduleServiceRestart(
            management.directory,
            res.runtimePath ? path.join(res.runtimePath, 'bin', 'pool.js') : undefined,
            pool.config.python,
            { force: Boolean(payload.force) },
          );
          restartScheduled = true;
        }
        if (res.latestVersion || res.installedVersion) {
          cachedUpdateStatus = {
            ...(cachedUpdateStatus || {}),
            runningVersion: version,
            installedVersion,
            latestVersion: res.latestVersion || null,
            remoteChecked: res.remoteChecked,
            checkFailed: res.checkFailed,
            latestTag: res.latestTag ?? cachedUpdateStatus?.latestTag ?? null,
            restartRequired,
            remoteNewer: false,
            autoUpdate: Boolean(pool.config.autoUpdate),
            updateAvailable: restartRequired,
            targetVersion: installedVersion,
            targetTag: null,
            checkedAt: new Date().toISOString(),
          };
        }
        return {
          updated: true,
          version,
          runningVersion: version,
          ...res,
          installedVersion,
          restartRequired,
          restartScheduled,
        };
      }
      if (operation === 'catalog' || operation === 'refresh_catalog') {
        const route = pool.config.routes.find(r => r.id === payload.routeId);
        if (!route) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
        if (operation === 'refresh_catalog') await prepareCatalogRoute(route);
        const catalog = await catalogFor(route);
        if (operation === 'catalog') return catalog;
        const view = configView(management.directory);
        const targetRoute = view.config.routes.find(item => item.id === route.id);
        if (!targetRoute) throw new PoolError('NOT_FOUND', 'Bağlantı yenileme sırasında kaldırıldı.');
        const addedModels = mergeCatalogModels(targetRoute, catalog, view.config.modelFilters);
        pool.config = saveConfig(management.directory, view.config, view.revision);
        pool.verifiedAuth?.clear?.();
        if (pool.store.quota?.(targetRoute.id)?.status === 'auth_required') {
          let t;
          await Promise.race([
            pool.getQuota(targetRoute.id, true).catch(() => {}),
            new Promise(resolve => { t = setTimeout(resolve, 4000); t.unref?.(); }),
          ]);
          clearTimeout(t);
        }
        pool.schedule();
        return { ...annotateView(configView(management.directory), management.directory), addedModels, totalModels: targetRoute.models.length };
      }
      throw new PoolError('INVALID_OPERATION', 'Geçersiz panel işlemi.');
    },
  };
}
import { version } from './version.js';
