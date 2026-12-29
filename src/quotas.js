// Native vendor quota readers. Credentials are read from the official CLI's own
// local store, kept in memory for one request and never written or returned.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { agyCredentialTargets, agyTokenFile } from './agy-token.js';
import { resolveWindowsPython, runProcess } from './process.js';
import { accountQuotaState, activeQuotaWindows, isCooldownWindow, quotaApplies, stripEffortSuffix, validateGoogleVerificationUrl } from '../web/pool-state.js';

const TIMEOUT_MS = 10_000;

export function readJson(file) {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
    return value && typeof value === 'object' ? value : {};
  } catch { return {}; }
}

async function request(url, { method = 'GET', headers = {}, body, redirect } = {}) {
  try {
    const response = await fetch(url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined, redirect, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const text = await response.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* keep text */ }
    return { status: response.status, data };
  } catch { return { status: 0, data: null }; }
}

const percent = value => {
  const number = typeof value === 'string' ? Number.parseFloat(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : null;
};
const isoTime = value => {
  if (value == null || value === '') return null;
  const date = new Date(typeof value === 'number' && value < 1e12 ? value * 1000 : value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const unknown = (source, note, extra = {}) => ({ status: 'unknown', windows: [], source, ...(note ? { note } : {}), ...extra });
const authRequired = (source, note, extra = {}) => ({ status: 'auth_required', auth: 'missing', windows: [], source, ...(note ? { note } : {}), ...extra });
// Only a missing credential is proof of logout; expired tokens are refreshed by the CLI itself on its next run.
const withStatus = (windows, extra) => ({ status: !windows.length ? 'unknown' : windows.some(window => window.remainingPercent <= 0) ? 'rate_limited' : 'available', scope: 'account', windows, ...extra });

// ---- Claude (claude.ai subscription) -------------------------------------
export function claudeWindows(usage) {
  return [['five_hour', 300], ['seven_day', 10080], ['seven_day_opus', 10080, 'opus'], ['seven_day_sonnet', 10080, 'sonnet']].flatMap(([key, minutes, family]) => {
    const used = percent(usage?.[key]?.utilization);
    if (used == null) return [];
    return [{ name: family ? `${family}:7d` : key, remainingPercent: 100 - used, resetsAt: isoTime(usage[key].resets_at), windowMinutes: minutes, ...(family ? { models: [family] } : {}) }];
  });
}

export function codexAccountEmail(codexHome = process.env.CODEX_HOME || path.join(homedir(), '.codex')) {
  try {
    const idToken = readJson(path.join(codexHome, 'auth.json'))?.tokens?.id_token;
    if (typeof idToken !== 'string') return null;
    const payload = idToken.split('.')[1];
    if (!payload) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed?.email === 'string' && parsed.email.includes('@') ? parsed.email : null;
  } catch { return null; }
}

export function claudeAccountEmail(home = homedir(), configDir = null) {
  try {
    const first = configDir ? readJson(path.join(configDir, '.claude.json'))?.oauthAccount?.emailAddress : null;
    const email = first || (!configDir ? readJson(path.join(home, '.claude.json'))?.oauthAccount?.emailAddress : null);
    return typeof email === 'string' && email.includes('@') ? email : null;
  } catch { return null; }
}

export function extractAntigravityEmail(stored) {
  if (!stored || typeof stored !== 'object') return null;
  if (typeof stored.id_token_email === 'string' && stored.id_token_email.includes('@')) return stored.id_token_email;
  if (typeof stored.email === 'string' && stored.email.includes('@')) return stored.email;
  const idToken = stored.id_token || stored.token?.id_token;
  if (typeof idToken === 'string') {
    try {
      const payload = idToken.split('.')[1];
      if (payload) {
        const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (typeof parsed?.email === 'string' && parsed.email.includes('@')) return parsed.email;
      }
    } catch { /* ignore malformed JWT */ }
  }
  return null;
}

export function antigravityAccountEmail(home = homedir(), tokenFile = null) {
  try {
    const email = extractAntigravityEmail(readJson(tokenFile || agyTokenFile(home)));
    if (email) return email;
  } catch {}
  try {
    const active = readJson(path.join(home, '.gemini', 'google_accounts.json'))?.active;
    if (typeof active === 'string' && active.includes('@')) return active;
  } catch {}
  return null;
}

// `configDir` is CLAUDE_CONFIG_DIR for an account profile; it then also holds .claude.json.
export async function claudeQuota(home = homedir(), configDir = null) {
  const effectiveDir = configDir || (home === homedir() && process.env.CLAUDE_CONFIG_DIR ? process.env.CLAUDE_CONFIG_DIR : null);
  const email = claudeAccountEmail(home, effectiveDir);
  const emailExtra = email ? { email } : {};
  const oauth = readJson(path.join(effectiveDir || path.join(home, '.claude'), '.credentials.json')).claudeAiOauth;
  const live = oauth?.accessToken && (!oauth.expiresAt || oauth.expiresAt > Date.now() + 60_000);
  let sawNetworkError = false;
  if (live) {
    const { status, data } = await request('https://api.anthropic.com/api/oauth/usage', { headers: { Authorization: `Bearer ${oauth.accessToken}`, 'anthropic-beta': 'oauth-2025-04-20' } });
    if (status === 200) return withStatus(claudeWindows(data), { auth: oauth.subscriptionType || 'claude.ai', source: 'anthropic-oauth-usage', ...(oauth.subscriptionType ? { note: `Plan: ${oauth.subscriptionType}${email ? ` (${email})` : ''}` } : {}), ...emailExtra });
    if ((status === 401 || status === 403) && !oauth.refreshToken) return authRequired('anthropic-oauth-usage', 'Claude oturumu geçersiz veya reddedildi; claude auth login çalıştırın.', emailExtra);
    if (status === 0 || status >= 500) sawNetworkError = true;
  }
  // Claude Code stores the last server snapshot itself; use it only while fresh.
  const cached = readJson(effectiveDir ? path.join(effectiveDir, '.claude.json') : path.join(home, '.claude.json')).cachedUsageUtilization;
  const age = Date.now() - Number(cached?.fetchedAtMs);
  if (cached?.utilization && age >= 0 && age < 30 * 60_000) {
    const windows = claudeWindows(cached.utilization);
    if (windows.length) return withStatus(windows, { source: 'claude-code-cache', observedAt: new Date(cached.fetchedAtMs).toISOString(), ...emailExtra });
  }
  return oauth?.accessToken ? unknown('anthropic-oauth-usage', live ? 'Claude kota servisi şu an yanıt vermedi (oran sınırı olabilir).' : 'Claude oturum jetonu yenilenmeyi bekliyor; CLI bir sonraki çalıştırmada yeniler.', { auth: 'credentials_present', ...(sawNetworkError ? { networkError: true } : {}), ...emailExtra }) : authRequired('anthropic-oauth-usage', undefined, emailExtra);
}

// ---- Z.AI GLM Coding Plan (ZCode) ----------------------------------------
// ponytail: unit codes observed from the monitor API (3=hour, 6=week, 5=month); add more if Z.AI documents them.
const zaiUnitMinutes = { 3: 60, 5: 43_200, 6: 10_080 };
export function zaiWindows(body) {
  return (body?.data?.limits || []).flatMap(limit => {
    if (limit?.type !== 'TOKENS_LIMIT') return [];
    const used = percent(limit.percentage);
    if (used == null) return [];
    const minutes = zaiUnitMinutes[limit.unit] ? zaiUnitMinutes[limit.unit] * (Number(limit.number) || 1) : null;
    return [{ name: minutes ? `tokens:${minutes}m` : `tokens:${limit.unit}:${limit.number}`, remainingPercent: 100 - used, resetsAt: isoTime(limit.nextResetTime), ...(minutes ? { windowMinutes: minutes } : {}) }];
  });
}

// The key the ZCode CLI really sends (provider_config) wins over the legacy desktop entry.
export function zaiKeys(home = homedir()) {
  const base = path.join(home, '.zcode', 'v2');
  const personal = readJson(path.join(base, 'provider_config.json')).config?.providerConfigRules?.providerRules || [];
  const cliKey = personal.find(rule => rule?.providerId === 'zai-api' && rule.enabled !== false)?.config?.access?.apiKey;
  const legacy = readJson(path.join(base, 'config.json')).provider?.['builtin:zai-coding-plan'];
  const legacyKey = legacy?.enabled !== false && /^https:\/\/api\.z\.ai\//.test(legacy?.options?.baseURL || '') ? legacy.options.apiKey : null;
  return [...new Set([cliKey, legacyKey].filter(key => typeof key === 'string' && key.trim()))];
}

const zaiMonitor = (key, origin = 'https://api.z.ai') => request(`${origin}/api/monitor/usage/quota/limit`, { headers: { Authorization: key } });

export async function zaiQuota(home = homedir(), monitor = zaiMonitor) {
  const keys = zaiKeys(home);
  if (!keys.length) return authRequired('zai-monitor', 'ZCode içinde Z.AI Coding Plan anahtarı yok; zcode login zai çalıştırın.');
  let sawNetworkError = false;
  for (const [index, key] of keys.entries()) {
    const { status, data } = await monitor(key);
    if (status === 200 && data?.success) {
      const note = `Plan: ${data.data?.level || 'bilinmiyor'}${index ? ' · Uyarı: ZCode CLI anahtarında plan yok, masaüstü anahtarı ölçüldü' : ''}`;
      return withStatus(zaiWindows(data), { auth: `zai (${data.data?.level || 'plan'})`, source: 'zai-monitor', note, ...(index ? { status: 'auth_required' } : {}) });
    }
    if (status === 0 || status >= 500) sawNetworkError = true;
  }
  return unknown('zai-monitor', 'Z.AI planı doğrulanamadı; servis erişimi, hesap veya plan durumunu ZCode içinde kontrol edin.', { auth: 'credentials_present', ...(sawNetworkError ? { networkError: true } : {}) });
}

// ---- Google Antigravity ----------------------------------------------------
const ANTIGRAVITY_ENDPOINTS = ['https://daily-cloudcode-pa.googleapis.com', 'https://cloudcode-pa.googleapis.com'];
const credentialScript = fileURLToPath(new URL('./wincred.py', import.meta.url));
const execFileAsync = promisify(execFile);

async function windowsCredential(target, python = 'python') {
  try {
    const pyw = resolveWindowsPython(python, { preferWindowless: true });
    if (/pythonw\.exe$/i.test(pyw)) {
      const { stdout } = await execFileAsync(pyw, [credentialScript, target], {
        cwd: path.dirname(credentialScript),
        timeout: TIMEOUT_MS,
        maxBuffer: 65_536,
        windowsHide: true,
        encoding: 'utf8',
      });
      return stdout || null;
    }
    const res = await runProcess({
      argv: [pyw, credentialScript, target],
      cwd: path.dirname(credentialScript),
      python,
      timeoutMs: TIMEOUT_MS,
      maxBytes: 65_536,
    }).done;
    return !res.stopReason && res.code === 0 ? res.output : null;
  } catch {
    return null;
  }
}

export async function antigravityToken(home, { tokenFile, credentialStore = true, fetchImpl = fetch, python = 'python', readCredential = windowsCredential, oauthClient = null } = {}) {
  let stored = readJson(tokenFile || agyTokenFile(home));
  if (!stored.token && !stored.access_token && !stored.refresh_token && credentialStore && process.platform === 'win32') {
    for (const target of agyCredentialTargets) {
      try { stored = JSON.parse(await readCredential(target, python) || '{}'); } catch { stored = {}; }
      if (stored.token || stored.access_token || stored.refresh_token) break;
    }
  }
  const email = extractAntigravityEmail(stored);
  const token = stored.token || (stored.access_token || stored.refresh_token ? stored : {});
  const expiryMs = typeof token.expiry === 'number'
    ? (token.expiry < 1e12 ? token.expiry * 1000 : token.expiry)
    : Date.parse(token.expiry);
  if (token.access_token && Number.isFinite(expiryMs) && expiryMs > Date.now() + 60_000) return { token: token.access_token, reason: 'ok', ...(email ? { email } : {}) };
  if (!token.refresh_token) return { token: null, reason: 'auth_required', ...(email ? { email } : {}) };
  const client = (stored.client_id && stored.client_secret)
    ? { id: stored.client_id, secret: stored.client_secret }
    : (oauthClient?.id && oauthClient?.secret ? oauthClient : null);
  // Never embed OAuth client secrets in source; delegate expired tokens without embedded client metadata to the official CLI.
  if (!client) return { token: null, reason: 'cli_refresh', ...(email ? { email } : {}) };
  // Refresh in memory only; the CLI keeps owning its stored credential.
  try {
    const response = await fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, refresh_token: token.refresh_token, grant_type: 'refresh_token' }), signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) {
      const accessToken = (await response.json()).access_token || null;
      return accessToken ? { token: accessToken, reason: 'ok', ...(email ? { email } : {}) } : { token: null, reason: 'auth_required', ...(email ? { email } : {}) };
    }
    // A unified sign-in belongs to the CLI's own OAuth client: Google refuses us, not the account. The CLI can still renew it.
    if ((response.status === 400 || response.status === 401) && ['unauthorized_client', 'invalid_client'].includes((await response.json().catch(() => null))?.error)) return { token: null, reason: 'cli_refresh', ...(email ? { email } : {}) };
    if (response.status === 400 || response.status === 401) return { token: null, reason: 'auth_required', ...(email ? { email } : {}) };
    return { token: null, reason: 'network_error', ...(email ? { email } : {}) };
  } catch { return { token: null, reason: 'network_error', ...(email ? { email } : {}) }; }
}

export function antigravityModelWindows(body) {
  const rows = Array.isArray(body?.models) ? body.models.map(model => [model?.name || model?.id, model]) : Object.entries(body?.models || {});
  const byModel = new Map();
  for (const [name, model] of rows) {
    const fraction = model?.quotaInfo?.remainingFraction;
    if (typeof name !== 'string' || typeof fraction !== 'number' || !Number.isFinite(fraction) || /^(tab|chat)_/.test(name)) continue; // internal IDE features, not models
    const id = name.replace(/-(none|minimal|low|medium|high|xhigh|max|ultra)$/, '');
    const remainingPercent = percent(fraction * 100);
    if (remainingPercent == null) continue;
    const window = { name: id, remainingPercent, resetsAt: isoTime(model.quotaInfo.resetTime), models: [id] };
    if (!byModel.has(id) || byModel.get(id).remainingPercent > window.remainingPercent) byModel.set(id, window);
  }
  return [...byModel.values()];
}

// 'gemini' is the family scope: it covers every Gemini model without a bucket of its own, so a
// newly released name (Helium, ...) needs no change here. The rest are kept for API readers.
const GEMINI_SCOPES = ['gemini-flash', 'gemini-pro', 'hydrogen', 'neon', 'gemini'];
const CLAUDE_GPT_SCOPES = ['claude', 'gpt', 'opus', 'sonnet', 'haiku', 'fable'];

// "Gemini 4 Argon" or "Gemini Xenon" is one model's own bucket; "Gemini Models" is the shared group.
function ownGeminiBucket(name) {
  const word = /^gemini\s+(?:\d[\d.]*\s+)?([a-z]+)$/i.exec(String(name || '').trim())?.[1].toLowerCase();
  return word && !['model', 'models', 'family', 'quota', 'flash', 'pro'].includes(word) ? word : null;
}

// The shared Gemini group must not measure a model that the same report meters separately.
function geminiExclusions(groups, models) {
  if (!models?.includes('gemini')) return {};
  const own = groups.map(group => ownGeminiBucket(group?.displayName || group?.name)).filter(Boolean);
  return own.length ? { excludeModels: [...new Set(own)] } : {};
}

export function antigravityGroupWindows(body) {
  const groups = body?.groups || [];
  return groups.flatMap(group => {
    const own = ownGeminiBucket(group.displayName || group.name);
    const label = `${group.displayName || group.name || ''} ${group.description || ''}`.toLowerCase();
    const explicit = [...label.matchAll(/gemini\s+(flash|pro)|\b(argon|hydrogen|neon|helium|claude|opus|sonnet|haiku|fable|gpt)\b/g)].map(match => match[1] ? `gemini-${match[1]}` : match[2]);
    const expanded = [...explicit];
    const sharedGemini = /^gemini(?:\s+models?)?$/i.test(String(group.displayName || group.name || '').trim());
    if (sharedGemini || (explicit.some(item => item === 'gemini-flash' || item === 'gemini-pro') && !explicit.includes('argon'))) {
      expanded.push(...GEMINI_SCOPES);
    }
    if (explicit.some(item => CLAUDE_GPT_SCOPES.includes(item))) expanded.push(...CLAUDE_GPT_SCOPES);
    const models = own ? [own] : [...new Set(expanded.length ? expanded : label.match(/gemini|claude|gpt/g) || [])];
    return (group.buckets || []).flatMap(bucket => {
      const remaining = typeof bucket?.remainingFraction === 'number' ? percent(bucket.remainingFraction * 100) : null;
      if (remaining == null) return [];
      const minutes = bucket.window === '5h' ? 300 : bucket.window === 'weekly' ? 10_080 : null;
      return [{ name: `${group.displayName || group.name || 'grup'}:${bucket.window || 'pencere'}`, remainingPercent: remaining, resetsAt: isoTime(bucket.resetTime), ...(minutes ? { windowMinutes: minutes } : {}), ...(models.length ? { models } : {}), ...geminiExclusions(groups, models) }];
    });
  });
}

// options.tokenFile points at a WSL profile login; credentialStore:false keeps the
// Windows Credential Manager login from standing in for a missing profile login.
export async function antigravityQuota(home = homedir(), options = {}) {
  const tokenFile = options.tokenFile || agyTokenFile(home);
  let email = null;
  try {
    email = extractAntigravityEmail(readJson(tokenFile));
  } catch {}
  const tokenRes = options.tokenRes || await antigravityToken(home, options);
  if (!email && tokenRes.email) email = tokenRes.email;
  if (!email) {
    try {
      const accounts = readJson(path.join(home, '.gemini', 'google_accounts.json'));
      email = accounts?.active || null;
    } catch {}
  }
  if (!tokenRes.token) {
    if (tokenRes.reason === 'network_error') {
      return unknown('antigravity-cloudcode', 'Antigravity oturum yenileme servisine ulaşılamadı (ağ hatası olabilir).', { auth: 'credentials_present', networkError: true, ...(email ? { email } : {}) });
    }
    if (tokenRes.reason === 'cli_refresh') {
      return unknown('antigravity-cloudcode', 'Oturum duruyor; Antigravity CLI bir sonraki çalışmada kendisi yeniler. Kota o zaman ölçülür.', { auth: 'credentials_present', ...(email ? { email } : {}) });
    }
    return authRequired('antigravity-cloudcode', 'Antigravity oturumu bulunamadı; agy çalıştırıp giriş yapın.', { ...(email ? { email } : {}) });
  }
  const token = tokenRes.token;
  const headers = agent => ({ Authorization: `Bearer ${token}`, 'User-Agent': agent });
  let sawNetworkError = false;
  for (const base of ANTIGRAVITY_ENDPOINTS) {
    const load = await request(`${base}/v1internal:loadCodeAssist`, { method: 'POST', headers: headers('antigravity/windows/amd64'), body: { metadata: { ideType: 'ANTIGRAVITY' } } });
    if (load.status === 401) return authRequired('antigravity-cloudcode', 'Antigravity oturumu geçersiz veya süresi dolmuş; agy ile tekrar giriş yapın.', { ...(email ? { email } : {}) });
    if (load.status === 0 || load.status >= 500) sawNetworkError = true;
    const project = typeof load.data?.cloudaicompanionProject === 'string' ? load.data.cloudaicompanionProject : load.data?.cloudaicompanionProject?.id;
    if (load.status !== 200 || !project) continue;
    const tier = load.data.currentTier?.id || load.data.paidTier?.id || 'free';
    const [models, summary] = await Promise.all([
      request(`${base}/v1internal:fetchAvailableModels`, { method: 'POST', headers: headers('antigravity/1.11.5 windows/amd64'), body: { project } }),
      request(`${base}/v1internal:retrieveUserQuotaSummary`, { method: 'POST', headers: headers('antigravity/hub/2.9.1 windows/amd64'), body: { project } }),
    ]);
    const groups = summary.status === 200 ? antigravityGroupWindows(summary.data) : [];
    const perModel = models.status === 200 ? antigravityModelWindows(models.data) : [];
    // Group windows are the provider's routing limits; per-model rows fill only uncovered models.
    const covered = id => groups.some(window => quotaApplies(window, id));
    const windows = [...groups, ...perModel.filter(window => !covered(window.name))];
    if (windows.length) {
      const note = `Plan: ${tier}${email ? ` (${email})` : ''}`;
      const status = accountQuotaState(windows) === 'quota_exhausted' ? 'rate_limited' : 'available';
      return { status, scope: 'model', windows, auth: tier, source: 'antigravity-cloudcode', note, ...(email ? { email } : {}) };
    }
  }
  return unknown('antigravity-cloudcode', 'Antigravity kota servisi yanıt vermedi.', { auth: 'credentials_present', ...(sawNetworkError ? { networkError: true } : {}), ...(email ? { email } : {}) });
}

// Windows from the CLI's own `/usage` report (agy -p /usage --output-format json).
// This is the source the CLI shows the user, and the only one that includes the
// separate Gemini 4 Argon bucket; the Cloud Code API below is the fallback.
const AGY_GROUP_MODELS = [
  [/argon/i, ['gemini-4-argon']],
  [/gemini/i, GEMINI_SCOPES],
  [/claude|gpt/i, CLAUDE_GPT_SCOPES],
];
export function agyUsageWindows(report) {
  const groups = report?.command?.data?.groups;
  if (!Array.isArray(groups)) return [];
  const windows = [];
  for (const group of groups) {
    const isArgon = /argon/i.test(group?.name || '');
    const own = isArgon ? null : ownGeminiBucket(group?.name);
    const models = own ? [own] : AGY_GROUP_MODELS.find(([pattern]) => pattern.test(group?.name || ''))?.[1];
    for (const bucket of group?.buckets || []) {
      const fraction = Number(bucket?.remaining_fraction);
      if (!Number.isFinite(fraction)) continue;
      const kind = bucket.window === '5h' || bucket.window === 'weekly' ? bucket.window : null;
      const resetsAt = typeof bucket.reset_time === 'number' ? isoTime(bucket.reset_time) : bucket.reset_time;
      windows.push({
        name: isArgon ? `${group.name}:${kind || bucket.window || 'limit'}` : `${group.name}:${kind || bucket.name}`,
        remainingPercent: Math.round(Math.min(1, Math.max(0, fraction)) * 1e6) / 1e4,
        ...(resetsAt ? { resetsAt } : {}),
        ...(kind ? { windowMinutes: kind === '5h' ? 300 : 10080 } : {}),
        ...(models ? { models } : {}),
        ...geminiExclusions(groups, models),
      });
    }
  }
  return windows;
}

export function extractGoogleVerificationUrl(text) {
  if (typeof text !== 'string' || !text) return '';
  // JSON-escaped output may carry escaped ampersands, equals signs and slashes inside the URL.
  const decoded = text.replace(/\\u00(26|3d)/gi, (_, hex) => (hex.toLowerCase() === '26' ? '&' : '=')).replace(/\\\//g, '/');
  for (const candidate of decoded.match(/https:\/\/[^\s"'<>\\]+/gi) || []) {
    const valid = validateGoogleVerificationUrl(candidate);
    if (valid) return valid;
  }
  return '';
}

// "Resets in 161h30m53s" / "Resets in 1h14m55s" / "resets in 2d3h".
export function parseResetDurationMs(text) {
  const match = /\bresets?\s+in\s+((?:\d+\s*[dhms]\s*)+)/i.exec(String(text || ''));
  if (!match) return 0;
  const unitMs = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1_000 };
  let total = 0;
  for (const token of match[1].matchAll(/(\d+)\s*([dhms])/gi)) total += Number(token[1]) * unitMs[token[2].toLowerCase()];
  return Number.isFinite(total) ? total : 0;
}

const PROVIDER_REJECTIONS = [
  { kind: 'third_party_5h', pattern: /\b5[- ]?(?:hour|h)\s+third[- ]party\s+(?:usage\s+)?(?:quota|limit)\s+reached\b/i, name: 'Üçüncü taraf 5 sa kotası', shortName: 'Üçüncü taraf 5 sa', fallbackMs: 5 * 3_600_000, family: 'claude' },
  { kind: 'third_party', pattern: /\bthird[- ]party\s+(?:usage\s+)?(?:quota|limit)\s+reached\b/i, name: 'Üçüncü taraf kotası', shortName: 'Üçüncü taraf', fallbackMs: 3_600_000, family: 'claude' },
  { kind: 'individual', pattern: /\bindividual\s+quota\s+reached\b/i, name: 'Bireysel kota', shortName: 'Bireysel', fallbackMs: 3_600_000, family: 'model' },
];

function familyScopes(modelId) {
  const id = stripEffortSuffix(modelId);
  if (/claude|gpt|opus|sonnet|haiku|fable/.test(id)) return CLAUDE_GPT_SCOPES;
  if (/argon/.test(id)) return ['gemini-4-argon'];
  if (/gemini|hydrogen|neon|helium/.test(id)) return GEMINI_SCOPES;
  return [];
}

// Antigravity rejects with limits that /usage and Cloud Code never report. The rejection
// becomes a cooldown window for the model family until the stated reset.
export function parseProviderQuotaRejection(text, modelId = '', now = Date.now()) {
  const raw = String(text || '');
  const rule = PROVIDER_REJECTIONS.find(item => item.pattern.test(raw));
  if (!rule) return null;
  const durationMs = parseResetDurationMs(raw) || rule.fallbackMs;
  const base = Number.isFinite(now) ? now : Date.now();
  // Third-party limits always cover the Claude/GPT family; an individual limit covers the
  // rejected model's own family (plus its ID, so an unfamiliar new model is also held).
  const own = stripEffortSuffix(modelId);
  const models = rule.family === 'claude' ? CLAUDE_GPT_SCOPES : [...new Set([...familyScopes(modelId), ...(own ? [own] : [])])];
  return {
    name: rule.name,
    shortName: rule.shortName,
    cooldown: true,
    cooldownKind: rule.kind,
    remainingPercent: 0,
    resetsAt: new Date(base + durationMs).toISOString(),
    observedAt: new Date(base).toISOString(),
    durationMs,
    ...(models.length ? { models } : {}),
  };
}

// Keeps unexpired cooldown windows across a fresh quota read; a newer one for the same kind
// and scope replaces the older one.
export function mergeCooldownWindows(windows = [], previous = [], now = Date.now()) {
  const fresh = (Array.isArray(windows) ? windows : []).filter(window => !isCooldownWindow(window));
  // One free-tier limit applies to a route even when discovery changes its model list.
  const key = window => window.cooldownKind === 'opencode-free'
    ? window.cooldownKind
    : `${window.cooldownKind || window.name}\0${[...(window.models || [])].sort().join('+')}`;
  const cooldowns = new Map();
  for (const window of [...activeQuotaWindows(previous, now), ...activeQuotaWindows(windows, now)]) {
    if (!isCooldownWindow(window)) continue;
    const id = key(window);
    const existing = cooldowns.get(id);
    if (existing && window.cooldownKind === 'opencode-free') {
      const longer = Date.parse(existing.resetsAt) > Date.parse(window.resetsAt) ? existing : window;
      cooldowns.set(id, { ...longer, models: [...new Set([...existing.models, ...window.models])] });
    } else {
      cooldowns.set(id, window);
    }
  }
  return [...fresh, ...cooldowns.values()];
}

// ---- Kimi Code -----------------------------------------------------------
export function kimiWindows(body) {
  const windows = Object.entries(body?.usages || {}).flatMap(([name, entry]) => {
    const used = Number(entry?.used_ratio);
    return Number.isFinite(used) ? [{ name, remainingPercent: percent(100 - used * 100), resetsAt: isoTime(entry.reset_time) }] : [];
  });
  if (windows.length) return windows;
  const entries = [...(body?.usage ? [['subscription', body.usage]] : []), ...(body?.limits || []).map((item, index) => [`limit_${index}`, item?.detail])];
  return entries.flatMap(([name, entry]) => {
    const limit = Number(entry?.limit), remaining = Number(entry?.remaining);
    return limit > 0 && Number.isFinite(remaining) ? [{ name, remainingPercent: percent(remaining / limit * 100), resetsAt: isoTime(entry.resetTime) }] : [];
  });
}

function kimiCredentials(home) {
  let toml = '';
  try { toml = readFileSync(path.join(home, '.kimi-code', 'config.toml'), 'utf8'); } catch { /* not configured */ }
  const section = /^\[providers\."managed:kimi-code"\.oauth\][ \t]*\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(toml)?.[1]
    || /^\[providers\."managed:kimi-code"\.oauth\][ \t]*\r?\n([\s\S]*)/m.exec(toml)?.[1]
    || '';
  const body = section.replace(/^\[[\s\S]*$/m, '');
  const key = /^\s*key\s*=\s*"oauth\/([A-Za-z0-9_-]+)"\s*$/m.exec(body)?.[1];
  return key ? readJson(path.join(home, '.kimi-code', 'credentials', `${key}.json`)) : {};
}
export const kimiLoggedIn = (home = homedir()) => typeof kimiCredentials(home).access_token === 'string';

export async function kimiQuota(home = homedir()) {
  const creds = kimiCredentials(home);
  if (typeof creds.access_token !== 'string') return authRequired('kimi-code-usage');
  if (Number(creds.expires_at) && Number(creds.expires_at) * 1000 <= Date.now()) return unknown('kimi-code-usage', 'Kimi oturum jetonu süresi dolmuş; CLI yenileyemezse kimi login --region global çalıştırın.', { auth: 'credentials_present' });
  const { status, data } = await request('https://api.kimi.ai/coding/v1/usages', { headers: { Authorization: `Bearer ${creds.access_token}` } });
  if (status === 401) return unknown('kimi-code-usage', 'Kimi oturum jetonu reddedildi.', { auth: 'credentials_present' });
  if (status === 403) return { status: 'auth_required', auth: 'no_subscription', windows: [], source: 'kimi-code-usage', note: 'Kimi aboneliği Kimi Code erişimi içermiyor.' };
  if (status === 0 || status >= 500) return unknown('kimi-code-usage', `Kimi kota servisi erişilemiyor (HTTP ${status})`, { auth: 'credentials_present', networkError: true });
  if (status !== 200) return unknown('kimi-code-usage', `Kimi kota servisi HTTP ${status}`);
  const windows = kimiWindows(data);
  return withStatus(windows, { auth: 'kimi-code', source: 'kimi-code-usage', ...(windows.length ? {} : { note: 'Kimi Code kullanım kotası boş döndü; abonelik Kimi Code içermiyor olabilir.' }) });
}

// ---- MiniMax Code ----------------------------------------------------------
export function minimaxWindows(body) {
  return (body?.model_remains || []).flatMap((model, index) => [['current_interval', '5h', 'end_time', 300], ['current_weekly', '7d', 'weekly_end_time', 10_080]].flatMap(([prefix, label, reset, minutes]) => {
    if (model[`${prefix}_status`] === 3) return []; // unlimited
    let remaining = percent(model[`${prefix}_remaining_percent`]);
    const total = Number(model[`${prefix}_total_count`]);
    if (remaining == null && total > 0) remaining = percent(Number(model[`${prefix}_usage_count`]) / total * 100); // client treats usage_count as remaining
    return remaining == null ? [] : [{ name: `${model.model_name || `model_${index}`}:${label}`, remainingPercent: remaining, resetsAt: isoTime(model[reset]), windowMinutes: minutes }];
  }));
}

export async function minimaxQuota(home = homedir()) {
  const creds = readJson(path.join(home, '.minimax', 'local-runtime.auth.json')).auth;
  if (!creds?.accessToken) return authRequired('minimax-coding-plan', 'mcode login --region global ile giriş yapın.');
  const md5 = value => createHash('md5').update(value).digest('hex');
  const now = new Date(), millis = String(now.getTime()), seconds = String(Math.floor(now.getTime() / 1000));
  const query = new URLSearchParams({ device_platform: 'mcode', biz_id: '3', app_id: '3001', version_code: '22201', unix: millis, timezone_offset: String(-now.getTimezoneOffset() * 60), sys_language: 'en', lang: 'en', device_id: '0', os_name: process.platform === 'win32' ? 'win32' : 'linux', browser_name: 'mcode', user_id: creds.realUserID || '0', client: 'mcode' });
  const route = `/matrix/api/v1/user/get_user_extra_info?${query}`;
  const encoded = encodeURIComponent(route); // same safe set as the client's Python quote(safe="~()*!.'-")
  const lookup = await request(`https://agent.minimax.io${route}`, { method: 'POST', body: {}, headers: { Authorization: `Bearer ${creds.accessToken}`, 'User-Agent': 'MiniMaxCode', 'x-timestamp': seconds, yy: md5(`${encoded}_{}${md5(millis)}ooui`), 'x-signature': md5(`${seconds}I*7Cf%WZ#S&%1RlZJ&C2{}`) } });
  if (lookup.status === 0 || lookup.status >= 500) return unknown('minimax-coding-plan', 'MiniMax kota servisine ulaşılamadı.', { auth: 'credentials_present', networkError: true });
  const workspaces = lookup.data?.workspaces || lookup.data?.data?.workspaces || [];
  const group = workspaces.find(workspace => workspace?.workspace_type === 0)?.op_group_id;
  if (!group) return unknown('minimax-coding-plan', 'MiniMax girişi var; plan kotası okunamadı.', { auth: 'credentials_present' });
  const { status, data } = await request('https://platform.minimax.io/v1/api/openplatform/coding_plan/remains', { headers: { Authorization: `Bearer ${creds.accessToken}`, 'X-Group-Id': String(group) } });
  if (status === 0 || status >= 500) return unknown('minimax-coding-plan', 'MiniMax plan kota servisine ulaşılamadı.', { auth: 'credentials_present', networkError: true });
  if (status !== 200 || data?.base_resp?.status_code) return unknown('minimax-coding-plan', 'MiniMax plan kotası okunamadı.', { auth: 'credentials_present' });
  const windows = minimaxWindows(data);
  const hasUnlimited = (data?.model_remains || []).some(m => m?.current_interval_status === 3 || m?.current_weekly_status === 3);
  if (windows.length) return withStatus(windows, { auth: 'minimax', source: 'minimax-coding-plan' });
  if (hasUnlimited) return { status: 'available', auth: 'minimax', windows: [], subscription: 'active', informational: true, source: 'minimax-coding-plan', note: 'MiniMax Coding Plan sınırsız / aktif.' };
  return { status: 'unknown', auth: 'minimax', windows: [], subscription: 'none', source: 'minimax-coding-plan', note: 'Etkin MiniMax Coding Plan bulunamadı.' };
}

// ---- OpenRouter (through OpenCode's own auth store) -------------------------
export function openrouterKey(home = homedir()) {
  const base = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const entry = readJson(path.join(base, 'opencode', 'auth.json')).openrouter;
  return entry?.type === 'api' && typeof entry.key === 'string' && entry.key.trim() ? entry.key : null;
}

export function openrouterNote(key, credits) {
  const parts = [];
  if (credits) parts.push(`OpenRouter bakiye: $${(Number(credits.total_credits) - Number(credits.total_usage)).toFixed(2)}`);
  if (key) {
    if (key.limit != null) parts.push(`anahtar limiti kalan: $${Number(key.limit_remaining).toFixed(2)}`);
    const free = key.free_model_daily_requests;
    if (free?.limit != null && free?.remaining != null) parts.push(`ücretsiz modeller: bugün ${free.remaining}/${free.limit} istek kaldı`);
  }
  return parts.join(' · ');
}

export async function openrouterQuota(home = homedir()) {
  const key = openrouterKey(home);
  return key ? openrouterInfo(key) : null;
}

async function openrouterInfo(key) {
  const headers = { Authorization: `Bearer ${key}` };
  const [info, credits] = await Promise.all([request('https://openrouter.ai/api/v1/key', { headers }), request('https://openrouter.ai/api/v1/credits', { headers })]);
  if (info.status === 401 || info.status === 403) return { auth: 'missing', note: 'OpenRouter anahtarı geçersiz; opencode providers login ile yenileyin.' };
  if (info.status === 0 || info.status >= 500) return { auth: 'api_key', networkError: true, note: 'OpenRouter kota servisine ulaşılamadı.' };
  const balance = credits.status === 200 ? Number(credits.data?.data?.total_credits) - Number(credits.data?.data?.total_usage) : null;
  return { auth: 'api_key', note: openrouterNote(info.status === 200 ? info.data?.data : null, credits.status === 200 ? credits.data?.data : null), ...(Number.isFinite(balance) ? { balanceUsd: balance } : {}), windows: openrouterFreeWindows(info.status === 200 ? info.data?.data : null) };
}

// ---- OpenCode (Zen / Go / OpenRouter) ---------------------------------------
// OpenCode keeps every provider credential in its own auth store. Keys are read
// in memory for one request, never written and never returned to the panel.
export function opencodeAuthKeys(home = homedir()) {
  const dataBase = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const configBase = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  const store = readJson(path.join(dataBase, 'opencode', 'auth.json'));
  const keys = {};
  for (const [id, entry] of Object.entries(store)) {
    if (entry?.type === 'api' && typeof entry.key === 'string' && entry.key.trim()) keys[id] = entry.key;
  }
  // Providers configured in opencode.json carry their own key; `{env:NAME}`
  // is resolved here, other indirections are left to the CLI itself.
  const config = readJson(path.join(configBase, 'opencode', 'opencode.json'));
  for (const [id, provider] of Object.entries(config.provider || {})) {
    if (keys[id]) continue;
    const value = provider?.options?.apiKey;
    if (typeof value !== 'string' || !value.trim()) continue;
    const env = /^\{env:([^}]+)\}$/.exec(value.trim());
    const resolved = env ? process.env[env[1]] : (/^\{/.test(value.trim()) ? null : value.trim());
    if (resolved && resolved.trim()) keys[id] = resolved.trim();
  }
  return keys;
}

export function nextUtcMidnight(now = Date.now()) {
  const day = new Date(now);
  return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 1);
}

// The free tier shares one daily allowance across its models and never reports what is left.
export function opencodeFreeCooldown(models, { definite = true, now = Date.now() } = {}) {
  const midnight = nextUtcMidnight(now);
  const reset = definite ? midnight : Math.min(midnight, now + 15 * 60_000);
  return { name: 'OpenCode ücretsiz günlük hak', shortName: 'Ücretsiz', cooldown: true, cooldownKind: 'opencode-free', basis: 'limit_error', partial: true,
    remainingPercent: 0, resetsAt: new Date(reset).toISOString(), observedAt: new Date(now).toISOString(), models };
}

export function openrouterFreeWindows(key, now = Date.now()) {
  const row = key?.free_model_daily_requests, limit = Number(row?.limit), remaining = Number(row?.remaining);
  if (!row || row.remaining == null || !(limit > 0) || !Number.isFinite(remaining)) return [];
  return [{ name: 'OpenRouter ücretsiz:24h', basis: 'measured', partial: true, remainingPercent: percent(remaining / limit * 100), remaining, limit,
    resetsAt: new Date(nextUtcMidnight(now)).toISOString(), windowMinutes: 1440, scopeKind: 'openrouter-free', models: [':free'] }];
}

// OpenCode's own database is the only place that also knows about use outside the Pool.
// One finished assistant step is one request; the count is an estimate, because the provider
// counts per IP address and publishes neither the limit nor the remaining allowance.
export function opencodeFreeUsageQuery(now = Date.now()) {
  const since = nextUtcMidnight(now) - 86_400_000;
  return "select json_extract(data,'$.modelID') as model, count(*) as requests from message"
    + ` where time_created >= ${since} and json_extract(data,'$.role') = 'assistant'`
    + " and json_extract(data,'$.providerID') = 'opencode' and json_extract(data,'$.finish') is not null group by 1";
}

export function opencodeFreeUsage(output, freeModels = [], now = Date.now()) {
  let rows;
  try { rows = JSON.parse(output); } catch { return null; }
  if (!Array.isArray(rows)) return null;
  const free = new Set(freeModels);
  const requests = rows.reduce((sum, row) => sum + (free.has(`opencode/${row?.model}`) && Number.isFinite(row.requests) ? row.requests : 0), 0);
  return { requests, since: new Date(nextUtcMidnight(now) - 86_400_000).toISOString(), resetsAt: new Date(nextUtcMidnight(now)).toISOString(), basis: 'estimated', models: [...free] };
}

export function opencodeFreeUsageNote(usage) {
  return usage ? `OpenCode ücretsiz: bugün ≈${usage.requests} istek (tahmini), sağlayıcı limiti yayımlamıyor` : null;
}

// Go windows measure only the Go catalogue; the free and Zen models beside it stay usable.
export function opencodeGoRouteWindows(windows = []) {
  const names = { five_hour: '5h', seven_day: 'weekly', thirty_day: 'monthly' };
  return windows.map(window => ({ ...window, name: `OpenCode Go:${names[window.name] || window.name}`, basis: 'measured', partial: true, scopeKind: 'opencode-go', models: ['opencode-go/'] }));
}

const GO_WINDOW_LABELS = {
  rolling: ['five_hour', 300],
  five_hour: ['five_hour', 300], '5h': ['five_hour', 300], hour: ['five_hour', 300],
  seven_day: ['seven_day', 10_080], '7d': ['seven_day', 10_080], week: ['seven_day', 10_080], weekly: ['seven_day', 10_080],
  thirty_day: ['thirty_day', 43_200], '30d': ['thirty_day', 43_200], month: ['thirty_day', 43_200], monthly: ['thirty_day', 43_200],
};

function goWindowLabel(key) {
  const normalized = String(key || '').toLowerCase().replace(/[\s-]+/g, '_');
  const known = GO_WINDOW_LABELS[normalized];
  if (known) return { name: known[0], windowMinutes: known[1] };
  if (/^(five|5)[_\s-]?hour/.test(normalized)) return { name: 'five_hour', windowMinutes: 300 };
  if (/^(seven|7|week)/.test(normalized)) return { name: 'seven_day', windowMinutes: 10_080 };
  if (/^(month|30)/.test(normalized)) return { name: 'thirty_day', windowMinutes: 43_200 };
  return { name: normalized || 'pencere', windowMinutes: null };
}

// The Go usage endpoint is the only documented window source for OpenCode Go
// subscriptions: usage.{rolling,weekly,monthly} with the USED share in `percent`. Older
// spellings stay accepted and anything unrecognised is ignored.
export function parseOpenCodeGoUsage(body) {
  const root = body?.data ?? body ?? {};
  const found = [];
  const windowFrom = value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const explicitPercent = percent(value.remaining_percent ?? value.remainingPercent ?? value.percent_remaining ?? value.percentRemaining);
    const limit = Number(value.limit ?? value.total ?? value.quota);
    const numeric = n => (typeof n === 'number' || (typeof n === 'string' && n.trim())) ? Number(n) : NaN;
    const used = numeric(value.used ?? value.consumed);
    const rawRemaining = numeric(value.remaining);
    let remaining = explicitPercent;
    if (remaining == null && Number.isFinite(limit) && limit > 0) {
      if (Number.isFinite(used)) remaining = percent(((limit - used) / limit) * 100);
      else if (Number.isFinite(rawRemaining)) remaining = percent((rawRemaining / limit) * 100);
    }
    if (remaining == null) remaining = percent(value.remaining);
    if (remaining == null && typeof value.percent === 'number' && typeof value.status === 'string') remaining = percent(100 - value.percent);
    if (remaining == null) return null;
    return { remaining, label: typeof value.name === 'string' ? value.name : null, resetsAt: isoTime(value.resets_at ?? value.resetsAt ?? value.reset_at ?? value.resetAt) };
  };
  const visit = (node, key, depth) => {
    if (!node || typeof node !== 'object' || depth > 4) return;
    if (Array.isArray(node)) { node.forEach(item => visit(item, key, depth + 1)); return; }
    const window = windowFrom(node);
    if (window) {
      const { name, windowMinutes } = goWindowLabel(window.label || key);
      found.push({ name, remainingPercent: window.remaining, resetsAt: window.resetsAt, ...(windowMinutes ? { windowMinutes } : {}) });
      return;
    }
    for (const [childKey, value] of Object.entries(node)) {
      if (value && typeof value === 'object') visit(value, childKey, depth + 1);
    }
  };
  visit(root, null, 0);
  const unique = new Map();
  for (const window of found) unique.set(`${window.name}:${window.windowMinutes ?? ''}`, window);
  return [...unique.values()];
}

export async function opencodeGoWindows(home = homedir()) {
  const key = opencodeAuthKeys(home)['opencode-go'];
  if (!key) return [];
  const { status, data } = await request('https://opencode.ai/zen/go/v1/usage', { headers: { Authorization: `Bearer ${key}` } });
  if (status !== 200) return [];
  return parseOpenCodeGoUsage(data);
}

// `opencode stats` computes cost locally from the CLI's own database, so it is
// the only daily signal a Zen (pay-as-you-go) key can offer.
export function parseOpenCodeStats(output) {
  const text = String(output || '');
  const sessions = /Sessions\s+(\d+)/i.exec(text)?.[1];
  const messages = /Messages\s+(\d+)/i.exec(text)?.[1];
  const cost = /Total\s+Cost\s+\$([0-9]+(?:\.[0-9]+)?)/i.exec(text)?.[1];
  if (!sessions && !messages && !cost) return null;
  return {
    sessions: sessions ? Number(sessions) : null,
    messages: messages ? Number(messages) : null,
    costUsd: cost ? Number(cost) : null,
  };
}

export function opencodeStatsNote(stats) {
  if (!stats) return null;
  const parts = [];
  if (Number.isFinite(stats.sessions)) parts.push(`${stats.sessions} oturum`);
  if (Number.isFinite(stats.costUsd)) parts.push(`$${stats.costUsd.toFixed(2)}`);
  return parts.length ? `Bugün: ${parts.join(' · ')}` : null;
}

// ---- User-added API / token-plan routes ------------------------------------
// Only vendors with a documented key-based usage endpoint are queried; others stay unknown.
export function apiQuotaVendor(baseUrl) {
  let host = '';
  try { host = new URL(baseUrl).hostname.toLowerCase(); } catch { return null; }
  if (host === 'api.z.ai') return 'zai';
  if (host === 'open.bigmodel.cn') return 'bigmodel';
  if (host === 'openrouter.ai') return 'openrouter';
  if (host === 'api.deepseek.com') return 'deepseek';
  if (/(^|\.)minimax\.io$|(^|\.)minimaxi\.com$/.test(host)) return 'minimax';
  return null;
}

export async function apiRouteQuota(baseUrl, key) {
  const vendor = apiQuotaVendor(baseUrl);
  if (!vendor || !key) return null;
  if (vendor === 'openrouter') {
    const info = await openrouterInfo(key);
    const status = info.auth === 'missing' ? 'auth_required' : info.networkError ? 'unknown' : 'available';
    const windows = (info.windows || []).map(window => ({ ...window, scopeKind: 'openrouter-api-free' }));
    return { ...info, status, windows, ...(windows.length ? { scope: 'model' } : {}), source: 'openrouter-key' };
  }
  if (vendor === 'deepseek') {
    const source = 'deepseek-api-balance';
    const { status, data } = await request('https://api.deepseek.com/user/balance', {
      headers: { Authorization: `Bearer ${key}` }, redirect: 'error',
    });
    if ([401, 403].includes(status)) return authRequired(source, 'DeepSeek API anahtarı reddedildi.');
    if (status === 429) return { status: 'rate_limited', source, windows: [], note: 'DeepSeek API bakiye sorgusu sınırlandı.' };
    if (status === 0 || status >= 500) return unknown(source, 'DeepSeek API bakiyesi okunamadı.', { networkError: true });
    if (status !== 200 || typeof data?.is_available !== 'boolean') return unknown(source, 'DeepSeek API bakiye yanıtı doğrulanamadı.');
    const balances = (Array.isArray(data.balance_infos) ? data.balance_infos : [])
      .filter(row => ['USD', 'CNY'].includes(row?.currency) && typeof row.total_balance === 'string' && /^\d{1,12}(?:\.\d{1,8})?$/.test(row.total_balance))
      .map(row => `${row.total_balance} ${row.currency}`);
    const note = balances.length ? `DeepSeek API bakiyesi: ${balances.join(' · ')}.` : 'DeepSeek API bakiyesi tutar bildirmedi.';
    return { status: data.is_available ? 'available' : 'rate_limited', source, windows: [], note };
  }
  if (vendor === 'zai' || vendor === 'bigmodel') {
    const { status, data } = await zaiMonitor(key, vendor === 'zai' ? 'https://api.z.ai' : 'https://open.bigmodel.cn');
    if (status === 401 || status === 403) return authRequired(`${vendor}-monitor`, 'API anahtarı sağlayıcı tarafından reddedildi.');
    if (status === 0 || status >= 500) return unknown(`${vendor}-monitor`, 'Sağlayıcı kota servisine ulaşılamadı.', { auth: 'api_key', networkError: true });
    if (status === 200 && data?.success) return withStatus(zaiWindows(data), { source: `${vendor}-monitor`, note: `Plan: ${data.data?.level || 'bilinmiyor'}` });
    return status === 200 ? { status: 'unknown', windows: [], source: `${vendor}-monitor`, note: 'Anahtar bir Coding Plan paketine bağlı değil (kullandıkça öde olabilir).' } : null;
  }
  const origin = new URL(baseUrl).hostname.endsWith('minimaxi.com') ? 'https://www.minimaxi.com' : 'https://platform.minimax.io';
  const { status, data } = await request(`${origin}/v1/api/openplatform/coding_plan/remains`, { headers: { Authorization: `Bearer ${key}` } });
  if (status === 401 || status === 403) return authRequired('minimax-coding-plan', 'MiniMax API anahtarı reddedildi.');
  if (status === 0 || status >= 500) return unknown('minimax-coding-plan', 'MiniMax kota servisine ulaşılamadı.', { auth: 'api_key', networkError: true });
  if (status !== 200 || data?.base_resp?.status_code) return null;
  return withStatus(minimaxWindows(data), { source: 'minimax-coding-plan' });
}
