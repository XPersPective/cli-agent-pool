import { isCategoryId } from './categories.js';

// Single terminal-state source for the panel, the remote PWA and the service.
export const TERMINAL_STATES = new Set(['succeeded', 'failed', 'timed_out', 'cancelled', 'needs_review']);

export function memberships(model) {
  return model.memberships ?? (['high', 'medium', 'low', 'free'].includes(model.group) ? [{ group: model.group, ...(model.defaultEffort ? { effort: model.defaultEffort } : {}) }] : []);
}

// Disabling a connection hides its catalog and memberships without deleting them.
// A model served by another enabled connection remains independently visible.
// Ayarlar sayfasının görüntülenen verisinin imzası. İmza değişmediyse liste yeniden
// kurulmaz; böylece seçim yaparken sayfa zıplamaz, liste karışmaz.
export function quotasSignature(quotas = {}, errors = {}) {
  const ids = [...new Set([...Object.keys(quotas || {}), ...Object.keys(errors || {})])].sort();
  return ids.map(id => {
    const q = quotas?.[id];
    const err = errors?.[id] || '';
    const wins = Array.isArray(q?.windows)
      ? q.windows.map(w => `${w.name || ''}:${w.remainingPercent ?? ''}:${(w.models || []).join('+')}:${w.resetsAt ?? ''}:${w.thirdParty ? 1 : 0}`).join(';')
      : '';
    return `${id}:${q?.status || ''}:${q?.scope || ''}:${q?.auth || ''}:${q?.subscription || ''}:${q?.email || ''}:${q?.verificationUrl || ''}:${q?.duplicateOf || ''}:${q?.informational ? 1 : 0}:${q?.remaining ?? ''}:${q?.used ?? ''}:${q?.observedAt || ''}:${q?.note || ''}:${err}:${wins}`;
  }).join(',');
}

export function settingsViewSignature(config, quotas = {}, ui = '', errors = {}) {
  if (!config) return '';
  // Revizyon kota önbelleği yazımlarında da değişir; imzaya katılmaz, yoksa liste her yoklamada yeniden kurulur.
  const { routes = [], revision, ...rest } = config;
  const routeSig = routes.map(route => [
    route.id,
    route.enabled ? 1 : 0,
    route.billing,
    route.label || '',
    route.email || '',
    route.profile || '',
    route.priority ?? '',
    route.minRemainingPercent ?? '',
    route.toolPolicy || '',
    route.trustedSettings ? 1 : 0,
    route.autoSelect ?? '',
    route.api?.baseUrl || '',
    (route.models || []).map(model => `${model.id}:${model.enabled ? 1 : 0}:${model.catalogAvailable === false ? 0 : 1}:${model.isNew ? 1 : 0}:${(model.memberships || []).map(item => item.group).join('+')}`).join(','),
  ].join('~')).join('|');
  const quotaSig = quotasSignature(quotas, errors);
  return `${JSON.stringify(rest)}|${routeSig}|${quotaSig}|${ui}`;
}

export function visibleRoutes(config) {
  return config.routes.filter(route => route.enabled);
}

export function mergeScanDraft(scanned, before, draft) {
  const merged = structuredClone(scanned);
  for (const route of draft.routes) {
    const target = merged.routes.find(item => item.id === route.id);
    const original = before.routes.find(item => item.id === route.id);
    if (!target) { if (!original) merged.routes.push(structuredClone(route)); continue; }
    if (!original) continue;
    for (const key of ['enabled', 'billing', 'autoSelect', 'trustedSettings', 'toolPolicy', 'priority', 'minRemainingPercent', 'api', 'label', 'email']) {
      if (JSON.stringify(route[key]) !== JSON.stringify(original[key])) {
        if (route[key] === undefined) delete target[key]; else target[key] = structuredClone(route[key]);
      }
    }
    for (const model of route.models) {
      const old = original.models.find(item => item.id === model.id);
      const resolved = target.models.find(item => item.id === model.id) || target.models.find(item => Object.values(item.variants || {}).includes(model.id)) || target.models.find(item => ['opus', 'sonnet', 'haiku'].includes(model.id) && item.id.startsWith(`claude-${model.id}-`));
      if (!old) { if (!resolved) target.models.push(structuredClone(model)); continue; }
      if (!resolved) continue;
      for (const key of ['memberships', 'group', 'enabled', 'defaultEffort', 'alias', 'order', 'isNew']) {
        if (JSON.stringify(model[key]) !== JSON.stringify(old[key])) {
          if(resolved.variants && resolved.id!==model.id && ['memberships','group','defaultEffort'].includes(key)) {
            const inferred=Object.entries(resolved.variants).find(([,id])=>id===model.id)?.[0];
            const previous=memberships(old), desired=memberships(model);
            const others=memberships(resolved).filter(member=>!previous.some(item=>item.group===member.group));
            resolved.memberships=[...others,...desired.map(member=>({...member,...(!member.effort && inferred?{effort:inferred}:{})}))];
            continue;
          }
          if (model[key] === undefined) delete resolved[key]; else resolved[key] = structuredClone(model[key]);
        }
      }
    }
  }
  for (const key of ['categories', 'workspaceRoots', 'modelFilters']) if (JSON.stringify(draft[key]) !== JSON.stringify(before[key])) merged[key] = structuredClone(draft[key]);
  return merged;
}
export function addMembership(model, group, effort = '', order = undefined) {
  if (!isCategoryId(group) || effort && !model.efforts.includes(effort)) throw new Error('Havuz veya efor seçimi geçersiz.');
  const existing = memberships(model).find(member => member.group === group);
  const nextOrder = Number.isInteger(order) ? order : existing?.order;
  if (existing && (existing.effort || '') === effort && existing.order === nextOrder) return false;
  model.memberships = memberships(model);
  let member = model.memberships.find(item => item.group === group);
  if (!member) { member = { group }; model.memberships.push(member); }
  if (effort) member.effort = effort; else delete member.effort;
  if (Number.isInteger(nextOrder)) member.order = nextOrder;
  return true;
}

export function modelSaveConfig(base, draft, routeId, modelId, enableRoute = false) {
  const config = structuredClone(base);
  const route = config.routes.find(item => item.id === routeId);
  const source = draft.routes.find(item => item.id === routeId);
  const model = source?.models.find(item => item.id === modelId);
  if (!route || !model) throw new Error('Önce modelin bağlantısını kaydedin.');
  const previous = route.models.find(item => item.id === modelId);
  if (previous) {
    for (const key of ['memberships', 'group', 'enabled', 'defaultEffort', 'order', 'isNew']) {
      if (model[key] === undefined) delete previous[key]; else previous[key] = structuredClone(model[key]);
    }
  } else route.models.push(structuredClone(model));
  if (enableRoute) route.enabled = true;
  return config;
}

export function batchModelSaveConfig(base, draft, targets, enableRoutes = false) {
  let config = structuredClone(base);
  for (const { routeId, modelId } of targets) {
    config = modelSaveConfig(config, draft, routeId, modelId, enableRoutes);
  }
  return config;
}

export function preferenceSaveConfig(base, draft, key) {
  if (!['categories', 'modelFilters'].includes(key)) throw new Error('Geçersiz havuz ayarı.');
  const next = { ...structuredClone(base), [key]: structuredClone(draft[key]) };
  return next;
}

const EFFORT_SUFFIX_RE = /-(?:none|minimal|low|medium|high|xhigh|max|ultra)$/i;
const TR_SHORT_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

// One display name per adapter for every surface (Settings, model cards, filters, notices, Remote).
export const ADAPTER_LABELS = Object.freeze({
  codex: 'Codex', claude: 'Claude', opencode: 'OpenCode', zcode: 'ZCode', qwen: 'Qwen', mcode: 'MiniMax Code',
  mmx: 'MiniMax CLI', kimi: 'Kimi', mimo: 'MiMo', qoder: 'Qoder', agy: 'Antigravity', omniroute: 'OmniRoute',
  lmstudio: 'LM Studio', ollama: 'Ollama', hermes: 'Hermes', aider: 'Aider', kilocode: 'Kilo', custom: 'Özel araç',
});

export function adapterDisplayName(adapter) {
  const key = String(adapter || '').toLowerCase();
  return Object.hasOwn(ADAPTER_LABELS, key) ? ADAPTER_LABELS[key] : (adapter ? String(adapter) : 'Araç');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmailLike(value) { return typeof value === 'string' && EMAIL_RE.test(value.trim()); }

// The account's real identity: owner label, then the e-mail learned from the CLI login or quota,
// then the e-mail persisted on the route. Profile names (acc1) and route IDs are internal keys
// and are never shown as an identity.
export function accountLabel(route, email = '') {
  const explicit = typeof route?.label === 'string' ? route.label.trim() : '';
  if (explicit) return explicit;
  const known = [email, route?.email].find(isEmailLike);
  if (route?.api) {
    if (known) return `${known.trim()} · API`;
    const id = typeof route?.id === 'string' ? route.id.trim().replace(/-local(?=$|-)/g, '') : '';
    return `${id || 'Özel API'} · API`;
  }
  if (known) return known.trim();
  return `${adapterDisplayName(route?.adapter)} — giriş yapılmamış hesap`;
}

export function stripEffortSuffix(modelId = '') {
  return String(modelId || '').trim().toLowerCase().replace(EFFORT_SUFFIX_RE, '');
}

// Google asks some Antigravity accounts to verify in a browser. Only an https URL on
// accounts.google.com is ever surfaced or opened.
export function validateGoogleVerificationUrl(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[).,;'"\\]+$/, '');
  if (!cleaned || cleaned.length > 2048 || /[\u0000-\u0020]/.test(cleaned)) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'accounts.google.com') return '';
    if (parsed.username || parsed.password || parsed.port) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

// Cooldown windows come from a provider rejection (third-party or individual quota) that the
// quota APIs do not report. They hold the family at 0% until resetsAt, then disappear.
export function isCooldownWindow(window) {
  return Boolean(window && typeof window === 'object' && (window.cooldown === true || window.thirdParty === true));
}

export function effectiveQuotaStatus(snapshot, now = Date.now()) {
  const windows = snapshot?.windows || [];
  if (snapshot?.status !== 'rate_limited' || !Array.isArray(windows)) return snapshot?.status;
  const exhausted = windows.filter(w => w.remainingPercent === 0);
  if (!exhausted.length || activeQuotaWindows(exhausted, now).length) return snapshot.status;
  return 'unknown';
}

export function activeQuotaWindows(windows = [], now = Date.now(), { ranking = false } = {}) {
  return (Array.isArray(windows) ? windows : []).filter(window => {
    const reset = normalizeResetMs(window.resetsAt);
    if (isCooldownWindow(window)) return Number.isFinite(reset) && reset > now;
    // Ranking alone may use a reset as a tie-breaker. Never expose it as a measured balance.
    return ranking || !(window.remainingPercent === 0 && Number.isFinite(reset) && reset <= now);
  });
}

// direct: the scope names a family/token contained in the model ID (legacy semantics, used by
// group windows such as "Gemini Models", "Claude and GPT models", "Argon").
// prefix: a provider-internal per-model ID that extends the CLI ID at a dash boundary
// (gemini-4-hydrogen <- gemini-4-hydrogen-sonar).
function scopeMatch(scopeRaw, cleanModel) {
  const scope = stripEffortSuffix(scopeRaw);
  if (!scope || !cleanModel) return null;
  if (scope === 'gemini-flash' || scope === 'gemini-pro') {
    return cleanModel.includes('gemini') && cleanModel.includes(scope.slice(7)) ? 'direct' : null;
  }
  // The shared Gemini group covers every Gemini model, including names released later. Argon is
  // never measured by it: it has its own bucket, and without one its quota stays unknown.
  if (scope === 'gemini') return cleanModel.includes('gemini') && !cleanModel.includes('argon') ? 'direct' : null;
  if (cleanModel.includes(scope)) return 'direct';
  if (scope.startsWith(`${cleanModel}-`)) return 'prefix';
  return null;
}

// excludeModels: models the provider meters in a bucket of their own next to a shared group.
export function isFreeOpenCodeModel(id, billing) {
  return id.startsWith('opencode/') && (billing === 'free' || billing === 'free_credits' || id.endsWith('-free'));
}

function windowMatch(window, modelId, billing) {
  const raw = String(modelId).trim().toLowerCase();
  if (window.scopeKind === 'openrouter-free') return /^openrouter\/.+:free$/.test(raw) ? 'direct' : null;
  if (window.scopeKind === 'openrouter-api-free') return /^.+:free$/.test(raw) ? 'direct' : null;
  if (window.scopeKind === 'opencode-go') return raw.startsWith('opencode-go/') ? 'direct' : null;
  if (window.scopeKind === 'exact' || window.name?.endsWith(':exhausted')) {
    return window.models.some(id => id.toLowerCase() === raw) ? 'direct' : null;
  }
  if (window.cooldownKind === 'opencode-free') {
    return isFreeOpenCodeModel(raw, billing) || window.models.some(id => id.toLowerCase() === raw) ? 'direct' : null;
  }
  const cleanModel = stripEffortSuffix(modelId);
  if (window.excludeModels?.some(scope => cleanModel.includes(scope))) return null;
  const kinds = window.models.map(scope => scopeMatch(scope, cleanModel));
  return kinds.includes('direct') ? 'direct' : kinds.includes('prefix') ? 'prefix' : null;
}

export function matchingQuotaWindows(snapshot, modelId = '', now = Date.now(), billing, options) {
  const active = activeQuotaWindows(snapshot?.windows, now, options);
  const cleanModel = stripEffortSuffix(modelId);
  if (!cleanModel) return active;
  const general = [], direct = [], prefix = [];
  for (const window of active) {
    if (!Array.isArray(window?.models) || !window.models.length) { general.push(window); continue; }
    const kind = windowMatch(window, modelId, billing);
    if (kind === 'direct') direct.push(window);
    else if (kind === 'prefix') prefix.push(window);
  }
  // Group and exact windows keep priority; internal per-model IDs fill only uncovered models.
  const selected = new Set([...general, ...(direct.length ? direct : prefix)]);
  return active.filter(window => selected.has(window));
}

export function formatObservedAgo(observedAt, now = Date.now()) {
  if (!observedAt) return '';
  const ts = typeof observedAt === 'number' ? observedAt : Date.parse(String(observedAt));
  if (!Number.isFinite(ts)) return '';
  const diffMin = Math.floor(Math.max(0, now - ts) / 60_000);
  if (diffMin < 1) return 'az önce';
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  return `${Math.floor(diffHour / 24)} gün önce`;
}

// Suffix-free Turkish reset text: "Yenilenme 08:47" within a day, otherwise "Yenilenme 17 Ara".
export function formatResetPhrase(resetsAt, now = Date.now()) {
  const ms = normalizeResetMs(resetsAt);
  if (!Number.isFinite(ms) || ms <= now) return '';
  const d = new Date(ms);
  if (ms - now < 24 * 3_600_000) return `Yenilenme ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `Yenilenme ${d.getDate()} ${TR_SHORT_MONTHS[d.getMonth()]}`;
}

export function quotaWindows(snapshot, modelId = '', now = Date.now(), billing) {
  return matchingQuotaWindows(snapshot, modelId, now, billing)
    .filter(window => Number.isFinite(window?.remainingPercent))
    .map(window => {
      const remaining = Math.max(0, Math.min(100, window.remainingPercent));
      return { ...window, remaining, used: 100 - remaining };
    });
}

export function quotaWindowPercent(snapshot, modelId = '', kind = 'min', billing) {
  const wins = quotaWindows(snapshot, modelId, Date.now(), billing);
  if (!wins.length) return null;
  if (kind === '5h') {
    const matched = wins.filter(w => ['five_hour', '5h', 'primary'].includes(w.name) || /:5h$/i.test(w.name || '') || (Number.isFinite(w.windowMinutes) && w.windowMinutes <= 360));
    return matched.length ? Math.min(...matched.map(w => w.remaining)) : null;
  }
  if (kind === 'weekly') {
    const matched = wins.filter(w => ['seven_day', '7d', 'weekly', 'opus', 'secondary'].includes(w.name) || /:(?:7d|weekly)$/i.test(w.name || '') || (Number.isFinite(w.windowMinutes) && w.windowMinutes > 1440 && w.windowMinutes <= 14_400));
    return matched.length ? Math.min(...matched.map(w => w.remaining)) : null;
  }
  return Math.min(...wins.map(w => w.remaining));
}

const activeBillingSet = new Set(['subscription', 'token_plan', 'free_credits', 'free', 'paid_api']);

export function accountQuotaState(windows = [], now = Date.now()) {
  const valid = activeQuotaWindows(windows, now)
    .map(window => ({
      window,
      remaining: Number.isFinite(window?.remaining)
        ? Math.max(0, Math.min(100, window.remaining))
        : Number.isFinite(window?.remainingPercent)
          ? Math.max(0, Math.min(100, window.remainingPercent))
          : null,
    }))
    .filter(item => item.remaining !== null);
  if (!valid.length) return null;
  const depleted = valid.filter(item => item.remaining <= 0).map(item => item.window);
  if (depleted.some(window => !window.models?.length)) return 'quota_exhausted';
  if (!depleted.length) return null;
  // partial: the window covers only some of the models behind this connection (OpenCode mixes
  // a free tier, Go, Zen and other providers), so it never speaks for the whole connection.
  if (depleted.every(window => window.partial)) return 'quota_partial';
  if (valid.some(item => !item.window.models?.length)) return 'quota_partial';
  const depletedScopes = new Set(depleted.flatMap(window => window.models));
  const allScopesDepleted = valid.flatMap(item => item.window.models || []).every(scope => depletedScopes.has(scope));
  return allScopesDepleted ? 'quota_exhausted' : 'quota_partial';
}

export function modelIssueInfo(route, model, snapshot, quotaError = '') {
  if (route && (!route.enabled || model?.enabled === false)) {
    return { state: 'disabled', level: 'disabled', badge: 'Devre dışı', isError: false, isUnknown: false, isDisabled: true };
  }
  if (route && (!activeBillingSet.has(route.billing) || (model?.billing === 'paid_api' && route.billing !== 'paid_api'))) {
    return { state: 'billing_unconfirmed', level: 'error', badge: 'Plan doğrulanmadı', isError: true, isUnknown: false, isDisabled: false };
  }
  if (snapshot?.status === 'duplicate_account' || snapshot?.duplicateOf) {
    return { state: 'duplicate_account', level: 'error', badge: `Kopya hesap (${snapshot.duplicateOf || 'aynı hesap'})`, isError: true, isUnknown: false, isDisabled: false };
  }
  if (snapshot?.status === 'verification_required' || snapshot?.auth === 'verification_required') {
    const verificationUrl = validateGoogleVerificationUrl(snapshot?.verificationUrl || '');
    return {
      state: 'verification_required',
      level: 'error',
      badge: 'Google hesap doğrulaması gerekli',
      detail: snapshot?.note || 'Google bu hesap için tarayıcıda doğrulama istiyor.',
      ...(verificationUrl ? { verificationUrl } : {}),
      isError: true,
      isUnknown: false,
      isDisabled: false,
    };
  }
  if (snapshot?.status === 'auth_required' || snapshot?.auth === 'missing' || snapshot?.auth === 'rejected') {
    return { state: 'auth_error', level: 'error', badge: 'Giriş gerekli', isError: true, isUnknown: false, isDisabled: false };
  }
  if (snapshot?.subscription === 'none' && ['subscription', 'token_plan'].includes(route?.billing)) {
    return { state: 'subscription_error', level: 'error', badge: 'Abonelik / Plan gerekli', isError: true, isUnknown: false, isDisabled: false };
  }
  if (snapshot?.status === 'error' || Boolean(quotaError)) {
    return { state: 'connection_error', level: 'error', badge: 'Bağlantı / Kota hatası', isError: true, isUnknown: false, isDisabled: false };
  }
  const wins = quotaWindows(snapshot, model?.id, Date.now(), model?.billing ?? route?.billing);
  const modelScoped = snapshot?.scope === 'model';
  const scopedAccountState = modelScoped && !model?.id ? accountQuotaState(wins) : null;
  const exhausted = modelScoped && !model?.id
    ? scopedAccountState === 'quota_exhausted'
    : (!modelScoped && effectiveQuotaStatus(snapshot) === 'rate_limited') || wins.some(window => window.remaining === 0);
  if (exhausted) {
    return { state: 'quota_exhausted', level: 'error', badge: 'Kota tükendi (%0)', isError: true, isUnknown: false, isDisabled: false };
  }
  if (scopedAccountState === 'quota_partial') {
    return { state: 'quota_partial', level: 'warn', badge: 'Bazı model kotaları tükendi', isError: false, isUnknown: false, isDisabled: false };
  }
  if (wins.length === 0) {
    // A provider that answers with account-level information (OpenCode Zen/Go,
    // free provider models) is healthy even without a percentage window.
    if (snapshot?.informational) return { state: 'healthy', level: 'ok', badge: 'Hazır', isError: false, isUnknown: false, isDisabled: false };
    return { state: 'quota_unknown', level: 'unknown', badge: 'Kota okunamıyor', isError: false, isUnknown: true, isDisabled: false };
  }
  return { state: 'healthy', level: 'ok', badge: 'Hazır', isError: false, isUnknown: false, isDisabled: false };
}

export function quotaMatches(snapshot, modelId, mode = 'all', route = null, model = null, quotaError = '') {
  if (mode === 'all') return true;
  const billing = model?.billing ?? route?.billing;
  const known = quotaWindows(snapshot, modelId, Date.now(), billing).length > 0;
  if (mode === 'known') return known;
  const issue = modelIssueInfo(route, model || { id: modelId }, snapshot, quotaError);
  if (mode === 'unknown') return issue.isUnknown;
  if (mode === 'healthy') return known && issue.state === 'healthy';
  if (mode === 'issues') return issue.isError;
  if (mode === 'verification_required') return issue.state === 'verification_required';
  if (mode === 'auth_error') return ['auth_error', 'subscription_error', 'billing_unconfirmed', 'connection_error'].includes(issue.state);
  if (mode === 'enabled') return !issue.isDisabled;
  if (mode === 'disabled') return issue.isDisabled;
  if (mode === 'quota_high') return (quotaWindowPercent(snapshot, modelId, 'min', billing) ?? -1) >= 50;
  if (mode === 'quota_low') { const p = quotaWindowPercent(snapshot, modelId, 'min', billing); return p !== null && p < 20; }
  if (mode === '5h_high') return (quotaWindowPercent(snapshot, modelId, '5h', billing) ?? -1) >= 50;
  if (mode === 'weekly_high') return (quotaWindowPercent(snapshot, modelId, 'weekly', billing) ?? -1) >= 50;
  return true;
}

function quotaPeriodLabel(window) {
  if (isCooldownWindow(window)) return window.name || 'Sağlayıcı kotası';
  const known = {
    five_hour: '5 saat', seven_day: '7 gün', '5h': '5 saat', '7d': '7 gün',
    weekly: '7 gün', monthly: '30 gün', thirty_day: '30 gün', '30d': '30 gün',
    opus: 'Opus 7 gün', 'opus:7d': 'Opus 7 gün', 'sonnet:7d': 'Sonnet 7 gün',
    primary: 'Kısa dönem', secondary: '7 gün',
  };
  if (known[window?.name]) return known[window.name];
  if (Number.isFinite(window?.windowMinutes)) {
    if (window.windowMinutes >= 1440) return `${Math.round(window.windowMinutes / 1440)} gün`;
    return `${Math.round(window.windowMinutes / 60)} saat`;
  }
  const raw = String(window?.name || 'kota');
  const tail = raw.includes(':') ? raw.slice(raw.lastIndexOf(':') + 1).trim().toLowerCase() : raw.toLowerCase();
  if (known[tail]) return known[tail];
  return raw;
}

export function quotaCompactPeriodName(window) {
  if (isCooldownWindow(window)) return window.name || 'Sağlayıcı kotası';
  const raw = String(window?.name || '').toLowerCase();
  const tail = raw.includes(':') ? raw.slice(raw.lastIndexOf(':') + 1).trim() : raw;
  if (tail === '24h') return 'Günlük';
  if (['five_hour', '5h', 'primary'].includes(tail) || (Number.isFinite(window?.windowMinutes) && window.windowMinutes <= 360)) return '5 sa';
  if (['seven_day', '7d', 'weekly', 'secondary'].includes(tail) || (Number.isFinite(window?.windowMinutes) && window.windowMinutes >= 1440 && window.windowMinutes <= 14_400)) return 'Haftalık';
  if (['thirty_day', '30d', 'monthly'].includes(tail) || (Number.isFinite(window?.windowMinutes) && window.windowMinutes >= 28_800)) return 'Aylık';
  if (['opus', 'opus:7d'].includes(raw) || tail === 'opus') return 'Opus';
  if (['sonnet', 'sonnet:7d'].includes(raw) || tail === 'sonnet') return 'Sonnet';
  return quotaWindowShortLabel(window);
}

export function quotaWindowLabel(window, snapshot = null, modelId = '') {
  const periodLabel = quotaPeriodLabel(window);
  if (snapshot?.scope === 'model' && !modelId && typeof window?.name === 'string' && window.name.includes(':')) {
    const groupPrefix = window.name.slice(0, window.name.lastIndexOf(':')).trim();
    if (groupPrefix && groupPrefix !== periodLabel) return `${groupPrefix} · ${periodLabel}`;
  }
  return periodLabel;
}

export function quotaWindowShortLabel(window) {
  if (isCooldownWindow(window)) return window.shortName || window.name || 'Sağlayıcı';
  const known = {
    five_hour: '5s',
    '5h': '5s',
    seven_day: '7g',
    '7d': '7g',
    weekly: '7g',
    thirty_day: '30g',
    '30d': '30g',
    monthly: '30g',
    opus: 'Opus 7g',
    'opus:7d': 'Opus 7g',
    'sonnet:7d': 'Sonnet 7g',
    primary: 'Kısa',
    secondary: '7g',
  };
  if (known[window?.name]) return known[window.name];
  if (Number.isFinite(window?.windowMinutes)) {
    if (window.windowMinutes >= 1440) return `${Math.round(window.windowMinutes / 1440)}g`;
    return `${Math.round(window.windowMinutes / 60)}s`;
  }
  const raw = String(window?.name || 'kota');
  const tail = raw.includes(':') ? raw.slice(raw.lastIndexOf(':') + 1).trim().toLowerCase() : raw.toLowerCase();
  if (known[tail]) return known[tail];
  return raw.includes(':') ? raw.split(':').at(-1) : 'Kota';
}

function quotaPeriodRank(window) {
  if (isCooldownWindow(window)) return -1;
  const raw = String(window?.name || '').toLowerCase();
  const tail = raw.includes(':') ? raw.slice(raw.lastIndexOf(':') + 1).trim() : raw;
  if (['five_hour', '5h', 'primary'].includes(tail) || (Number.isFinite(window?.windowMinutes) && window.windowMinutes <= 360)) return 0;
  if (['daily', '24h', '1d'].includes(tail) || (Number.isFinite(window?.windowMinutes) && window.windowMinutes <= 1440)) return 1;
  if (['seven_day', '7d', 'weekly', 'secondary', 'opus', 'opus:7d', 'sonnet:7d'].includes(tail) || ['opus:7d', 'sonnet:7d'].includes(raw) || (Number.isFinite(window?.windowMinutes) && window.windowMinutes <= 14_400)) return 2;
  if (['thirty_day', '30d', 'monthly'].includes(tail) || (Number.isFinite(window?.windowMinutes) && window.windowMinutes >= 28_800)) return 3;
  return 4;
}

const QUOTA_GROUP_ORDER = {
  Gemini: 0,
  'Claude/GPT': 1,
  Claude: 2,
  GPT: 3,
  Argon: 4,
};

function shortQuotaGroupLabel(window) {
  const raw = String(window?.name || '');
  const prefix = raw.includes(':') ? raw.slice(0, raw.lastIndexOf(':')).trim() : raw.trim();
  const hay = `${prefix} ${(window?.models || []).join(' ')}`.toLowerCase();
  if (/argon/.test(hay)) return 'Argon';
  if (/claude|opus|sonnet|haiku|fable/.test(hay) && /gpt/.test(hay)) return 'Claude/GPT';
  if (/claude|opus|sonnet|haiku|fable/.test(hay)) return 'Claude';
  if (/gpt/.test(hay)) return 'GPT';
  if (/gemini|hydrogen|neon/.test(hay)) return 'Gemini';
  return prefix.length > 14 ? `${prefix.slice(0, 13)}…` : (prefix || 'Kota');
}

function quotaGroupRank(label) {
  return QUOTA_GROUP_ORDER[label] ?? 10;
}

export function sortQuotaWindows(windows = [], snapshot = null) {
  const modelScoped = snapshot?.scope === 'model';
  return [...(Array.isArray(windows) ? windows : [])].sort((a, b) => {
    if (modelScoped) {
      const ga = shortQuotaGroupLabel(a);
      const gb = shortQuotaGroupLabel(b);
      const goa = quotaGroupRank(ga);
      const gob = quotaGroupRank(gb);
      if (goa !== gob) return goa - gob;
      if (ga !== gb) return ga.localeCompare(gb, 'tr');
    }
    const pa = quotaPeriodRank(a);
    const pb = quotaPeriodRank(b);
    if (pa !== pb) return pa - pb;
    const ma = Number.isFinite(a?.windowMinutes) ? a.windowMinutes : Infinity;
    const mb = Number.isFinite(b?.windowMinutes) ? b.windowMinutes : Infinity;
    if (ma !== mb) return ma - mb;
    return String(a?.name || '').localeCompare(String(b?.name || ''), 'tr');
  });
}

export function quotaLevel(remaining) {
  return remaining >= 50 ? 'ok' : remaining >= 20 ? 'mid' : 'low';
}

// Do not round a positive balance to zero or cross a status threshold.
export function quotaDisplayPercent(value) {
  if (value > 0 && value < 1) return value;
  const rounded = Math.round(value);
  return quotaLevel(rounded) === quotaLevel(value) ? rounded : value;
}

function normalizeResetMs(resetsAt) {
  if (resetsAt == null || resetsAt === '') return null;
  const ms = typeof resetsAt === 'number' ? (resetsAt < 1e12 ? resetsAt * 1000 : resetsAt) : Date.parse(resetsAt);
  return Number.isFinite(ms) ? ms : null;
}

function collapsePeriodWindows(wins, now = Date.now()) {
  const byPeriod = new Map();
  for (const w of wins) {
    const shortLabel = quotaWindowShortLabel(w);
    const fullLabel = quotaPeriodLabel(w);
    const compactLabel = quotaCompactPeriodName(w);
    const thirdParty = isCooldownWindow(w);
    const remaining = quotaDisplayPercent(w.remaining);
    const used = Math.round(w.used);
    const level = thirdParty ? 'low' : quotaLevel(w.remaining);
    const resetText = formatResetPhrase(w.resetsAt, now);
    const compactText = `${compactLabel}: %${remaining}${resetText ? ` · ${resetText}` : ''}`;
    const prev = byPeriod.get(shortLabel);
    if (!prev || w.remaining < prev.rawRemaining) {
      byPeriod.set(shortLabel, {
        label: shortLabel,
        fullLabel,
        compactLabel,
        compactText,
        resetText,
        thirdParty,
        remaining,
        rawRemaining: w.remaining,
        used,
        level,
        resetsAt: w.resetsAt ?? null,
        resetMs: normalizeResetMs(w.resetsAt),
        windowMinutes: w.windowMinutes ?? null,
        name: w.name,
        ...(w.basis ? { basis: w.basis } : {}),
      });
    }
  }
  return [...byPeriod.values()].sort((a, b) => {
    const pa = quotaPeriodRank(a);
    const pb = quotaPeriodRank(b);
    if (pa !== pb) return pa - pb;
    return String(a.label).localeCompare(String(b.label), 'tr');
  });
}

export function formatAccountQuotaGroups(snapshot, now = Date.now()) {
  const wins = sortQuotaWindows(quotaWindows(snapshot, '', now), snapshot);
  if (!wins.length) return [];
  if (snapshot?.scope !== 'model') {
    const periods = collapsePeriodWindows(wins, now);
    const minRemaining = Math.min(...periods.map(p => p.remaining));
    return [{
      label: 'Kota',
      order: 0,
      remaining: minRemaining,
      level: minRemaining >= 50 ? 'ok' : minRemaining >= 20 ? 'mid' : 'low',
      periods,
    }];
  }
  const byGroup = new Map();
  for (const w of wins) {
    const label = shortQuotaGroupLabel(w);
    if (!byGroup.has(label)) byGroup.set(label, []);
    byGroup.get(label).push(w);
  }
  return [...byGroup.entries()]
    .sort(([a], [b]) => {
      const ra = quotaGroupRank(a);
      const rb = quotaGroupRank(b);
      if (ra !== rb) return ra - rb;
      return a.localeCompare(b, 'tr');
    })
    .map(([label, groupWins]) => {
      const periods = collapsePeriodWindows(groupWins, now);
      const minRemaining = Math.min(...periods.map(p => p.remaining));
      return {
        label,
        order: quotaGroupRank(label),
        remaining: minRemaining,
        level: minRemaining >= 50 ? 'ok' : minRemaining >= 20 ? 'mid' : 'low',
        periods,
      };
    });
}

export function formatAccountCompactBars(snapshot, now = Date.now()) {
  const groups = formatAccountQuotaGroups(snapshot, now);
  if (!groups.length) return [];
  if (snapshot?.scope !== 'model') {
    return groups[0].periods.map(p => ({
      group: '',
      label: p.compactLabel,
      remaining: p.remaining,
      level: p.level,
      resetText: p.resetText,
      resetsAt: p.resetsAt,
      thirdParty: Boolean(p.thirdParty),
      text: p.compactText,
    }));
  }
  const items = [];
  for (const g of groups) {
    for (const p of g.periods) {
      const label = p.thirdParty ? p.compactLabel : `${g.label} · ${p.compactLabel}`;
      items.push({
        group: g.label,
        label,
        remaining: p.remaining,
        level: p.level,
        resetText: p.resetText,
        resetsAt: p.resetsAt,
        thirdParty: Boolean(p.thirdParty),
        text: `${label}: %${p.remaining}${p.resetText ? ` · ${p.resetText}` : ''}`,
      });
    }
  }
  return items;
}

export function formatAccountQuotaSummary(snapshot, now = Date.now()) {
  const groups = formatAccountQuotaGroups(snapshot, now);
  if (!groups.length) return [];
  if (snapshot?.scope !== 'model') {
    return groups[0].periods.slice(0, 3).map(item => ({
      label: item.label,
      compactLabel: item.compactLabel,
      compactText: item.compactText,
      resetText: item.resetText,
      thirdParty: Boolean(item.thirdParty),
      remaining: item.remaining,
      level: item.level,
      name: item.name,
      resetsAt: item.resetsAt,
      title: item.compactText,
    }));
  }
  return groups.slice(0, 3).map(group => ({
    label: group.label,
    remaining: group.remaining,
    level: group.level,
    periods: group.periods,
    title: group.periods.map(p => `${group.label} · ${p.compactText}`).join(' | '),
  }));
}

export function formatCompactQuotaWindows(snapshot, modelId = '', now = Date.now(), billing) {
  const wins = sortQuotaWindows(quotaWindows(snapshot, modelId, now, billing), snapshot);
  return collapsePeriodWindows(wins, now).map(({ label, fullLabel, compactLabel, compactText, resetText, thirdParty, remaining, level, name, resetsAt, basis }) => ({
    ...(basis ? { basis } : {}),
    label,
    fullLabel,
    compactLabel,
    compactText,
    resetText,
    thirdParty: Boolean(thirdParty),
    remaining,
    level,
    name,
    resetsAt,
  }));
}

const QUOTA_BASIS = { measured: 'Ölçülen', limit_error: 'Limit hatasından', estimated: 'Tahmini' };
export function quotaBasisLabel(basis) { return QUOTA_BASIS[basis] || ''; }

// Requests counted locally for a free tier whose limit the provider does not publish.
// Never a percentage: there is no published limit to divide by.
export function freeUsageInfo(snapshot, modelId = '', now = Date.now()) {
  const usage = snapshot?.freeUsage;
  if (!usage || !Number.isFinite(usage.requests) || !usage.models?.includes(modelId)) return null;
  const reset = normalizeResetMs(usage.resetsAt);
  const requests = Number.isFinite(reset) && reset <= now ? 0 : usage.requests;
  return { requests, text: `≈${requests} istek`, title: `Bugün yaklaşık ${requests} istek (tahmini) · sağlayıcı limiti yayımlamıyor` };
}

export function normalizeDisplayMode(mode) {
  return mode === 'mini' ? 'mini' : 'detailed';
}

export function quotaApplies(window, modelId = '', billing) {
  const cleanModel = stripEffortSuffix(modelId);
  if (!cleanModel || !Array.isArray(window?.models) || !window.models.length) return true;
  return windowMatch(window, modelId, billing) !== null;
}

// The quota toggle must never claim a state the page does not have: without an
// expandable quota block there is nothing to show or hide.
export function quotaToggleState(details = []) {
  const list = details.filter(Boolean);
  if (!list.length) return { label: 'Kota ayrıntısı yok', pressed: false, disabled: true, title: 'Bu görünümde açılabilir kota ayrıntısı yok' };
  const allOpen = list.every(detail => detail.open);
  return { label: allOpen ? 'Kotaları gizle' : 'Kotaları göster', pressed: allOpen, disabled: false, title: allOpen ? 'Kota ayrıntılarını gizle' : 'Kota ayrıntılarını göster' };
}

export function quotaToggleTarget(details = []) {
  return details.some(detail => !detail.open);
}

export function effortLabel(value) {
  return ({ low: 'Düşük', medium: 'Orta', high: 'Yüksek', xhigh: 'Çok yüksek', max: 'En yüksek', ultra: 'Ultra', minimal: 'En az', none: 'Kapalı', default: 'Varsayılan' })[value] || value || 'CLI varsayılanı';
}

export function effortShortLabel(value) {
  const key = String(value || '').trim().toLowerCase();
  return ({ minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'XHigh', max: 'Max', ultra: 'Ultra', none: 'None' })[key] || (key && key !== 'default' ? key[0].toUpperCase() + key.slice(1) : '');
}

const EFFORT_ORDER = { none: 0, minimal: 1, low: 2, medium: 3, high: 4, xhigh: 5, max: 6, ultra: 7 };
export function sortEfforts(efforts = []) {
  const seen = new Set();
  const clean = [];
  for (const raw of Array.isArray(efforts) ? efforts : []) {
    const val = String(raw || '').trim();
    if (!val || val === 'default' || seen.has(val)) continue;
    seen.add(val);
    clean.push(val);
  }
  return clean.sort((a, b) => {
    const ia = EFFORT_ORDER[a.toLowerCase()];
    const ib = EFFORT_ORDER[b.toLowerCase()];
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return a.localeCompare(b, 'en');
  });
}

const DISPLAY_WORD_MAP = {
  gpt: 'GPT', glm: 'GLM', ernie: 'ERNIE', oss: 'OSS', ai: 'AI', cli: 'CLI', api: 'API',
  deepseek: 'DeepSeek', minimax: 'MiniMax', mimo: 'MiMo', qwen: 'Qwen', qoder: 'Qoder',
  claude: 'Claude', gemini: 'Gemini', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable',
  argon: 'Argon', neon: 'Neon', hydrogen: 'Hydrogen', carbon: 'Carbon', flash: 'Flash', pro: 'Pro',
  sol: 'Sol', astra: 'Astra', luna: 'Luna', terra: 'Terra', flex: 'Flex', fast: 'Fast',
  ultrafast: 'Ultrafast', mini: 'Mini', nano: 'Nano', thinking: 'Thinking',
  orchestrator: 'Orchestrator', muse: 'Muse', ember: 'Ember', preview: 'Preview',
  codex: 'Codex', kimi: 'Kimi', free: 'Free', lite: 'Lite', turbo: 'Turbo',
  llama: 'Llama', mistral: 'Mistral', grok: 'Grok',
};

function formatDisplayWord(token) {
  if (!token) return '';
  const lower = token.toLowerCase();
  if (DISPLAY_WORD_MAP[lower]) return DISPLAY_WORD_MAP[lower];
  if (/^v\d+(?:\.\d+)*$/i.test(token)) return `V${token.slice(1)}`;
  if (/^[a-z]\d+[a-z]?$/i.test(token)) return token.toUpperCase();
  if (/^\d/.test(token)) return token;
  return token[0].toUpperCase() + token.slice(1);
}

// Produce a clean, consistent human-readable model display name with no trailing
// parenthetical effort labels like "(Medium)" or "(High)" and consistent casing.
export function cleanModelDisplayName(modelId = '', rawName = '') {
  const id = String(modelId || '').trim();
  let text = String(rawName || '').trim() || id;
  if (!text) return '';
  // Preserve descriptive Turkish ZCode sentences such as "ZCode varsayılan modeli: ...".
  if (/^zcode\s+varsayılan/i.test(text)) return text;

  // Strip stacked trailing parenthetical effort/free tags: "(High)", "(Medium)", "(free)", "(Ücretsiz)".
  for (let i = 0; i < 4; i++) {
    const next = text
      .replace(/\s*\((?:none|minimal|low|medium|high|xhigh|max|ultra|default|free|ücretsiz)\)\s*$/i, '')
      .trim();
    if (next === text) break;
    text = next;
  }
  // Unwrap clean parenthetical modifiers like "(Thinking)", "(Argon)", "(Neon)".
  text = text.replace(/\s*\((Thinking|Argon|Neon|Hydrogen|Carbon|Preview|Fast|Pro|Flash)\)\s*/gi, (_, inner) => ` ${formatDisplayWord(inner)} `).trim();

  // Strip provider prefix (opencode/, openrouter/org/, respan/) & :free tag if still slug-shaped.
  if (text.includes('/') && !text.includes(' ')) {
    text = text.split('/').at(-1) || text;
  }
  text = text.replace(/:free$/i, '').trim();

  // Normalize slug-style names (e.g. "claude-opus-5-5", "gemini-4-argon", "GPT-6.2-Sol", "ERNIE-5.5-Flash-Preview")
  // or lowercase starts into clean consistent Title/Brand Case without losing version numbers.
  const isSlug = !text.includes(' ') && /[-_]/.test(text);
  const startsLower = /^[a-z]/.test(text);
  if (isSlug || startsLower) {
    // Join single-digit version hyphens (e.g. 5-5 -> 5.5, 4-6 -> 4.6) while keeping brand hyphens like GPT-6.2.
    let normalized = text
      .replace(/(^|[-_\s])(gpt|glm|mimo|minimax|qwen|ernie)-(\d+(?:\.\d+)?)(?=$|[-_\s])/gi, '$1$2\u0001$3')
      .replace(/(^|[-_\s])(\d)-(\d)(?=$|[-_\s])/g, '$1$2.$3')
      .replace(/[-_]+/g, ' ')
      .replace(/\u0001/g, '-');
    text = normalized
      .split(/\s+/)
      .filter(Boolean)
      .map(part => {
        if (part.includes('-')) {
          const [head, ...rest] = part.split('-');
          return [formatDisplayWord(head), ...rest.map(formatDisplayWord)].join('-');
        }
        return formatDisplayWord(part);
      })
      .join(' ');
  } else {
    // Even for already spaced vendor names, fix stray lowercase brand/family words (e.g. "gemini 4 argon").
    text = text
      .split(/\s+/)
      .map(part => {
        if (part.includes('-')) {
          const [head, ...rest] = part.split('-');
          return [formatDisplayWord(head), ...rest.map(formatDisplayWord)].join('-');
        }
        const lower = part.toLowerCase();
        if (DISPLAY_WORD_MAP[lower]) return DISPLAY_WORD_MAP[lower];
        return /^[a-z]/.test(part) ? formatDisplayWord(part) : part;
      })
      .join(' ');
  }
  return text.replace(/\s+/g, ' ').trim();
}

// Family names are navigation hints, not capability scores. Exact identities keep versions distinct.
export function modelIdentity(id) {
  return id.split('/').at(-1).toLowerCase().replace(/-(none|minimal|low|medium|high|xhigh|max|ultra)$/, '').replace(/(\d)[.](?=\d)/g, '$1-');
}
export function modelFamily(id) {
  const key = modelIdentity(id);
  return key.match(/(?:^|-)(argon|hydrogen|neon|astra|sol|terra|luna|opus|sonnet|haiku|fable)(?:-|$)/)?.[1] || key.match(/^(gemini|qwen|glm|kimi|mimo|deepseek|gpt-oss|gpt)(?:-|$)/)?.[1] || key.replace(/[-_.]?\d.*$/, '') || key;
}
export function modelFiltered(filters, routeId, modelId) {
  return (filters || []).some(rule => (!rule.routeId || rule.routeId === routeId) && (rule.match === 'family' ? modelFamily(modelId) === rule.value : rule.routeId ? modelId.toLowerCase() === rule.value.toLowerCase() : modelIdentity(modelId) === modelIdentity(rule.value)));
}
export function isSettingsFiltered(filters, routeId, modelId) {
  return (filters || []).some(rule => rule.reason === 'settings' && modelFiltered([rule], routeId, modelId));
}
export function setRouteModelSettingsFilter(filters, routeId, modelId, excluded, routes = null) {
  const list = structuredClone(filters || []);
  if (!excluded) {
    return unhideModels(list, routes || [{ id: routeId, models: [{ id: modelId }] }], [{ routeId, modelId }]);
  }
  const existing = list.find(item => item.match === 'model' && item.routeId === routeId && item.value.toLowerCase() === modelId.toLowerCase());
  if (existing) {
    existing.reason = existing.reason || 'settings';
    return list;
  }
  list.push({ match: 'model', value: modelId, routeId, reason: 'settings' });
  return list;
}
export function unhideModels(filters, routes, targets) {
  const targetKeys = new Set((targets || []).map(t => JSON.stringify([t.routeId, t.modelId])));
  if (!targetKeys.size) return structuredClone(filters || []);
  const next = [];
  const seen = new Set();
  const pushUnique = rule => {
    const key = JSON.stringify([rule.match, rule.routeId || '', rule.value]);
    if (seen.has(key)) return;
    seen.add(key);
    next.push(structuredClone(rule));
  };
  for (const rule of filters || []) {
    const matchesTarget = (routes || []).some(r => (r.models || []).some(m => targetKeys.has(JSON.stringify([r.id, m.id])) && modelFiltered([rule], r.id, m.id)));
    if (!matchesTarget) {
      pushUnique(rule);
      continue;
    }
    for (const r of routes || []) {
      for (const m of r.models || []) {
        if (targetKeys.has(JSON.stringify([r.id, m.id]))) continue;
        if (modelFiltered([rule], r.id, m.id)) {
          pushUnique({ match: 'model', value: m.id, routeId: r.id, ...(rule.reason ? { reason: rule.reason } : {}) });
        }
      }
    }
  }
  return next;
}
export function sortModels(entries, order = 'az', families = false, context = {}) {
  const { quotas = {}, emails = {}, quotaErrors = {}, group = '', categoryNames = {} } = context;
  const cmpName = (a, b, dir = 1) => dir * a.model.id.localeCompare(b.model.id, 'tr', { numeric: true }) || (a.route?.id || '').localeCompare(b.route?.id || '');
  if (order === 'az' || order === 'za') {
    const dir = order === 'za' ? -1 : 1;
    return [...entries].sort((a, b) => (families ? dir * modelIdentity(a.model.id).localeCompare(modelIdentity(b.model.id), 'tr', { numeric: true }) : 0) || cmpName(a, b, dir));
  }
  const quotaOf = (entry, kind = 'min') => quotaWindowPercent(quotas[entry.route?.id], entry.model?.id, kind, entry.model?.billing ?? entry.route?.billing);
  const emailOf = entry => (emails[entry.route?.id] || entry.route?.email || quotas[entry.route?.id]?.email || '').toLowerCase();
  const issueRank = entry => {
    const info = modelIssueInfo(entry.route, entry.model, quotas[entry.route?.id], quotaErrors[entry.route?.id]);
    return info.isError ? 0 : info.isUnknown ? 1 : info.isDisabled ? 2 : 3;
  };
  const manualOrderOf = entry => {
    if (group && group !== '__all__') {
      const m = memberships(entry.model).find(item => item.group === group);
      if (Number.isInteger(m?.order)) return m.order;
    }
    if (Number.isInteger(entry.model?.order)) return entry.model.order;
    const anyOrder = memberships(entry.model).find(item => Number.isInteger(item.order))?.order;
    return Number.isInteger(anyOrder) ? anyOrder : 999999;
  };
  const categoryOf = entry => {
    const g = memberships(entry.model)[0]?.group;
    return g ? (categoryNames[g] || g) : '~~~';
  };
  return [...entries].sort((a, b) => {
    if (order === 'manual') return manualOrderOf(a) - manualOrderOf(b) || cmpName(a, b);
    if (order === 'family') return modelFamily(a.model.id).localeCompare(modelFamily(b.model.id), 'tr', { numeric: true }) || modelIdentity(a.model.id).localeCompare(modelIdentity(b.model.id), 'tr', { numeric: true }) || cmpName(a, b);
    if (order === 'provider') return (a.route?.adapter || '').localeCompare(b.route?.adapter || '', 'tr') || (a.route?.billing || '').localeCompare(b.route?.billing || '', 'tr') || (a.route?.id || '').localeCompare(b.route?.id || '', 'tr') || cmpName(a, b);
    if (order === 'email') return (emailOf(a) || '~~~').localeCompare(emailOf(b) || '~~~', 'tr') || (a.route?.adapter || '').localeCompare(b.route?.adapter || '', 'tr') || cmpName(a, b);
    if (order === 'quota_desc') return (quotaOf(b, 'min') ?? -1) - (quotaOf(a, 'min') ?? -1) || issueRank(b) - issueRank(a) || cmpName(a, b);
    if (order === 'quota_asc') return (quotaOf(a, 'min') ?? 999) - (quotaOf(b, 'min') ?? 999) || issueRank(a) - issueRank(b) || cmpName(a, b);
    if (order === 'quota_5h') return (quotaOf(b, '5h') ?? -1) - (quotaOf(a, '5h') ?? -1) || cmpName(a, b);
    if (order === 'quota_weekly') return (quotaOf(b, 'weekly') ?? -1) - (quotaOf(a, 'weekly') ?? -1) || cmpName(a, b);
    if (order === 'category') return categoryOf(a).localeCompare(categoryOf(b), 'tr') || cmpName(a, b);
    if (order === 'status') return issueRank(a) - issueRank(b) || (quotaOf(a, 'min') ?? 999) - (quotaOf(b, 'min') ?? 999) || cmpName(a, b);
    return cmpName(a, b);
  });
}
export function initialTaskGroup(models, mode, previous, initialized = false) {
  if (mode !== 'manual') return previous || '';
  if (initialized && ['high','medium','low'].includes(previous)) return previous;
  return ['high','medium','low'].find(group => models.some(model => model.enabled && model.group === group)) || 'high';
}

export function restoredWorkspace(saved) { return typeof saved === 'string' ? saved : ''; }

// Kept for existing callers: the account label is the single identity source.
export function cleanRouteLabel(route, email = '') {
  return accountLabel(route, email);
}

export function toolGroupsForRoutes(routes = [], emails = {}, adapterLabels = {}) {
  const byAdapter = new Map();
  for (const route of routes || []) {
    if (!route?.adapter) continue;
    if (!byAdapter.has(route.adapter)) byAdapter.set(route.adapter, []);
    byAdapter.get(route.adapter).push(route);
  }
  const groups = [];
  for (const [adapter, list] of byAdapter) {
    const label = adapterLabels[adapter] || adapterDisplayName(adapter);
    const sorted = [...list].sort((a, b) => {
      const apiDiff = Number(Boolean(a.api)) - Number(Boolean(b.api));
      if (apiDiff !== 0) return apiDiff;
      const aIdentity = String(a.label || emails[a.id] || a.email || '');
      const bIdentity = String(b.label || emails[b.id] || b.email || '');
      if (aIdentity && !bIdentity) return -1;
      if (!aIdentity && bIdentity) return 1;
      const cmp = aIdentity.localeCompare(bIdentity, 'tr', { numeric: true });
      if (cmp !== 0) return cmp;
      return String(a.id || '').localeCompare(String(b.id || ''), 'tr');
    });
    const wrapped = sorted.map(route => {
      const email = emails[route.id] || route.email || '';
      const subscriptionLabel = accountLabel(route, email);
      return {
        route,
        id: route.id,
        label: route.label || '',
        email,
        subscriptionLabel,
        isApi: Boolean(route.api),
        enabled: route.enabled !== false,
      };
    });
    groups.push({ adapter, label, routes: wrapped });
  }
  groups.sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  return groups;
}

export function filterHierarchy(entries = [], selection = {}, emails = {}, adapterLabels = {}, familyLabelFn = x => x) {
  const byAdapter = new Map();
  for (const item of entries || []) {
    const adapter = item?.route?.adapter;
    if (!adapter) continue;
    if (!byAdapter.has(adapter)) byAdapter.set(adapter, { count: 0, routeIds: new Set() });
    const stats = byAdapter.get(adapter);
    stats.count += 1;
    if (item.route?.id) stats.routeIds.add(item.route.id);
  }
  const totalRouteIds = new Set((entries || []).map(item => item?.route?.id).filter(Boolean));
  const toolRows = [...byAdapter.entries()]
    .map(([id, stats]) => ({
      id,
      label: adapterLabels[id] || id,
      count: stats.count,
      subscriptionCount: stats.routeIds.size,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  const tools = [
    { id: '__all__', label: 'Tümü', count: (entries || []).length, subscriptionCount: totalRouteIds.size },
    ...toolRows,
  ];

  // Geçersiz bir araç seçimi "Tümü"ye döner ve o abonelik seçimi de sıfırlanır.
  const toolValid = !selection?.tool
    || selection.tool === '__all__'
    || tools.some(t => t.id === selection.tool);
  const tool = toolValid && selection?.tool !== '__all__' && selection?.tool
    ? selection.tool
    : '__all__';
  const toolFiltered = tool === '__all__'
    ? [...(entries || [])]
    : (entries || []).filter(item => item?.route?.adapter === tool);

  // Abonelik şeridi her zaman görünür: "Tümü" seçiliyken tüm araçların abonelikleri,
  // tek bir araç seçiliyken o aracın abonelikleri listelenir.
  const uniqueRoutes = new Map();
  for (const item of toolFiltered) {
    if (item?.route?.id && !uniqueRoutes.has(item.route.id)) uniqueRoutes.set(item.route.id, item.route);
  }
  if (Array.isArray(selection?.routes)) {
    for (const r of selection.routes) {
      if (!r?.id || uniqueRoutes.has(r.id)) continue;
      if (tool === '__all__' || r?.adapter === tool) uniqueRoutes.set(r.id, r);
    }
  }
  const subscriptionGroups = toolGroupsForRoutes([...uniqueRoutes.values()], emails, adapterLabels);
  const subRows = [];
  for (const group of subscriptionGroups) {
    for (const w of group.routes) {
      const alreadyPrefixed = w.subscriptionLabel.startsWith(`${group.label} — `);
      subRows.push({
        id: w.id,
        label: tool === '__all__' && !alreadyPrefixed ? `${group.label} · ${w.subscriptionLabel}` : w.subscriptionLabel,
        subscriptionLabel: w.subscriptionLabel,
        toolLabel: group.label,
        tool: group.adapter,
        email: w.email,
        isApi: w.isApi,
        enabled: w.enabled,
        count: toolFiltered.filter(item => item?.route?.id === w.id).length,
      });
    }
  }
  const subscriptions = [{ id: '__all__', label: 'Tümü', count: toolFiltered.length }, ...subRows];

  const routeId = toolValid && selection?.routeId && selection.routeId !== '__all__' && subscriptions.some(s => s.id === selection.routeId)
    ? selection.routeId
    : '__all__';
  const routeFiltered = routeId === '__all__'
    ? toolFiltered
    : toolFiltered.filter(item => item?.route?.id === routeId);

  const byFamily = new Map();
  for (const item of routeFiltered) {
    const fam = modelFamily(item?.model?.id || '');
    byFamily.set(fam, (byFamily.get(fam) || 0) + 1);
  }
  const familyRows = [...byFamily.entries()]
    .map(([id, count]) => ({ id, label: familyLabelFn(id), count }))
    .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  const families = [{ id: '__all__', label: 'Tüm aileler', count: routeFiltered.length }, ...familyRows];

  const family = selection?.family && selection.family !== '__all__' && families.some(f => f.id === selection.family)
    ? selection.family
    : '__all__';
  const filtered = family === '__all__'
    ? routeFiltered
    : routeFiltered.filter(item => modelFamily(item?.model?.id || '') === family);

  return { tool, routeId, family, tools, subscriptions, families, filtered };
}
// Shared by the local calls monitor and Remote. All elapsed values come from
// the service so a mobile device's clock cannot change measured durations.
export function sessionLabel(status) {
  return ({
    starting: 'Oturum açılıyor', created: 'İlk oturum', pending: 'Devam bekleniyor',
    confirmed: 'Aynı oturum', unconfirmed: 'Devam doğrulanamadı',
    skipped: 'Gönderilmeden iptal edildi', changed: 'Oturum değişti', unavailable: 'Oturum kullanılamıyor',
  })[status] || '';
}

export function lastChatTurn(chat) {
  return chat?.messages?.findLast(m => m.role === 'assistant' && m.taskId);
}

const ACTIVE_STATE_PRIORITY = { running: 4, starting: 3, cancelling: 2, queued: 1 };

// Group calls that share a conversationId into chronological session threads,
// ordered newest-first by latest activity so both active and finished turns stay together.
export function groupTasksByConversation(tasks = []) {
  const byConversation = new Map();
  for (const task of tasks || []) {
    if (!task || typeof task !== 'object') continue;
    const conversationId = (typeof task.conversationId === 'string' && task.conversationId.trim())
      ? task.conversationId.trim()
      : task.id;
    if (!conversationId) continue;
    if (!byConversation.has(conversationId)) byConversation.set(conversationId, []);
    byConversation.get(conversationId).push(task);
  }
  const groups = [];
  for (const [conversationId, list] of byConversation.entries()) {
    const turns = [...list].sort((a, b) => {
      const ca = Date.parse(a.created) || 0;
      const cb = Date.parse(b.created) || 0;
      if (ca !== cb) return ca - cb;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
    const latestTask = turns[turns.length - 1];
    const activeTurns = turns.filter(t => !TERMINAL_STATES.has(t.state));
    const hasActive = activeTurns.length > 0;
    const activeLead = hasActive
      ? [...activeTurns].sort((a, b) => (ACTIVE_STATE_PRIORITY[b.state] || 0) - (ACTIVE_STATE_PRIORITY[a.state] || 0))[0]
      : null;
    const latestActivityMs = Math.max(
      ...turns.map(t => Math.max(Date.parse(t.updated) || 0, Date.parse(t.created) || 0)),
    );
    const latestCreatedMs = Math.max(...turns.map(t => Date.parse(t.created) || 0));
    groups.push({
      conversationId,
      shortId: conversationId.slice(0, 8),
      turns,
      turnCount: turns.length,
      latestTask,
      hasActive,
      activeCount: activeTurns.length,
      aggregateState: activeLead ? activeLead.state : latestTask.state,
      latestActivityMs,
      latestCreatedMs,
    });
  }
  groups.sort((a, b) => {
    if (b.latestActivityMs !== a.latestActivityMs) return b.latestActivityMs - a.latestActivityMs;
    return b.latestCreatedMs - a.latestCreatedMs;
  });
  return groups;
}

// Keep the defaults for an empty chat separate from a chat's actual route.
export function chatSelection(chat, defaults) {
  const turn = lastChatTurn(chat);
  if (!turn?.routeId || !turn.modelId) return { ...defaults };
  return {
    routeId: turn.routeId, modelId: turn.modelId, group: turn.group || '',
    modelName: turn.modelId, effort: turn.effort || '', efforts: [],
    includeContext: chat.messages.findLast(m => m.role === 'user')?.includeContext !== false,
  };
}

export function durationLabel(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60000) return `${(ms / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} sn`;
  if (ms < 3600000) return `${Math.floor(ms / 60000)} dk ${Math.floor(ms / 1000) % 60} sn`;
  const hrs = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${hrs} sa ${mins} dk ${secs} sn`;
}

export function timingSummary(task) {
  const t = task.timing;
  if (!t) return '';
  if (Number.isFinite(t.totalMs)) return `${t.receivedAt ? 'Toplam' : 'Kayıttan sonra'} ${durationLabel(t.totalMs)}`;
  if (TERMINAL_STATES.has(task.state)) return 'Süre bilinmiyor';
  const phase = task.state === 'queued' ? 'Kuyrukta' : task.state === 'starting' ? 'Hazırlanıyor'
    : task.state === 'cancelling' ? 'Durduruluyor' : t.lastOutputAt ? 'CLI çıktı verdi' : 'İlk CLI çıktısı bekleniyor';
  return [phase, Number.isFinite(t.elapsedMs) ? durationLabel(t.elapsedMs) : ''].filter(Boolean).join(' · ');
}

export function timingCard(task) {
  const t = task.timing;
  if (!t) return null;
  const card = document.createElement('section');
  card.className = 'task-timing';
  card.setAttribute('aria-label', 'Çağrı süreleri');
  const heading = document.createElement('strong');
  heading.textContent = timingSummary(task);
  const grid = document.createElement('dl');
  for (const [label, ms] of [
    ['Kabul', t.admissionMs], ['Kuyruk', t.queueMs], ['Hazırlık', t.setupMs],
    ['CLI çalışması', t.runMs], ['İlk çıktıya kadar', t.firstOutputMs],
  ]) {
    if (!Number.isFinite(ms)) continue;
    const item = document.createElement('div');
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = label;
    value.textContent = durationLabel(ms);
    item.append(term, value);
    grid.append(item);
  }
  const note = document.createElement('small');
  note.textContent = !t.receivedAt ? 'Eski kayıt. Kabul ve ilk çıktı süreleri ölçülmedi.'
    : t.firstOutputAt ? 'İlk çıktı, CLI süresine dahildir. Bir oturum bildirimi de olabilir.'
    : TERMINAL_STATES.has(task.state) ? 'CLI çıktısı kaydedilmedi.' : 'Süreler sunucuda ölçülür.';
  card.append(heading, grid, note);
  return card;
}
