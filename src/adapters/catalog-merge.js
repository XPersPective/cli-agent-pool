import { PoolError } from '../config.js';
import { cleanModelDisplayName, modelFiltered, sortEfforts } from '../../web/pool-state.js';
import { MAX_ROUTE_MODELS } from './diagnostics.js';

const authoritativeCatalogAdapters = new Set(['agy', 'codex', 'claude', 'qoder', 'mimo', 'lmstudio', 'ollama']);

// Yeni çekilen model listesini mevcut rotanın modellerine uygular: yeni model ekler, mevcut
// modelin gösterilen adını (ör. ZCode varsayılan modeli) ve effort listesini tazeler.
// Kullanıcının sahiplendiği alanlar (enabled, memberships, order, group) korunur.
export function applyDiscoveredModels(route, discoveredModels = [], adapter = route?.adapter) {
  let added = 0;
  let refreshed = 0;
  for (const model of discoveredModels) {
    if (!model?.id) continue;
    if (adapter === 'claude' && ['opus', 'sonnet', 'haiku'].includes(model.id) && route.models.some(existing => existing.id.startsWith(`claude-${model.id}-`))) continue;
    const existing = route.models.find(item => item.id === model.id);
    if (!existing) {
      if (route.models.length < MAX_ROUTE_MODELS) {
        const { free, ...cleanModel } = model;
        route.models.push({ ...cleanModel, ...(free === true ? { billing: 'free' } : {}) });
        added++;
      }
      continue;
    }
    if (typeof model.alias === 'string' && model.alias && model.alias !== existing.alias) {
      existing.alias = model.alias;
      refreshed++;
    }
    if (Array.isArray(model.efforts) && model.efforts.length && (existing.efforts || []).join('|') !== model.efforts.join('|')) {
      existing.efforts = [...model.efforts];
      refreshed++;
    }
  }
  if (['lmstudio', 'ollama'].includes(adapter)) {
    route.models = route.models.filter(model => model.id !== 'default' || model.memberships?.length || ['high', 'medium', 'low'].includes(model.group));
  }
  return { added, refreshed };
}

export function migrateFilterAliases(filters, routeId, catalog) {
  for (const item of catalog?.models || []) {
    if (!item.variants) continue;
    for (const rule of filters || []) {
      if (rule.match === 'model' && (!rule.routeId || rule.routeId === routeId) && item.aliases?.includes(rule.value)) {
        rule.value = item.id;
      }
    }
  }
}

export function mergeCatalogModels(route, catalog, filters = [], options = {}) {
  const staged = structuredClone(route);
  const nextFilters = structuredClone(filters);
  migrateFilterAliases(nextFilters, route.id, catalog);
  const added = mergeCatalogModelsInto(staged, catalog, nextFilters, options);
  route.models = staged.models;
  filters.splice(0, filters.length, ...nextFilters);
  return added;
}

function mergeCatalogModelsInto(route, catalog, filters, options = {}) {
  let added = 0;
  // A first catalog fill is not "new"; later arrivals carry isNew until the owner sees them.
  const markNew = options?.markNew ?? route.models.length > 0;
  if (route.adapter === 'opencode') {
    const catalogModels = new Map(catalog.models.map(model => [model.id, model]));
    for (const model of route.models) {
      const item = catalogModels.get(model.id);
      if (item?.free === true) model.billing = 'free';
      else if (model.billing === 'free') delete model.billing;
    }
  }
  // Only authoritative live catalogs retire models; a disappeared model is kept (with its
  // memberships) and marked unavailable. Manually added models on API/paid routes stay usable.
  if (catalog.models.length > 0 && (authoritativeCatalogAdapters.has(route.adapter) || (route.adapter === 'opencode' && !route.api && !route.argsTemplate?.length && route.billing !== 'paid_api' && catalog.authoritative !== false))) {
    const available = new Set(catalog.models.flatMap(item => [item.id, ...(item.aliases || []), ...Object.values(item.variants || {})]));
    for (const model of route.models) {
      if (!available.has(model.id)) model.catalogAvailable = false;
    }
  }
  for (const item of catalog.models) {
    if (item.variants) {
      const previous = route.models.filter(model => model.id === item.id || item.aliases?.includes(model.id));
      if (previous.length) {
        const merged = structuredClone(previous.find(model => model.id === item.id) || previous[0]);
        const members = new Map();
        for (const model of previous) {
          const inferredEffort = Object.entries(item.variants).find(([, id]) => id === model.id)?.[0];
          for (const member of model.memberships ?? (['high', 'medium', 'low'].includes(model.group) ? [{ group: model.group, effort: model.defaultEffort }] : [])) {
            const value = { ...member, ...(member.effort || inferredEffort ? { effort: member.effort || inferredEffort } : {}) };
            if (members.has(value.group) && members.get(value.group).effort !== value.effort) throw new PoolError('MODEL_VARIANT_CONFLICT', `${item.id}: aynı havuzdaki eski varyantların eforları çakışıyor. Önce üyelikleri düzenleyin.`);
            if (value.effort && !item.efforts.includes(value.effort)) throw new PoolError('CATALOG_EFFORT_CHANGED', 'Kayıtlı havuz eforu yeni katalogda yok.');
            members.set(value.group, value);
          }
        }
        const cleanName = cleanModelDisplayName(item.id, item.name || item.id).slice(0, 100);
        const cleanEfforts = sortEfforts(item.efforts);
        Object.assign(merged, { id: item.id, alias: cleanName, variants: item.variants, efforts: cleanEfforts, memberships: [...members.values()] });
        delete merged.catalogAvailable;
        if (merged.defaultEffort && !cleanEfforts.includes(merged.defaultEffort)) delete merged.defaultEffort;
        route.models = route.models.filter(model => !previous.includes(model));
        route.models.push(merged);
        continue;
      }
    }
    const existing = route.models.find(model => model.id === item.id) || route.models.find(model => item.aliases?.includes(model.id));
    if (existing) {
      const cleanEfforts = sortEfforts(item.efforts);
      if (existing.memberships?.some(member => member.effort && !cleanEfforts.includes(member.effort))) throw new PoolError('CATALOG_EFFORT_CHANGED', 'Katalogda havuz eforu artık desteklenmiyor. Önce o modelin havuz eforunu düzenleyin.');
      existing.id = item.id;
      delete existing.catalogAvailable;
      existing.alias = cleanModelDisplayName(item.id, item.name || item.id).slice(0, 100);
      existing.efforts = cleanEfforts;
      if (item.variants) existing.variants = item.variants;
      if (!cleanEfforts.includes(existing.defaultEffort)) delete existing.defaultEffort;
    } else {
      if (modelFiltered(filters, route.id, item.id)) continue;
      if (route.models.length >= MAX_ROUTE_MODELS && (route.adapter === 'opencode' || route.adapter === 'mimo')) {
        const liveIds = new Set(catalog.models.map(m => m.id));
        const pruneIdx = route.models.findIndex(m => !liveIds.has(m.id) && !(m.memberships?.length)
          && m.enabled !== false && m.order === undefined && !modelFiltered(filters, route.id, m.id) && (!m.group || m.group === 'unassigned'));
        if (pruneIdx >= 0) route.models.splice(pruneIdx, 1);
      }
      if (route.models.length < MAX_ROUTE_MODELS) {
        route.models.push({ id: item.id, alias: cleanModelDisplayName(item.id, item.name || item.id).slice(0, 100), group: 'unassigned', memberships: [], enabled: true, ...(markNew ? { isNew: true } : {}), efforts: sortEfforts(item.efforts), ...(route.adapter === 'opencode' && item.free === true ? { billing: 'free' } : {}), ...(item.variants ? { variants: item.variants } : {}), kinds: ['mmx', 'ollama', 'lmstudio', 'omniroute'].includes(route.adapter) ? ['text'] : ['text', 'read', 'write'] });
        added++;
      }
    }
  }
  if (route.adapter === 'zcode') {
    const runnable = route.models.find(model => model.id === 'zcode-default');
    const stale = route.models.filter(model => model.id !== 'zcode-default' && model.catalogAvailable !== false);
    for (const model of stale) model.catalogAvailable = false;
    if (runnable && stale.length) {
      const members = new Map();
      for (const model of [runnable, ...stale]) {
        const list = model.memberships ?? (['high', 'medium', 'low'].includes(model.group) ? [{ group: model.group, ...(model.defaultEffort ? { effort: model.defaultEffort } : {}) }] : []);
        for (const member of list) if (!members.has(member.group)) members.set(member.group, { ...member });
      }
      if (members.size) {
        runnable.memberships = [...members.values()];
        runnable.group = runnable.memberships[0].group;
      }
      for (const model of stale) { model.memberships = []; model.group = 'unassigned'; }
    }
  }
  return added;
}
