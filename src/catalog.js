import { z } from 'zod';
import { PoolError } from './config.js';
import { accountQuotaState, effectiveQuotaStatus, freeUsageInfo, activeQuotaWindows, matchingQuotaWindows, quotaApplies, cleanModelDisplayName, sortEfforts } from '../web/pool-state.js';

const page = { limit: z.number().int().min(1).max(40).default(12), offset: z.number().int().min(0).max(100000).default(0) };
const kind = z.enum(['text', 'read', 'write']).optional();
export const catalogSchema = z.object({
  view: z.enum(['overview', 'models']).optional(), kind,
  billing: z.enum(['subscription', 'token_plan', 'free_credits', 'free', 'paid_api', 'unknown']).optional(),
  routeId: z.string().max(100).optional(), adapter: z.string().max(100).optional(),
  query: z.string().trim().max(100).optional(), ...page,
}).strict();
export const categoryQuerySchema = z.object({ group: z.string().min(1).max(64).optional(), kind, ...page }).strict();
export const quotaOverviewSchema = z.object({ includeWindows: z.boolean().optional(), routeId: z.string().max(100).optional() }).strict();

// Scopes with no pooled targets must disappear. An empty models array means
// "account-wide" to existing clients, which would invert this restriction.
export function publicQuotaWindows(windows, models, now = Date.now()) {
  return activeQuotaWindows(windows, now).flatMap(window => {
    if (!window.models?.length) return [window];
    const covered = [...new Set(models.filter(m => quotaApplies(window, m.id, m.billing)).map(m => m.id))];
    if (!covered.length) return [];
    const { excludeModels, ...safe } = window;
    // Preserve the established Gemini family aliases for plain-text readers.
    if (window.models.includes('gemini')) {
      const aliases = window.models.filter(scope => ['gemini-flash', 'gemini-pro', 'hydrogen', 'neon'].includes(scope));
      return [{ ...safe, models: [...new Set([...aliases, ...covered])], scopeKind: 'exact' }];
    }
    return [{ ...safe, models: covered, scopeKind: 'exact' }];
  });
}

// Cached per-connection status for quick agent checks; never invokes a CLI.
export function quotaOverview(pool, input = {}) {
  const request = quotaOverviewSchema.parse(input);
  const routes = pool.config.routes.filter(r => r.enabled && (!request.routeId || r.id === request.routeId));
  if (request.routeId && !routes.length) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
  const models = pool.pooledModels().filter(m => m.enabled);
  const duplicateRoutes = typeof pool.duplicateRouteMap === 'function' ? pool.duplicateRouteMap() : new Map();
  const now = Date.now();
  const connections = routes.map(route => {
    const q = pool.store.quota(route.id);
    const duplicateOf = duplicateRoutes.get(route.id) || null;
    const routeModels = models.filter(m => m.routeId === route.id);
    const measured = activeQuotaWindows(q?.windows, now).filter(w => Number.isFinite(w.remainingPercent));
    const windows = publicQuotaWindows(measured, routeModels, now);
    // Never misrepresent a single model's depleted window (e.g. Argon 0%) as the whole account's balance.
    const accountLevelWindows = q?.scope === 'model' ? windows.filter(w => !w.models?.length) : windows;
    const tightest = [...accountLevelWindows].sort((a, b) => a.remainingPercent - b.remainingPercent)[0];
    let status = duplicateOf ? 'duplicate_account' : (effectiveQuotaStatus(q, now) || 'unknown');
    if (!duplicateOf && q?.scope === 'model' && ['available', 'rate_limited'].includes(status) && measured.length) {
      status = accountQuotaState(measured, now) === 'quota_exhausted' ? 'rate_limited' : 'available';
    }
    return { routeId: route.id, accountLabel: accountLabelOf(pool, route.id), adapter: route.adapter, billing: route.billing,
      ...(route.profile ? { account: route.profile } : {}), ...(q?.email || route.email ? { email: q?.email || route.email } : {}),
      ...(duplicateOf ? { duplicateOf, note: `Paylaşımlı oturum ${duplicateOf} ile aynı hesaba geçti; kopya modeller gizlendi. Ayarlar'dan izole profile geçin.` } : {}),
      models: duplicateOf ? 0 : routeModels.length,
      status,
      ...(q?.scope ? { scope: q.scope } : {}),
      ...(tightest ? { remainingPercent: tightest.remainingPercent, resetsAt: tightest.resetsAt ?? null } : {}),
      ...(q ? { observedAt: q.observedAt, stale: Boolean(q.stale) || (now - Date.parse(q.observedAt) >= 60000) } : {}),
      ...(request.routeId || request.includeWindows ? { windows: windows.map(w => ({ name: w.name, remainingPercent: w.remainingPercent, resetsAt: w.resetsAt ?? null, ...(Number.isFinite(w.windowMinutes) ? { windowMinutes: w.windowMinutes } : {}), ...(w.cooldown ? { cooldown: true, ...(w.shortName ? { shortName: w.shortName } : {}) } : {}), ...(w.basis ? { basis: w.basis } : {}), ...(w.models?.length ? { models: w.models, scopeKind: w.scopeKind } : {}), ...(w.partial ? { partial: true } : {}) })) } : {}) };
  });
  return { total: connections.length, connections, live: 'pool_get_quotas {routeId} or GET /api/quotas/<routeId>?live=1' };
}

function quotaSummary(pool, model) {
  const q = pool.store.quota(model.routeId);
  if (!q) return { status: 'unknown' };
  const now = Date.now();
  const applicable = matchingQuotaWindows(q, model.id, now, model.billing).filter(w => Number.isFinite(w.remainingPercent));
  const tightest = applicable.sort((a, b) => a.remainingPercent - b.remainingPercent)[0];
  const freeUsage = freeUsageInfo(q, model.id, now);
  let status = effectiveQuotaStatus(q, now);
  if (q.scope === 'model' && ['available', 'rate_limited'].includes(status)) {
    status = !tightest ? (q.informational ? 'available' : 'unknown') : tightest.remainingPercent <= 0 ? 'rate_limited' : 'available';
  }
  return { status, ...(tightest ? { remainingPercent: tightest.remainingPercent, resetsAt: tightest.resetsAt ?? null } : {}),
    ...(freeUsage ? { estimatedRequestsToday: freeUsage.requests } : {}),
    observedAt: q.observedAt, stale: Boolean(q.stale) || (now - Date.parse(q.observedAt) >= 60000) };
}
// routeId stays the internal key; accountLabel is the identity the owner recognizes.
export function accountLabelOf(pool, routeId) {
  return typeof pool.accountLabel === 'function' ? pool.accountLabel(routeId) : null;
}
export function compactModel(pool, model) {
  const email = pool.store.quota(model.routeId)?.email || pool.config.routes.find(route => route.id === model.routeId)?.email;
  const sortedEfforts = sortEfforts(model.efforts);
  const label = accountLabelOf(pool, model.routeId);
  return { routeId: model.routeId, ...(label ? { accountLabel: label } : {}), ...(model.account && model.account !== 'default' ? { account: model.account } : {}), ...(email ? { email } : {}), modelId: model.id, name: cleanModelDisplayName(model.id, model.alias),
    ...(model.group && model.group !== 'unassigned' ? { category: model.group } : { categories: model.categories || [] }),
    ...(model.defaultEffort && model.defaultEffort !== 'default' ? { effort: model.defaultEffort } : {}),
    ...(sortedEfforts.length ? { efforts: sortedEfforts } : {}), kinds: model.kinds, billing: model.billing,
    quota: quotaSummary(pool, model) };
}
const paginate = (items, request) => ({ total: items.length, nextOffset: request.offset + request.limit < items.length ? request.offset + request.limit : null });

// Discovery reads cached metadata only; no CLI/model invocation.
export function compactCatalog(pool, input = {}) {
  const request = catalogSchema.parse(input), query = request.query?.toLowerCase();
  const duplicateRoutes = typeof pool.duplicateRouteMap === 'function' ? pool.duplicateRouteMap() : new Map();
  const all = pool.pooledModels().filter(m => m.enabled && (request.routeId ? true : !duplicateRoutes.has(m.routeId)));
  if (!request.view && !request.kind && !request.billing && !request.routeId && !request.adapter && !request.query) {
    const sources = [...new Set(all.map(m => m.billing))].map(billing => ({ billing, count: all.filter(m => m.billing === billing).length }));
    const providers = [...new Set(all.map(m => m.adapter))].map(adapter => ({ adapter, count: all.filter(m => m.adapter === adapter).length }));
    return { total: all.length, sources, providers, next: { tool: 'pool_catalog', arguments: { view: 'models', limit: 12 } } };
  }
  const matches = all.filter(m => (!request.kind || m.kinds.includes(request.kind)) &&
    (!request.billing || m.billing === request.billing) && (!request.routeId || m.routeId === request.routeId) &&
    (!request.adapter || m.adapter === request.adapter) && (!query || [m.id, m.alias, cleanModelDisplayName(m.id, m.alias), m.adapter, m.routeId].some(s => s?.toLowerCase().includes(query))));
  return { ...paginate(matches, request), models: matches.slice(request.offset, request.offset + request.limit).map(m => compactModel(pool, m)) };
}
export function categoryPage(pool, input = {}) {
  const request = categoryQuerySchema.parse(input);
  const duplicateRoutes = typeof pool.duplicateRouteMap === 'function' ? pool.duplicateRouteMap() : new Map();
  const models = pool.models().filter(m => m.enabled && !duplicateRoutes.has(m.routeId) && (!request.kind || m.kinds.includes(request.kind)));
  if (request.group) {
    const category = pool.config.categories.find(c => c.id === request.group);
    if (!category) throw new PoolError('CATEGORY_NOT_FOUND', 'Kategori bulunamadı.');
    const matches = models.filter(m => m.group === request.group);
    return { category, ...paginate(matches, request), models: matches.slice(request.offset, request.offset + request.limit).map(m => compactModel(pool, m)) };
  }
  const categories = pool.config.categories.map(c => ({ ...c, count: models.filter(m => m.group === c.id).length }));
  return { ...paginate(categories, request), categories: categories.slice(request.offset, request.offset + request.limit) };
}
