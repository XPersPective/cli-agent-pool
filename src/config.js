import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, lstatSync, realpathSync, openSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { isCategoryId, migrateCategories } from '../web/categories.js';

export class PoolError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const label = z.string().min(1).max(100).refine(value => !/[\u0000-\u001f\u007f]/.test(value), 'Kontrol karakterleri kullanılamaz.');
export const adapterValues = [
  'codex', 'claude', 'opencode', 'zcode', 'qoder', 'qwen', 'mcode', 'mmx',
  'kimi', 'mimo', 'agy', 'omniroute', 'lmstudio', 'ollama',
  'aider', 'kilocode', 'hermes', 'custom',
];
export const billingModes = ['subscription', 'token_plan', 'free_credits', 'free', 'paid_api', 'unknown'];
export const nonMeteredBillings = new Set(['subscription', 'token_plan', 'free_credits', 'free']);
export const activeBillings = new Set(['subscription', 'token_plan', 'free_credits', 'free', 'paid_api']);

const apiBlockSchema = z.object({
  protocol: z.enum(['anthropic', 'openai']),
  manualOnly: z.boolean().optional(),
  baseUrl: z.string().min(1).max(512).refine(value => {
    if (/[\u0000-\u001f\u007f]/.test(value)) return false;
    try { const parsed = new URL(value); return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password; }
    catch { return false; }
  }, 'API adresi geçerli, kimlik bilgisiz bir http/https URL olmalı.'),
  secretRef: label.regex(/^[a-zA-Z0-9_-]{1,64}$/).optional(),
}).strict();

// Codex and Claude keep each login in their own config directory. Windows agy
// keeps one Credential Manager login, so extra Antigravity accounts run in WSL,
// where agy stores its login under the profile HOME.
export function accountIssues(route) {
  const issues = [];
  if ((route.profile || route.runtime === 'wsl') && route.api) issues.push(`${route.id}: API bağlantısı hesap profili kullanmaz.`);
  if (route.profile && !['codex', 'claude', 'agy', 'zcode', 'qwen', 'kimi', 'mcode', 'mmx', 'qoder', 'mimo'].includes(route.adapter)) issues.push(`${route.id}: bu CLI için hesap profili desteklenmez.`);
  if (route.runtime === 'wsl') {
    if (route.adapter !== 'agy') issues.push(`${route.id}: WSL çalışma ortamı yalnızca Antigravity için desteklenir.`);
    if (!route.wsl) issues.push(`${route.id}: WSL dağıtımı ve Linux ev klasörü tanımlanmalı.`);
    if (!/^\/[A-Za-z0-9._/-]{1,255}$/.test(route.executable)) issues.push(`${route.id}: WSL CLI yolu mutlak Linux yolu olmalı.`);
  } else {
    if (route.wsl) issues.push(`${route.id}: WSL ayarı yalnızca runtime wsl ile kullanılır.`);
  }
  return issues;
}

export const configSchema = z.object({
  port: z.number().int().min(1024).max(65535).default(43127),
  python: z.string().min(1).default(process.platform === 'win32' ? 'python' : 'python3'),
  autoUpdate: z.boolean().default(false),
  // Legacy configuration only; local projects require no Pool allowlist.
  workspaceRoots: z.array(z.string().min(1)).max(50).default([]),
  concurrency: z.unknown().optional(),
  maxActiveTasks: z.number().int().min(1).max(500).default(500),
  minFreeMemoryMiB: z.number().int().min(0).max(65536).default(1024),
  estimatedTaskMemoryMiB: z.number().int().min(0).max(65536).default(128),
  // Accepted only to migrate old installations; omitted from parsed/saved output.
  groupingMode: z.unknown().optional(),
  selectionMode: z.unknown().optional(),
  categories: z.array(z.object({ id: label.refine(isCategoryId), name: label }).strict()).max(64).optional(),
  modelFilters: z.array(z.object({ match: z.enum(['model', 'family']), value: label, routeId: label.optional(), reason: z.enum(['manual', 'auth_error', 'auth_issue', 'quota_unknown', 'unknown_quota', 'subscription', 'settings']).optional() }).strict()).max(500).default([]),
  // Owner-approved roots that director tasks may read outside their workspace (e.g. the skills library).
  directorReadRoots: z.array(z.string().min(1).max(4096).refine(value => path.isAbsolute(value), 'Okuma kökü mutlak olmalı.')).max(20).default(() => [path.join(homedir(), '.skills-manager', 'skills')]),
  routes: z.array(z.object({
    id: label.regex(/^[a-zA-Z0-9_-]+$/),
    adapter: z.enum(adapterValues),
    executable: z.string().min(1).refine(value => path.isAbsolute(value), 'CLI yolu mutlak olmalı.'),
    enabled: z.boolean().default(false),
    billing: z.enum(billingModes).default('unknown'),
    autoSelect: z.boolean().optional(),
    trustedSettings: z.boolean().default(false),
    toolPolicy: z.enum(['native', 'configured']).default('native'),
    priority: z.number().int().min(0).max(1000).default(100),
    maxConcurrent: z.unknown().optional(),
    minRemainingPercent: z.number().min(0).max(100).default(0),
    // One official CLI account per route: an isolated native profile directory.
    profile: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/, 'Profil adı harf, rakam, - veya _ olmalı.').optional(),
    label: z.string().trim().min(1).max(80).optional(),
    email: z.string().trim().max(200).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Geçerli bir e-posta adresi olmalı.').optional(),
    runtime: z.enum(['native', 'wsl']).optional(),
    wsl: z.object({
      distro: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/),
      home: z.string().regex(/^\/[A-Za-z0-9._/-]{0,255}$/),
    }).strict().optional(),
    api: apiBlockSchema.optional(),
    argsTemplate: z.array(z.string().min(1).max(512).refine(v => !/[\u0000]/.test(v), 'NUL karakteri kullanılamaz.')).min(1).max(32).optional(),
    promptStdin: z.boolean().optional(),
    // Owner opt-in: codex director runs may use the network from shell commands (git push, 127.0.0.1).
    sandboxNetwork: z.boolean().optional(),
    models: z.array(z.object({
      id: label, alias: label, group: label,
      billing: z.enum(['free', 'paid_api']).optional(),
      enabled: z.boolean().default(true),
      catalogAvailable: z.boolean().optional(),
      isNew: z.boolean().optional(),
      order: z.number().int().min(0).max(10000).optional(),
      efforts: z.array(label).max(10).default([]),
      variants: z.record(label, label).optional(),
      defaultEffort: label.optional(),
      memberships: z.array(z.object({ group: label.refine(isCategoryId), effort: label.optional(), order: z.number().int().min(0).max(10000).optional() }).strict()).max(64).optional(),
      kinds: z.array(z.enum(['text', 'read', 'write'])).min(1),
    }).strict()).max(300),
  }).strict()).max(50),
}).strict().superRefine((config, ctx) => {
  if (config.categories && new Set(config.categories.map(c => c.id)).size !== config.categories.length)
    ctx.addIssue({ code: 'custom', message: 'Kategori kimlikleri benzersiz olmalı.' });
  if (config.categories && config.routes.some(route => route.models.some(model => model.memberships?.some(member => !config.categories.some(c => c.id === member.group)))))
    ctx.addIssue({ code: 'custom', message: 'Üyelikteki kategori tanımlı olmalı.' });
  if (new Set(config.routes.map(r => r.id)).size !== config.routes.length)
    ctx.addIssue({ code: 'custom', message: 'Bağlantı kimlikleri benzersiz olmalı.' });
  const accounts = new Set();
  for (const route of config.routes) {
    for (const issue of accountIssues(route)) ctx.addIssue({ code: 'custom', message: issue });
    if (route.profile || route.runtime === 'wsl') {
      const key = JSON.stringify([route.adapter, route.runtime || 'native', route.wsl?.distro || '', route.profile || 'default']);
      if (accounts.has(key)) ctx.addIssue({ code: 'custom', message: `${route.id}: aynı hesap profili başka bir bağlantıda kullanılıyor.` });
      accounts.add(key);
    }
    if (new Set(route.models.map(m => m.id)).size !== route.models.length)
      ctx.addIssue({ code: 'custom', message: 'Bağlantıdaki model kimlikleri benzersiz olmalı.' });
    if (route.adapter === 'mmx' && route.models.some(m => m.kinds.some(k => k !== 'text')))
      ctx.addIssue({ code: 'custom', message: 'mmx yalnızca metin görevi destekler.' });
    if (route.adapter === 'mmx' && route.billing === 'free_credits')
      ctx.addIssue({ code: 'custom', message: 'mmx MiniMax Token Plan kullanır; günlük MiniMax Credits için mcode rotası seçilmelidir.' });
    if (route.sandboxNetwork && route.adapter !== 'codex')
      ctx.addIssue({ code: 'custom', message: `${route.id}: sandboxNetwork yalnızca codex için geçerlidir.` });
    if (route.adapter === 'custom' && (!route.argsTemplate || route.argsTemplate.length === 0))
      ctx.addIssue({ code: 'custom', message: 'Özel CLI (custom) bağlantısı için argsTemplate tanımlanmalıdır.' });
    if (route.models.some(m => m.defaultEffort && !m.efforts.includes(m.defaultEffort)))
      ctx.addIssue({ code: 'custom', message: 'Varsayılan efor desteklenen değerlerden biri olmalı.' });
    for (const model of route.models) {
      if (model.variants && (route.adapter !== 'agy' || Object.keys(model.variants).some(effort => !model.efforts.includes(effort))))
        ctx.addIssue({ code: 'custom', message: 'Model varyantları yalnızca Antigravity tarafından bildirilen eforlarla eşleşmeli.' });
      if (model.memberships?.some(member => member.effort && !model.efforts.includes(member.effort)))
        ctx.addIssue({ code: 'custom', message: 'Havuz eforu modelin desteklediği değerlerden biri olmalı.' });
      if (model.memberships && new Set(model.memberships.map(member => member.group)).size !== model.memberships.length)
        ctx.addIssue({ code: 'custom', message: 'Model aynı havuza yalnızca bir kez eklenebilir.' });
    }
    if (route.api) {
      if (route.api.protocol === 'anthropic' && route.adapter !== 'claude')
        ctx.addIssue({ code: 'custom', message: 'Anthropic uyumlu API yuvası claude adaptörünü kullanmalıdır.' });
      if (route.api.protocol === 'openai' && route.adapter !== 'opencode')
        ctx.addIssue({ code: 'custom', message: 'OpenAI uyumlu API yuvası opencode adaptörünü kullanmalıdır.' });
    }
  }
}).transform(migrateCategories);

export function dataDirectory({ env = process.env, home = homedir() } = {}) {
  if (env.CLI_AGENT_POOL_HOME) {
    const explicit = env.CLI_AGENT_POOL_HOME.trim();
    if (!path.isAbsolute(explicit) || explicit.includes('\0')) throw new PoolError('INVALID_RUNTIME_DIRECTORY', 'CLI_AGENT_POOL_HOME mutlak bir yol olmalı.');
    return explicit;
  }
  const locator = path.join(home, '.cli-agent-pool', 'runtime-path');
  if (existsSync(locator)) {
    const directory = readFileSync(locator, 'utf8').trim();
    if (!path.isAbsolute(directory)) throw new PoolError('INVALID_RUNTIME_DIRECTORY', 'Kayitli Pool veri dizini mutlak bir yol olmali.');
    return directory;
  }
  // Isolated account profiles live at <poolDataDir>/profiles/<adapter>/<profile>.
  // Because USERPROFILE/HOME points at the profile folder, the owner's home locator
  // is not visible; resolve the enclosing Pool data directory before falling back.
  const profilesDir = path.dirname(path.dirname(home));
  if (path.basename(profilesDir).toLowerCase() === 'profiles') {
    const poolRoot = path.dirname(profilesDir);
    if (poolRoot && poolRoot !== profilesDir && (existsSync(path.join(poolRoot, 'access-token')) || existsSync(path.join(poolRoot, 'config.json')))) {
      return poolRoot;
    }
  }
  return path.join(env.LOCALAPPDATA || path.join(home, '.local', 'share'), 'cli-agent-pool');
}

export function initialize(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (lstatSync(directory).isSymbolicLink()) throw new PoolError('UNSAFE_DATA_DIRECTORY', 'Veri klasörü bağlantı olamaz.');
  // Hardening re-propagates inherited ACLs through every runtime file (profiles can hold
  // tens of thousands), so it runs once per directory; the marker lives inside the
  // already-restricted directory. Deleting it forces the next start to re-apply.
  const aclMarker = path.join(directory, '.acl-hardened');
  if (process.platform === 'win32' && !existsSync(aclMarker)) {
    const sid = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value'], { encoding: 'utf8', windowsHide: true });
    if (sid.status !== 0 || !/^S-1-[\d-]+$/.test(sid.stdout.trim())) throw new PoolError('ACL_FAILED', 'Yerel veri klasörü izinleri doğrulanamadı.');
    const acl = spawnSync('icacls.exe', [directory, '/inheritance:r', '/grant:r', `*${sid.stdout.trim()}:(OI)(CI)F`], { windowsHide: true, stdio: 'ignore' });
    if (acl.status !== 0) throw new PoolError('ACL_FAILED', 'Yerel veri klasörü izinleri ayarlanamadı.');
    writeFileSync(aclMarker, `${sid.stdout.trim()}\n`, { mode: 0o600 });
  }
  const configPath = path.join(directory, 'config.json');
  if (!existsSync(configPath)) writeFileSync(configPath, JSON.stringify({ workspaceRoots: [], routes: [] }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  for (const name of ['access-token', 'management-token']) {
    const tokenPath = path.join(directory, name);
    if (!existsSync(tokenPath)) writeFileSync(tokenPath, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  }
}

// Older Pool versions stored the MiniMax CLI route as `free_credits`. The mmx CLI
// bills through a MiniMax Token Plan, so a saved route from before that rule must be
// migrated instead of making the whole local configuration unreadable.
export function migrateConfig(input) {
  const config = structuredClone(input);
  for (const route of config?.routes ?? []) {
    if (route?.adapter === 'mmx' && route.billing === 'free_credits') route.billing = 'token_plan';
    if (route && typeof route === 'object') {
      // An identity that no longer validates is dropped instead of making the whole file unreadable.
      if (typeof route.email === 'string') {
        const trimmedEmail = route.email.trim();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) route.email = trimmedEmail;
        else delete route.email;
      }
      if (typeof route.label === 'string') {
        const trimmedLabel = route.label.trim();
        if (trimmedLabel) route.label = trimmedLabel.slice(0, 80);
        else delete route.label;
      }
    }
  }
  return config;
}

export function loadConfig(directory) {
  try {
    const config = configSchema.parse(migrateConfig(JSON.parse(readFileSync(path.join(directory, 'config.json'), 'utf8'))));
    return config;
  } catch (error) {
    // Field paths only: values may contain private local paths and are never echoed.
    const fields = error instanceof z.ZodError ? [...new Set(error.issues.map(issue => issue.path.join('.') || '(root)'))].slice(0, 5).join(', ') : error?.code === 'ENOENT' ? 'config.json bulunamadı' : 'JSON söz dizimi';
    throw new PoolError('INVALID_CONFIG', `Yerel config.json geçersiz (${fields}). Ayarları kontrol edin.`);
  }
}

export function configView(directory) {
  const text = readFileSync(path.join(directory, 'config.json'), 'utf8');
  return { config: configSchema.parse(migrateConfig(JSON.parse(text))), revision: createHash('sha256').update(text).digest('hex') };
}

export function saveConfig(directory, input, revision) {
  const config = configSchema.parse(input);
  const filename = path.join(directory, 'config.json');
  // Keep the revision check and rename under the same cross-process lock.
  // SQLite releases its OS locks if a writer exits unexpectedly.
  const lock = new DatabaseSync(path.join(directory, 'config-write.sqlite'));
  try {
    lock.exec('PRAGMA busy_timeout=2500');
    try { lock.exec('BEGIN IMMEDIATE'); }
    catch (error) {
      if (error.errcode !== 5) throw error; // SQLITE_BUSY
      throw new PoolError('CONFIG_CONFLICT', 'Ayarlar başka bir yerde kaydediliyor. Yenileyip tekrar kaydedin.');
    }
    if (configView(directory).revision !== revision) throw new PoolError('CONFIG_CONFLICT', 'Ayarlar başka bir yerde değişti. Yenileyip tekrar kaydedin.');
    const temporary = `${filename}.${randomBytes(8).toString('hex')}.tmp`;
    let descriptor;
    try {
      descriptor = openSync(temporary, 'wx', 0o600);
      writeFileSync(descriptor, JSON.stringify(config, null, 2) + '\n');
      fsyncSync(descriptor); closeSync(descriptor); descriptor = undefined;
      renameSync(temporary, filename);
    } finally {
      if (descriptor !== undefined) closeSync(descriptor);
      if (existsSync(temporary)) unlinkSync(temporary);
    }
    return config;
  } finally {
    lock.close();
  }
}

export function allowedWorkspace(workspace, roots) {
  if (typeof workspace !== 'string' || !path.isAbsolute(workspace) || workspace.includes('\0')) throw new PoolError('INVALID_WORKSPACE', 'Mutlak bir çalışma klasörü yolu gerekli.');
  if (process.platform === 'win32' && !/^(?:[A-Za-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+)/.test(workspace)) throw new PoolError('INVALID_WORKSPACE', 'Windows çalışma klasörü sürücü veya UNC köküyle başlamalı.');
  let actual;
  try { actual = realpathSync(workspace); } catch { throw new PoolError('INVALID_WORKSPACE', 'Çalışma klasörü bulunamadı.'); }
  if (!lstatSync(actual).isDirectory()) throw new PoolError('INVALID_WORKSPACE', 'Çalışma yolu bir klasör olmalı.');
  if (roots && !roots.some(root => {
    let canonicalRoot;
    try { canonicalRoot = realpathSync(root); } catch { return false; }
    const relative = path.relative(canonicalRoot, actual);
    return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
  })) throw new PoolError('WORKSPACE_DENIED', 'Bu çalışma klasörü izin listesinde değil.');
  return actual;
}

export function overlaps(a, b) {
  const relative = path.relative(a, b);
  const reverse = path.relative(b, a);
  const inside = r => r === '' || (!r.startsWith(`..${path.sep}`) && r !== '..' && !path.isAbsolute(r));
  return inside(relative) || inside(reverse);
}

export function redact(text) {
  return String(text).replace(/\b(?:sk-(?:cp-|api-|ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[REDACTED]')
    .replace(/https:\/\/accounts\.google\.com\/v3\/signin\/continue\?[^\s"'<>]+/gi, 'https://accounts.google.com/v3/signin/continue?[REDACTED]')
    .replace(/((?:Bearer|Basic)\s+)[A-Za-z0-9._~+\/=-]{16,}/gi, '$1[REDACTED]')
    .replace(/((?:x-api-key|anthropic-api-key|api[_-]?key)["']?\s*[:=]\s*)(?:'(?:\\.|[^'\\\r\n])*'|"(?:\\.|[^"\\\r\n])*"|[A-Za-z0-9._~+\/-]{12,})/gi, '$1[REDACTED]')
    .replace(/((?:set-cookie|cookie)["']?\s*:\s*)(?:'(?:\\.|[^'\\\r\n])*'|"(?:\\.|[^"\\\r\n])*"|[^\r\n]+)/gi, '$1[REDACTED]');
}
