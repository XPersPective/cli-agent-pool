import { ADAPTER_LABELS, cleanModelDisplayName, quotaApplies, quotaWindowShortLabel, sortEfforts } from '../web/pool-state.js';

const REMOTE_TOOL_LABELS = Object.freeze({
  ...ADAPTER_LABELS,
  mcode: 'MiniMax',
  mmx: 'MiniMax',
});

export function toolLabelFor(adapter = '') {
  const key = String(adapter || '').toLowerCase();
  return Object.hasOwn(REMOTE_TOOL_LABELS, key) ? REMOTE_TOOL_LABELS[key] : (adapter ? String(adapter) : '');
}

export function shortWindowLabel(window) {
  const label = quotaWindowShortLabel(window);
  return label === 'Kota' ? (String(window?.name || '').split(':').pop()?.trim().slice(0, 8) || 'kota') : label;
}

export function enrichModel(model, routeWindowsByRoute, routeMetaByRoute = new Map()) {
  const cleanEfforts = sortEfforts(model.efforts);
  const cleanEffort = model.effort && model.effort !== 'default' ? model.effort : '';
  const cleanName = cleanModelDisplayName(model.modelId || model.id, model.name || model.alias);
  const routeWins = routeWindowsByRoute.get(model.routeId) || [];
  const applicable = routeWins.filter(w => quotaApplies(w, model.modelId || model.id) && Number.isFinite(w.remainingPercent));
  const byLabel = new Map();
  for (const w of applicable) {
    const label = shortWindowLabel(w);
    const prev = byLabel.get(label);
    if (!prev || w.remainingPercent < prev.remainingPercent) {
      byLabel.set(label, { label, name: w.name, remainingPercent: w.remainingPercent, resetsAt: w.resetsAt ?? null });
    }
  }
  const order = { '5s': 0, 'Kısa': 0, '1g': 1, '7g': 2, '30g': 3 };
  const quotaWindows = [...byLabel.values()].sort((a, b) => (order[a.label] ?? 9) - (order[b.label] ?? 9));
  const meta = routeMetaByRoute.get(model.routeId) || {};
  const adapter = model.adapter || meta.adapter || '';
  return {
    ...model,
    name: cleanName,
    adapter,
    toolLabel: toolLabelFor(adapter),
    email: model.email || meta.email || '',
    account: model.account || meta.account || '',
    accountLabel: model.accountLabel || meta.accountLabel || '',
    billing: model.billing || meta.billing || '',
    quotaStatus: ['auth_required', 'verification_required', 'duplicate_account'].includes(meta.quotaStatus)
      ? meta.quotaStatus
      : (model.quota?.status || meta.quotaStatus || ''),
    effort: cleanEffort,
    efforts: cleanEfforts,
    quotaWindows,
  };
}

export function sortModelsAlpha(list = []) {
  return [...list].sort((a, b) => String(a.name || a.modelId || '').localeCompare(String(b.name || b.modelId || ''), 'tr', { sensitivity: 'base' }));
}
