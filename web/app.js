import { categoriesOf, isCategoryId, removeCategory } from '/categories.js';
import { installDomTranslator, bindLangControls, getLang } from '/i18n.js';
import { getViewFocus, handlePageTabKeys, apiSettingsErrors, setApiFieldError } from '/view-focus.js';
import { loadUiCatalogPrefs, saveUiCatalogPrefs, applyUiCatalogPrefs, cardVariantDisplayMode, renderUiCatalogStudio } from '/ui-catalog.js';
import {
  quotaLevel, timingCard, timingSummary, durationLabel, sessionLabel, groupTasksByConversation,
  memberships,
  visibleRoutes,
  mergeScanDraft,
  addMembership,
  modelSaveConfig,
  batchModelSaveConfig,
  preferenceSaveConfig,
  quotaWindows,
  quotaWindowLabel,
  quotaWindowPercent,
  sortQuotaWindows,
  modelIssueInfo,
  quotaMatches,
  effortLabel,
  modelIdentity,
  modelFamily,
  modelFiltered,
  isSettingsFiltered,
  setRouteModelSettingsFilter,
  unhideModels,
  sortModels,
  cleanRouteLabel,
  accountLabel,
  ADAPTER_LABELS,
  adapterDisplayName,
  formatObservedAgo,
  formatResetPhrase,
  formatAccountCompactBars,
  validateGoogleVerificationUrl,
  toolGroupsForRoutes,
  filterHierarchy,
  quotasSignature,
  settingsViewSignature,
  formatAccountQuotaGroups,
  formatCompactQuotaWindows,
  normalizeDisplayMode,
  cleanModelDisplayName,
  sortEfforts,
} from '/pool-state.js';
import { dismissOnBackdrop } from '/dialogs.js';
import { capabilityLabel } from '/capabilities.js';

const $ = id => document.getElementById(id);
document.querySelectorAll('dialog').forEach(dismissOnBackdrop);

const labels = {
  queued: 'Sırada',
  starting: 'Başlatılıyor',
  running: 'Çalışıyor',
  succeeded: 'Tamamlandı',
  failed: 'Başarısız',
  timed_out: 'Süre doldu',
  cancelling: 'Durduruluyor',
  cancelled: 'Durduruldu',
  needs_review: 'Elle inceleme gerekli',
};
const billingLabels = {
  subscription: 'Abonelik',
  token_plan: 'Token planı',
  free_credits: 'Günlük / ücretsiz kredi',
  free: 'Ücretsiz',
  paid_api: 'Ücretli API',
  unknown: 'Doğrulanmadı',
};
const activeBillings = new Set(['subscription', 'token_plan', 'free_credits', 'free', 'paid_api']);
const adapterLabels = ADAPTER_LABELS;
const groupLabels = {
  __all__: 'Tümünü Göster',
  high: 'Yüksek',
  medium: 'Orta',
  low: 'Hafif',
  free: 'Ücretsiz',
  unassigned: 'Sınıflandırılmamış',
};
const categoryPresetDefs = [
  { id: 'coding', name: 'Kodlama' },
  { id: 'fast', name: 'Hızlı' },
  { id: 'reasoning', name: 'Analiz' },
  { id: 'vision', name: 'Görsel / Çoklu ortam' },
  { id: 'backup', name: 'Yedek' },
];
const activeStates = new Set(['queued', 'starting', 'running', 'cancelling']);
const accountWaits = new Set();
const switchWaits = new Set();
const accountAdapters = new Set(['codex', 'claude', 'agy', 'zcode', 'qwen', 'kimi', 'mcode', 'mmx', 'qoder', 'mimo']);

let snapshot = null;
let settings = null;
let baseConfig = null;
let busy = false;
let refreshing = false;
let serviceStopped = false;
let sessionExpired = false;
let selectedTask = null;
let selectedTaskStamp = '';
let poolDirty = false;
let selectedRoute = '';
let selectedGroup = '__all__';
let selectedPoolSubgroup = '';
let selectedHiddenSubgroup = '';
let selectedHiddenReason = '__all__';
let poolNav = { tool: '__all__', routeId: '__all__', family: '__all__' };
let catalogNav = { tool: '__all__', routeId: '__all__', family: '__all__' };
let hiddenNav = { tool: '__all__', routeId: '__all__', family: '__all__' };
let selectedSettingsTool = '__all__';
const selectedSettingsRoute = new Map();
let selectedSettingsAllRoute = '';
const collapsedSettingsTools = new Set();
const routeModelsFamily = new Map();
let displayMode = 'detailed';
const expandedMiniCards = new Set();
let noticeTimer;
let selectedFamily = '';
let selectedEmail = '';
let showDisabledRoutes = false;
let quotasRefreshing = false;
let quotaErrors = {};
let lastRenderedQuotasSig = '';

function syncQuotaViews(forceRender = false) {
  if (!snapshot || !settings) return false;
  const nextSig = quotasSignature(snapshot.quotas || {}, quotaErrors || {});
  if (!forceRender && nextSig === lastRenderedQuotasSig) return false;
  lastRenderedQuotasSig = nextSig;
  renderPool();
  if (!$('settings').hidden) renderSettings();
  return true;
}

function applyQuotaSnapshot(updates = {}, errorUpdates = {}, { replaceErrors = false } = {}) {
  if (!snapshot) return false;
  snapshot.quotas = { ...(snapshot.quotas || {}), ...updates };
  if (replaceErrors) {
    quotaErrors = { ...errorUpdates };
  } else {
    const nextErrors = { ...quotaErrors };
    for (const id of Object.keys(updates)) delete nextErrors[id];
    for (const [id, msg] of Object.entries(errorUpdates)) {
      if (msg) nextErrors[id] = msg;
      else delete nextErrors[id];
    }
    quotaErrors = nextErrors;
  }
  return syncQuotaViews();
}
let pendingPoolModel = null;
let pendingPoolBatch = null;
const selectedPoolItems = new Set();
const selectedCatalogItems = new Set();
const selectedHiddenItems = new Set();
let categoryEditorStamp = '';
let dragPayload = null;
let refreshTimerId = null;
let catalogSyncing = false;
const routeModelsSearch = new Map();

let viewPreferences = {};
try {
  viewPreferences = JSON.parse(localStorage.getItem('pool-view') || '{}');
  if (!viewPreferences || typeof viewPreferences !== 'object' || Array.isArray(viewPreferences)) viewPreferences = {};
} catch { /* Browser defaults remain usable. */ }

const validNavState = obj => ({
  tool: typeof obj?.tool === 'string' && obj.tool ? obj.tool : '__all__',
  routeId: typeof obj?.routeId === 'string' && obj.routeId ? obj.routeId : '__all__',
  family: typeof obj?.family === 'string' && obj.family ? obj.family : '__all__',
});
selectedRoute = typeof viewPreferences.selectedRoute === 'string' ? viewPreferences.selectedRoute : '';
selectedFamily = typeof viewPreferences.selectedFamily === 'string' ? viewPreferences.selectedFamily : '';
selectedEmail = typeof viewPreferences.selectedEmail === 'string' ? viewPreferences.selectedEmail : '';
selectedPoolSubgroup = typeof viewPreferences.selectedPoolSubgroup === 'string' ? viewPreferences.selectedPoolSubgroup : '';
selectedHiddenSubgroup = typeof viewPreferences.selectedHiddenSubgroup === 'string' ? viewPreferences.selectedHiddenSubgroup : '';
selectedHiddenReason = typeof viewPreferences.selectedHiddenReason === 'string' && viewPreferences.selectedHiddenReason ? viewPreferences.selectedHiddenReason : '__all__';
selectedSettingsTool = typeof viewPreferences.selectedSettingsTool === 'string' && viewPreferences.selectedSettingsTool ? viewPreferences.selectedSettingsTool : '__all__';
selectedSettingsAllRoute = typeof viewPreferences.selectedSettingsAllRoute === 'string' ? viewPreferences.selectedSettingsAllRoute : '';
if (Array.isArray(viewPreferences.collapsedSettingsTools)) {
  for (const item of viewPreferences.collapsedSettingsTools) {
    if (typeof item === 'string' && item) collapsedSettingsTools.add(item);
  }
}
poolNav = validNavState(viewPreferences.poolNav);
catalogNav = validNavState(viewPreferences.catalogNav);
hiddenNav = validNavState(viewPreferences.hiddenNav);
if (viewPreferences.selectedSettingsRoute && typeof viewPreferences.selectedSettingsRoute === 'object') {
  for (const [k, v] of Object.entries(viewPreferences.selectedSettingsRoute)) {
    if (typeof v === 'string' && v) selectedSettingsRoute.set(k, v);
  }
}
if (viewPreferences.selectedGroup === '__all__' || isCategoryId(viewPreferences.selectedGroup)) {
  selectedGroup = viewPreferences.selectedGroup;
}
displayMode = normalizeDisplayMode(viewPreferences.displayMode);
if (typeof viewPreferences.showDisabledRoutes === 'boolean') showDisabledRoutes = viewPreferences.showDisabledRoutes;

function rememberView() {
  try {
    localStorage.setItem('pool-view', JSON.stringify({
      ...viewPreferences,
      selectedRoute,
      selectedFamily,
      selectedEmail,
      selectedGroup,
      selectedPoolSubgroup,
      selectedHiddenSubgroup,
      selectedHiddenReason,
      selectedSettingsTool,
      selectedSettingsAllRoute,
      collapsedSettingsTools: [...collapsedSettingsTools],
      selectedSettingsRoute: Object.fromEntries(selectedSettingsRoute),
      poolNav,
      catalogNav,
      hiddenNav,
      showDisabledRoutes,
      displayMode,
    }));
  } catch { /* Current-page choices still work. */ }
}

const persistedSelectIds = [
  'catalog-view',
  'catalog-sort',
  'member-view',
  'member-billing-filter',
  'member-sort',
  'quota-filter',
  'billing-filter',
  'hidden-view',
  'hidden-sort',
];
for (const id of persistedSelectIds) {
  const control = $(id);
  if (!control) continue;
  if ([...control.options].some(option => option.value === viewPreferences[id])) control.value = viewPreferences[id];
  control.addEventListener('change', () => {
    viewPreferences[id] = control.value;
    if (id === 'member-view') selectedPoolSubgroup = '';
    if (id === 'hidden-view') { selectedHiddenSubgroup = ''; selectedHiddenItems.clear(); }
    rememberView();
    if ($('pool-models')) $('pool-models').scrollTop = 0;
    renderPool();
  });
}

function updateDisabledToggle() {
  const btn = $('toggle-disabled-routes');
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(showDisabledRoutes));
  btn.textContent = showDisabledRoutes ? 'Kapalı modelleri gizle' : 'Kapalı modelleri göster';
}
updateDisabledToggle();
$('toggle-disabled-routes')?.addEventListener('click', () => {
  showDisabledRoutes = !showDisabledRoutes;
  updateDisabledToggle();
  rememberView();
  renderPool();
});

function setPanel(name, open) {
  const content = $(`${name}-content`), toggle = $(`toggle-${name}`), area = $(`${name}-area`);
  if (!content || !toggle || !area) return;
  content.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  area.classList.toggle('collapsed', !open);
  if (name === 'catalog' || name === 'pool') {
    $('pool-panel').classList.toggle('catalog-closed', $('catalog-content').hidden);
  }
}
for (const name of ['pool', 'catalog', 'hidden']) {
  const defaultOpen = name === 'hidden' ? viewPreferences[name] === true : viewPreferences[name] !== false;
  setPanel(name, defaultOpen);
  $(`toggle-${name}`)?.addEventListener('click', () => {
    const open = $(`${name}-content`).hidden;
    setPanel(name, open);
    viewPreferences[name] = open;
    rememberView();
  });
}

function routeEmail(routeId) {
  const fromSnap = snapshot?.quotas?.[routeId]?.email || snapshot?.connections?.find(c => c.id === routeId)?.email;
  if (fromSnap) return fromSnap;
  return settings?.config?.routes?.find(r => r.id === routeId)?.email || '';
}

function emailsMap() {
  const map = {};
  for (const route of settings?.config?.routes || []) {
    const mail = routeEmail(route.id);
    if (mail) map[route.id] = mail;
  }
  return map;
}

function categoryNamesMap() {
  const map = { ...groupLabels };
  for (const cat of categoriesOf(settings?.config || {})) map[cat.id] = cat.name;
  return map;
}

function sortContext(group = selectedGroup) {
  return {
    quotas: snapshot?.quotas || {},
    emails: emailsMap(),
    quotaErrors,
    group,
    categoryNames: categoryNamesMap(),
  };
}

const poolGroups = () => categoriesOf(settings?.config || {}).map(category => category.id);
const isAllGroup = group => group === '__all__';
const groupLabel = group => {
  if (group === '__all__') return groupLabels.__all__;
  return settings?.config.categories?.find(category => category.id === group)?.name || groupLabels[group] || group;
};
const activeRoutesForDisplay = () => {
  if (!settings?.config) return [];
  return visibleRoutes(settings.config).filter(route => !snapshot?.quotas?.[route.id]?.duplicateOf);
};
function pruneInactiveRouteSelections() {
  const activeRoutes = activeRoutesForDisplay();
  const activeRouteIds = new Set(activeRoutes.map(r => r.id));
  const activeTools = new Set(activeRoutes.map(r => r.adapter));
  const activeEmails = new Set(activeRoutes.map(r => routeEmail(r.id) || '__no_email__'));
  for (const nav of [poolNav, catalogNav, hiddenNav]) {
    if (nav.routeId !== '__all__' && !activeRouteIds.has(nav.routeId)) {
      nav.routeId = '__all__';
      nav.family = '__all__';
    }
    if (nav.tool !== '__all__' && !activeTools.has(nav.tool)) {
      nav.tool = '__all__';
      nav.routeId = '__all__';
      nav.family = '__all__';
    }
  }
  if (selectedPoolSubgroup && selectedPoolSubgroup !== '__all__' && !activeEmails.has(selectedPoolSubgroup)) selectedPoolSubgroup = '';
  if (selectedHiddenSubgroup && selectedHiddenSubgroup !== '__all__' && !activeEmails.has(selectedHiddenSubgroup)) selectedHiddenSubgroup = '';
  if (selectedEmail && selectedEmail !== '__all__' && !activeEmails.has(selectedEmail)) selectedEmail = '';
  for (const set of [selectedPoolItems, selectedCatalogItems, selectedHiddenItems]) {
    for (const key of [...set]) {
      try {
        const [rId] = JSON.parse(key);
        if (!activeRouteIds.has(rId)) set.delete(key);
      } catch { set.delete(key); }
    }
  }
}
function billingMatches(route, model, filter) {
  if (!filter || filter === 'all') return true;
  const billing = model.billing || route.billing;
  if (filter === 'paid') return billing === 'paid_api';
  return billing === filter;
}

try { $('theme').value = localStorage.getItem('pool-theme-v2') || 'dark'; } catch { /* Storage may be disabled. */ }
function applyTheme() {
  const theme = ['light', 'dark', 'system'].includes($('theme').value) ? $('theme').value : 'dark';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === 'system' ? 'light dark' : theme;
  applyUiCatalogPrefs(loadUiCatalogPrefs());
}
applyTheme();
$('theme').addEventListener('change', () => {
  applyTheme();
  try { localStorage.setItem('pool-theme-v2', $('theme').value); } catch { /* Current-page theme still works. */ }
});

function syncUiCatalogControls(rerenderStudio = false) {
  const prefs = applyUiCatalogPrefs(loadUiCatalogPrefs());
  if ($('ui-palette')) $('ui-palette').value = prefs.palette;
  if ($('ui-card-variant')) $('ui-card-variant').value = prefs.cardVariant;
  if ($('ui-layout-variant')) $('ui-layout-variant').value = prefs.layoutVariant;
  if ($('pool-card-variant')) $('pool-card-variant').value = prefs.cardVariant;
  if ($('pool-layout-variant')) $('pool-layout-variant').value = prefs.layoutVariant;
  const expectedMode = cardVariantDisplayMode(prefs.cardVariant);
  if (expectedMode !== displayMode) displayMode = expectedMode;
  if (rerenderStudio && $('ui-catalog-preview')) {
    renderUiCatalogStudio($('ui-catalog-preview'), {
      onChange: next => {
        syncUiCatalogControls(false);
        const mode = cardVariantDisplayMode(next.cardVariant);
        if (mode !== document.body.dataset.displayMode) {
          displayMode = mode;
          updateDisplayModeUI();
          rememberView();
          renderPool();
        }
      },
    });
  }
}
syncUiCatalogControls(true);

function setCardVariant(variant) {
  const prefs = applyUiCatalogPrefs(saveUiCatalogPrefs({ cardVariant: variant }));
  syncUiCatalogControls(true);
  setDisplayMode(cardVariantDisplayMode(prefs.cardVariant));
}
function setLayoutVariant(layout) {
  applyUiCatalogPrefs(saveUiCatalogPrefs({ layoutVariant: layout }));
  syncUiCatalogControls(true);
}
$('ui-palette')?.addEventListener('change', () => {
  applyUiCatalogPrefs(saveUiCatalogPrefs({ palette: $('ui-palette').value }));
  syncUiCatalogControls(true);
});
$('ui-card-variant')?.addEventListener('change', () => setCardVariant($('ui-card-variant').value));
$('pool-card-variant')?.addEventListener('change', () => setCardVariant($('pool-card-variant').value));
$('ui-layout-variant')?.addEventListener('change', () => setLayoutVariant($('ui-layout-variant').value));
$('pool-layout-variant')?.addEventListener('change', () => setLayoutVariant($('pool-layout-variant').value));

function updateSave() {
  $('save-pool').hidden = !poolDirty;
  $('save-pool').disabled = busy || !poolDirty;
  $('save-pool').dataset.locked = String(!poolDirty);
  $('discard-settings').hidden = !poolDirty;
  try {
    if (poolDirty && baseConfig && settings) localStorage.setItem('pool-draft', JSON.stringify({ base: baseConfig, config: settings.config }));
    else localStorage.removeItem('pool-draft');
  } catch { /* Saving to the service remains available without browser storage. */ }
}
function dirty() { poolDirty = true; updateSave(); }

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function emptyState(title, desc, actionButtons = []) {
  const box = element('div', null, 'empty');
  box.append(element('strong', title, 'empty-title'));
  if (desc) box.append(element('p', desc, 'empty-desc'));
  if (actionButtons.length) {
    const row = element('div', null, 'empty-actions');
    row.append(...actionButtons);
    box.append(row);
  }
  return box;
}

const ADAPTER_ICON_PATHS = {
  agy: ['M12 3 4 19h4l4-8.2L16 19h4L12 3Z', 'M7.5 15h9'],
  codex: ['M12 2.8 19.6 7.2v9.6L12 21.2 4.4 16.8V7.2L12 2.8Z', 'M12 7.5v9M8 9.8l8 4.4M16 9.8l-8 4.4'],
  claude: ['M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9'],
  opencode: ['M8.5 7.5 4 12l4.5 4.5M15.5 7.5 20 12l-4.5 4.5M13.5 5.5l-3 13'],
  zcode: ['M5 6h14l-13 12h13'],
  qwen: ['M12 3 20 9.5 16.5 20h-9L4 9.5 12 3Z', 'M12 8.5v7'],
  mcode: ['M4 17V7l4.5 6L12 8l3.5 5L20 7v10'],
  mmx: ['M4 17V7l4.5 6L12 8l3.5 5L20 7v10'],
  kimi: ['M16.5 17.5A7.5 7.5 0 0 1 9 4.5a7.5 7.5 0 1 0 10.5 10.5 7.2 7.2 0 0 1-3 2.5Z'],
  mimo: ['M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 17.5v-11Z', 'M9 9.5h6M9 14.5h4'],
  qoder: ['M11.5 4.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'm15.5 15.5 4 4'],
  lmstudio: ['M4 7.5 12 4l8 3.5v9L12 20l-8-3.5v-9Z', 'M4 7.5 12 11l8-3.5M12 11v9'],
  ollama: ['M7 8a5 5 0 0 1 10 0v6a5 5 0 0 1-10 0V8Z', 'M9.5 10.5h.01M14.5 10.5h.01M10 14.5h4'],
  omniroute: ['M6 6h4v4H6zM14 6h4v4h-4zM10 14h4v4h-4z', 'M10 8h4M8 10l3 4M16 10l-3 4'],
  hermes: ['M5 7h14M5 12h10M5 17h14'],
  custom: ['m14.5 6.5 3 3-9.5 9.5H5v-3l9.5-9.5Z'],
};

function iconKeyFor(adapter, modelId = '') {
  const id = String(modelId || '').toLowerCase();
  if (adapter === 'agy') {
    if (/\b(claude|opus|sonnet|haiku|fable)\b/.test(id)) return 'claude';
    if (/\bgpt\b/.test(id)) return 'codex';
  }
  return ADAPTER_ICON_PATHS[adapter] ? adapter : 'custom';
}

function adapterIcon(adapter, modelId = '') {
  const key = iconKeyFor(adapter, modelId);
  const wrap = element('span', null, `tool-icon tool-${key}`);
  wrap.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of ADAPTER_ICON_PATHS[key] || ADAPTER_ICON_PATHS.custom) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  wrap.append(svg);
  return wrap;
}

function notice(message, error = false) {
  clearTimeout(noticeTimer);
  $('notice').textContent = message;
  $('notice').hidden = !message;
  $('notice').classList.toggle('error', error);
  if (!error) noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 5000);
}

async function call(operation, payload = {}) {
  try {
    const response = await fetch('/ui', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, payload }),
    });
    const value = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403 || value?.error?.code === 'UNAUTHORIZED') {
      sessionExpired = true;
      document.title = 'Oturum doldu — CLI Agent Pool';
      throw new Error('Yönetim oturumu doğrulanamadı. Masaüstü kısayolundan veya "cli-agent-pool open" komutuyla yeniden açın.');
    }
    if (!response.ok) throw new Error(value.error?.message || 'İşlem tamamlanamadı. Yeniden deneyin.');
    sessionExpired = false;
    if (document.title !== 'CLI Agent Pool') document.title = 'CLI Agent Pool';
    if (operation === 'save') {
      poolDirty = false;
      updateSave();
      baseConfig = structuredClone(value.config);
    }
    if (operation === 'settings' && !poolDirty) baseConfig = structuredClone(value.config);
    return value;
  } catch (error) {
    if (error instanceof TypeError || error.name === 'AbortError') {
      throw new Error('Havuza ulaşılamıyor. Servisi kontrol edip yeniden deneyin; görev tanımınız korunuyor.');
    }
    throw error;
  }
}

let lastActionTrigger = null;

async function action(operation) {
  if (busy) return;
  busy = true;
  lastActionTrigger = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  document.querySelectorAll('input,select,textarea,button').forEach(node => {
    if (!node.closest('#confirm-dialog')) node.disabled = true;
  });
  try { await operation(); }
  catch (error) { notice(error.message, true); }
  finally {
    busy = false;
    document.querySelectorAll('input,select,textarea,button').forEach(node => { node.disabled = node.dataset.locked === 'true'; });
    updateSave();
  }
}

let detailOpener = null;
let detailOpenerId = '';
let switchingPage = false;
function showDetail(value, opener = null) {
  if (!$('detail').open) {
    const trigger = opener || lastActionTrigger || (document.activeElement !== document.body ? document.activeElement : null);
    detailOpener = trigger;
    detailOpenerId = trigger?.id || '';
  }
  $('detail-heading').textContent = value.windows ? 'Kota bilgisi' : 'Çağrı bilgisi';
  $('detail-content').replaceChildren(...(value.windows ? [quotaBody(value)] : taskDetails(value)));
  $('detail').hidden = false;
  if (!$('detail').open) $('detail').showModal();
  $('detail-heading').tabIndex = -1;
  $('detail-heading').focus();
}

function button(text, operation) {
  const node = element('button', text);
  node.type = 'button';
  node.disabled = busy;
  node.addEventListener('click', () => void action(operation));
  return node;
}

function plainButton(text, onClick, className = '') {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', event => {
    if (busy) return;
    void Promise.resolve(onClick(event)).catch(error => notice(error.message, true));
  });
  return node;
}

function confirmedButton(text, getConfirmOptions, operation) {
  return plainButton(text, async () => {
    const opts = typeof getConfirmOptions === 'function' ? getConfirmOptions() : getConfirmOptions;
    if (!opts) return;
    const confirmed = await askConfirm(opts);
    if (!confirmed) return;
    await action(() => operation(opts));
  });
}

function formatQuotaSummary(conn, q) {
  const text = formatQuotaText(conn, q);
  return q?.note && !text.includes(q.note) ? `${text} · ${q.note}` : text;
}

function formatQuotaText(conn, q) {
  if (!q) return conn.protocol ? `${conn.protocol.toUpperCase()} API · ${conn.baseUrl}` : `Giriş komutu: ${conn.loginCommand || conn.adapter}`;
  if (q.status === 'unknown' && !q.windows?.length) return 'Kota bilgisi bu bağlantıda bilinmiyor';
  if (q.status === 'auth_required') return `Giriş gerekli: terminalde "${q.loginCommand || conn.loginCommand}" çalıştırın`;
  if (q.windows?.length) {
    return q.windows.map(w => `${w.bucketId ? `${w.bucketId} / ` : ''}${w.name}: ${Number.isFinite(w.remainingPercent) ? `%${w.remainingPercent} kalan` : 'kalan bilinmiyor'}${w.resetsAt ? ` · Yenilenme: ${new Date(typeof w.resetsAt === 'number' && w.resetsAt < 1e12 ? w.resetsAt * 1000 : w.resetsAt).toLocaleString('tr-TR')}` : ''}`).join(' · ');
  }
  if (q.subscription === 'active') return 'Etkin token planı doğrulandı';
  if (q.subscription === 'none' && conn.billing === 'free_credits') return 'Token planı yok · Günlük / ücretsiz kredi modu etkin';
  if (q.subscription === 'none') return 'Etkin token planı yok (günlük kredi için free_credits seçin)';
  if (q.endpoint) return `Uç nokta: ${q.endpoint}`;
  if (q.status === 'available' && q.note) return q.note;
  return `Durum: ${q.status}${q.auth ? ` (${q.auth})` : ''}`;
}

async function autoSyncCatalogs({ showErrors = false, refreshAfter = true, ignoreBusy = false } = {}) {
  if (catalogSyncing || serviceStopped || (!ignoreBusy && busy)) return null;
  if (!ignoreBusy && poolDirty) return null;
  catalogSyncing = true;
  try {
    const before = structuredClone(baseConfig || settings?.config || {});
    const res = await call('scan_import', {});
    const draft = poolDirty && settings?.config ? structuredClone(settings.config) : null;
    settings = { ...res, config: draft ? mergeScanDraft(res.config, before, draft) : res.config };
    baseConfig = structuredClone(res.config);
    poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(res.config));
    updateSave();
    renderPool();
    if (!$('settings').hidden) renderSettings();
    if (res.addedModels > 0 || res.addedRoutes > 0 || res.refreshedModels > 0) {
      const parts = [];
      if (res.addedRoutes > 0) parts.push(`${res.addedRoutes} yeni bağlantı`);
      if (res.addedModels > 0) parts.push(`${res.addedModels} yeni model`);
      if (res.refreshedModels > 0) parts.push(`${res.refreshedModels} model güncellendi`);
      notice(`${parts.join(' · ')} otomatik çekildi.${showErrors && res.catalogErrors?.length ? ` (${res.catalogErrors.length} bağlantı hata verdi)` : ''}`);
      if (refreshAfter) {
        await refresh();
        void refreshQuotas();
      }
    } else {
      if (showErrors && res.catalogErrors?.length) notice(`${res.catalogErrors.length} bağlantının kataloğu yenilenemedi.`, true);
      if (refreshAfter) await refresh();
    }
    return res;
  } catch (error) {
    if (showErrors) throw error;
    return null;
  } finally {
    catalogSyncing = false;
  }
}

async function runScanImport(routeId) {
  const draft = poolDirty ? structuredClone(settings.config) : null;
  const before = baseConfig || settings?.config;
  const res = await call('scan_import', typeof routeId === 'string' ? { routeId } : {});
  settings = { ...res, config: draft ? mergeScanDraft(res.config, before, draft) : res.config };
  poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(res.config));
  baseConfig = structuredClone(res.config);
  updateSave();
  renderPool();
  if (!$('settings').hidden) renderSettings();
  await refresh();
  notice(`Tarama: ${res.discoveredCount} araç, ${res.addedModels} yeni model${res.refreshedModels ? `, ${res.refreshedModels} model güncellendi` : ''}. ${draft ? 'Kaydetmediğiniz seçimler korundu.' : 'Katalog güncellendi.'}${res.catalogErrors?.length ? ` ${res.catalogErrors.map(error => `${error.routeId}: ${error.message}`).join(' ')}` : ''}`, Boolean(res.catalogErrors?.length));
  void refreshQuotas();
}

async function addAccount(routeId) {
  const started = await call('add_account', { routeId });
  notice(`${started.message} Diğer hesabınızla giriş yapın; giriş algılanınca ${started.pending} otomatik eklenecek (10 dakika beklenir).`);
  if (accountWaits.has(routeId)) return;
  accountWaits.add(routeId);
  void (async () => {
    try {
      for (let attempt = 0; attempt < 150; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 4000));
        const res = await call('finish_account', { routeId });
        if (res.pending) continue;
        const draft = poolDirty ? structuredClone(settings.config) : null;
        const before = baseConfig || settings?.config;
        settings = { ...res, config: draft ? mergeScanDraft(res.config, before, draft) : res.config };
        poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(res.config));
        baseConfig = structuredClone(res.config);
        updateSave();
        renderPool();
        if (!$('settings').hidden) renderSettings();
        await refresh();
        notice(`Giriş başarılı: ${res.addedRoute} havuza eklendi.`);
        void refreshQuotas();
        return;
      }
      notice('Giriş 10 dakika içinde algılanmadı; hesap eklenmedi. Yeniden deneyebilirsiniz.', true);
    } catch (error) { notice(error.message, true); }
    finally { accountWaits.delete(routeId); }
  })();
}

async function switchAccount(routeId) {
  const started = await call('login', { routeId, isolated: true });
  notice(`${started.message} Giriş tamamlanınca bu bağlantı otomatik olarak kendi izole profiline geçecek (10 dakika beklenir).`);
  if (switchWaits.has(routeId)) return;
  switchWaits.add(routeId);
  void (async () => {
    try {
      for (let attempt = 0; attempt < 150; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 4000));
        const res = await call('finish_switch', { routeId });
        if (res.pending) continue;
        const draft = poolDirty ? structuredClone(settings.config) : null;
        const before = baseConfig || settings?.config;
        settings = { ...res, config: draft ? mergeScanDraft(res.config, before, draft) : res.config };
        poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(res.config));
        baseConfig = structuredClone(res.config);
        updateSave();
        renderPool();
        if (!$('settings').hidden) renderSettings(true);
        await refresh();
        notice(`${res.switchedRoute}: izole hesap girişi tamamlandı${res.email ? ` (${res.email})` : ''}. Masaüstü uygulamasındaki hesap değişimleri artık bu bağlantıyı etkilemez.`);
        void refreshQuotas(routeId);
        return;
      }
      notice('İzole giriş 10 dakika içinde algılanmadı; mevcut ayar korundu.', true);
    } catch (error) { notice(error.message, true); }
    finally { switchWaits.delete(routeId); }
  })();
}

let latestUpdateStatus = null;
let updateInProgress = false;

async function waitForServiceVersion(target, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 700));
    try {
      const healthRes = await fetch('/api/health', { cache: 'no-store' });
      if (healthRes.ok) {
        const health = await healthRes.json();
        if (health?.version && (!target || health.version === target)) {
          try { await call('snapshot'); } catch { /* reload re-establishes session */ }
          return true;
        }
      }
    } catch { /* Servis yeniden başlıyor; tekrar dene. */ }
  }
  return false;
}

async function triggerUpdate() {
  if (updateInProgress) return;
  updateInProgress = true;
  const btn = $('update-app');
  const prevText = btn?.textContent || 'Güncelle';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Güncelleniyor…';
  }
  try {
    notice('Güncelleme kontrol ediliyor ve uygulanıyor…');
    let res = await call('update_service', { force: false });
    if (res?.confirmRequired) {
      const confirmed = await askConfirm({
        title: 'Güncelleme ve yeniden başlatma',
        message: res.message || `Şu anda ${res.activeCount} çalışan görev var. Yine de güncelleyip servisi yeniden başlatmak istiyor musunuz?`,
        confirmLabel: 'Yine de güncelle',
        danger: true,
      });
      if (!confirmed) {
        notice('Güncelleme iptal edildi.');
        return;
      }
      notice('Güncelleme indiriliyor ve kuruluyor…');
      res = await call('update_service', { force: true });
    }
    const details = [];
    if (res.downloadedTag) details.push(`${res.downloadedTag} indirildi`);
    if (res.installedVersion) details.push(`v${res.installedVersion}`);
    if (res.desktopShortcut) details.push('kısayollar güncellendi');
    if (res.skillsManager?.deployed) details.push('skill dağıtıldı');
    notice(`Güncelleme tamamlandı${details.length ? ` (${details.join(' · ')})` : ''}.`);
    if (res.restartScheduled) {
      notice(`Yeni sürüm (v${res.installedVersion}) kuruldu; servis otomatik yeniden başlatılıyor…`);
      const ready = await waitForServiceVersion(res.installedVersion, 60000);
      if (ready) {
        location.reload();
        return;
      }
      notice('Servis yeniden başlatılırken zaman aşımı oldu. "Bağlı" göstergesini tıklayarak yeniden bağlanın.', true);
      return;
    }
    await checkForUpdates(true);
    await refresh();
  } finally {
    updateInProgress = false;
    if (btn) {
      btn.disabled = false;
      if (latestUpdateStatus) applyUpdateStatus(latestUpdateStatus);
      else btn.textContent = prevText;
    }
  }
}

let notifiedUpdateVersion = '';
let updateIntervalId = null;

function applyUpdateStatus(status) {
  if (!status) return;
  latestUpdateStatus = status;
  const btn = $('update-app');
  const available = Boolean(status.updateAvailable);
  const autoOn = Boolean(status.autoUpdate ?? settings?.config?.autoUpdate);
  const target = status.targetVersion || status.latestVersion || status.installedVersion || '';
  if (btn && !updateInProgress) {
    btn.classList.toggle('has-update', available);
    btn.textContent = available && target ? `Güncelle (v${target})` : 'Güncelle';
    btn.title = available
      ? (status.restartRequired
        ? `Yeni sürüm kurulu (v${status.installedVersion}); çalışan servis v${status.runningVersion}. Yeniden başlatıp uygulamak için tıklayın.`
        : autoOn
          ? `Yeni sürüm etiketi mevcut (v${target}). Otomatik güncelleme açık; uygun olduğunda güncellenip yeniden başlatılacak veya şimdi başlatmak için tıklayın.`
          : `Yeni sürüm etiketi mevcut (v${target}). İndirip kurmak ve servisi otomatik yeniden başlatmak için tıklayın.`)
      : status.remoteChecked === false ? 'Güncelleme denetlenemedi.' : `Güncel (v${status.runningVersion || ''}) · Kurulumu, kısayolları ve skill dağıtımını yenile`;
  }
  if (available && target && notifiedUpdateVersion !== target) {
    notifiedUpdateVersion = target;
    notice(
      status.restartRequired
        ? `Yeni sürüm kurulu (v${status.installedVersion}). Üst çubuktaki "Güncelle" düğmesiyle servisi yeniden başlatın.`
        : autoOn
          ? `Yeni sürüm etiketi algılandı (v${target}). Otomatik güncelleme açık; aktif görevler bittiğinde güncellenip yeniden başlatılacak.`
          : `Yeni sürüm etiketi yayınlandı (v${target}). İndirip kurmak ve servisi yeniden başlatmak için üst çubuktaki "Güncelle (v${target})" düğmesine tıklayın.`,
    );
  }
  if (!$('settings').hidden) renderSettingsUpdates();
}

let settingsUpdatesSignature = '';
function renderSettingsUpdates() {
  const box = $('settings-updates');
  if (!box || !settings || !snapshot) return;
  const status = latestUpdateStatus || snapshot.updateStatus || {};
  const running = status.runningVersion || snapshot.version || '';
  const latest = status.latestVersion;
  const installed = status.installedVersion || running;
  const autoOn = Boolean(settings.config.autoUpdate);
  const available = Boolean(status.updateAvailable);
  const signature = JSON.stringify([status, running, autoOn, updateInProgress]);
  if (signature === settingsUpdatesSignature) return;
  settingsUpdatesSignature = signature;

  const statusBadge = available
    ? element('span', status.restartRequired ? `Yeniden başlatma bekliyor (v${installed})` : `Yeni etiket: v${status.targetVersion || latest}`, 'badge warning')
    : status.checkFailed || status.remoteChecked === false || !latest
      ? element('span', status.checkFailed ? 'Güncelleme denetlenemedi.' : 'Denetlenmedi', 'badge warning')
      : element('span', 'Güncel', 'badge ok');
  const versionEls = [element('strong', `v${running}`), statusBadge];
  if (installed !== running) versionEls.push(element('span', `Yüklenen v${installed}`, 'badge subtle'));
  if (latest && latest !== running) versionEls.push(element('span', `Son GitHub etiketi: v${latest}`, 'badge subtle'));
  $('settings-version').replaceChildren(...versionEls);

  const autoWrap = element('div', null, 'updates-compact-auto');
  autoWrap.title = 'Açıkken yeni sürüm çıktığında aktif görev yoksa otomatik güncellenir; iş varsa güncelleme ertelenir.';
  const autoSwitch = makeSwitch({
    checked: autoOn,
    onLabel: 'Açık',
    offLabel: 'Kapalı',
    onChange: value => void action(async () => {
      const prev = Boolean(settings.config.autoUpdate);
      const before = structuredClone(baseConfig || settings.config);
      const draft = structuredClone(settings.config);
      const isolated = structuredClone(baseConfig || settings.config);
      isolated.autoUpdate = value;
      settings.config.autoUpdate = value;
      try {
        const saved = await call('save', { ...settings, config: isolated });
        settings = { ...saved, config: mergeScanDraft(saved.config, before, draft) };
        settings.config.autoUpdate = Boolean(saved.config.autoUpdate);
        baseConfig = structuredClone(saved.config);
        poolDirty = JSON.stringify(settings.config) !== JSON.stringify(saved.config);
        updateSave();
        if (latestUpdateStatus) latestUpdateStatus = { ...latestUpdateStatus, autoUpdate: Boolean(saved.config.autoUpdate) };
        renderSettings(true);
        await refresh();
        notice(`Otomatik güncelleme ${value ? 'açıldı' : 'kapatıldı'}.`);
      } catch (err) {
        settings.config.autoUpdate = prev;
        autoSwitch.input.checked = prev;
        autoSwitch.input.setAttribute('aria-checked', String(prev));
        const st = autoSwitch.wrap.querySelector('.switch-state');
        if (st) st.textContent = prev ? 'Açık' : 'Kapalı';
        throw err;
      }
    }),
  });
  autoSwitch.input.id = 'auto-update-toggle';
  autoSwitch.input.setAttribute('aria-label', 'Otomatik güncelleme');
  autoWrap.append(element('span', 'Oto-güncelle'), autoSwitch.wrap);

  const checkBtn = element('button', 'Denetle');
  checkBtn.id = 'settings-check-update';
  checkBtn.type = 'button';
  checkBtn.title = 'GitHub sürüm etiketlerini denetle';
  checkBtn.addEventListener('click', () => void action(async () => {
    const fresh = await checkForUpdates(true);
    if (!fresh || fresh.checkFailed) { notice('Güncelleme denetlenemedi.', true); return; }
    if (fresh.updateAvailable) {
      notice(`Yeni sürüm etiketi bulundu: v${fresh.targetVersion || fresh.latestVersion}.`);
    } else {
      notice(`Güncelsiniz (v${fresh.runningVersion}).`);
    }
  }));
  const nowBtn = element('button', available ? `Güncelle (v${status.targetVersion || latest})` : 'Güncelle', available ? 'primary' : '');
  nowBtn.id = 'settings-run-update';
  nowBtn.type = 'button';
  nowBtn.disabled = updateInProgress;
  nowBtn.addEventListener('click', () => void action(triggerUpdate));

  withStableView(() => box.replaceChildren(autoWrap, checkBtn, nowBtn));
}

async function checkForUpdates(force = false) {
  if (serviceStopped || sessionExpired) return null;
  try {
    const status = await call('check_update', { force });
    applyUpdateStatus(status);
    return status;
  } catch {
    return null;
  }
}

function stopPolling() {
  clearTimeout(refreshTimerId);
  refreshTimerId = null;
  clearInterval(updateIntervalId);
  updateIntervalId = null;
}

function scheduleNextRefresh() {
  clearTimeout(refreshTimerId);
  if (serviceStopped || sessionExpired) return;
  const hasActiveTasks = Boolean(snapshot?.tasks?.some(t => activeStates.has(t.state)));
  const intervalMs = hasActiveTasks ? 2000 : 5000;
  refreshTimerId = setTimeout(() => {
    if (!document.hidden && !busy && !serviceStopped && !sessionExpired) void refresh().finally(scheduleNextRefresh);
    else scheduleNextRefresh();
  }, intervalMs);
}

function startPolling() {
  scheduleNextRefresh();
  // Quota and catalog schedules belong to the service, shared by all tabs.
  if (!updateIntervalId) {
    updateIntervalId = setInterval(() => {
      if (!document.hidden && snapshot && !serviceStopped && !sessionExpired) void checkForUpdates(false);
    }, 600_000);
  }
}

async function triggerSafeExit() {
  let res = await call('shutdown', { force: false });
  if (res.confirmRequired) {
    const confirmed = await askConfirm({
      title: 'Güvenli çıkış',
      message: `Şu anda ${res.activeCount} çalışan görev var. Yine de servisi kapatıp güvenli çıkış yapmak istiyor musunuz?`,
      confirmLabel: 'Yine de kapat',
      danger: true,
    });
    if (!confirmed) {
      notice('Güvenli çıkış iptal edildi.');
      return;
    }
    res = await call('shutdown', { force: true });
  }
  if (res.stopping) {
    serviceStopped = true;
    stopPolling();
    $('connection-state').textContent = 'Güvenli kapatıldı';
    $('connection-state').dataset.connected = 'false';
    $('connection-state').title = 'Servis güvenli şekilde kapatıldı · Yeniden bağlanmak için tıklayın';
    notice(res.message || 'CLI Agent Pool servisi güvenli şekilde kapatıldı.');
  }
}

$('open-remote')?.addEventListener('click', () => void action(async () => {
  const res = await call('open_remote');
  notice(res?.port ? `CLI Agent Remote penceresi açıldı (http://127.0.0.1:${res.port}).` : 'CLI Agent Remote penceresi açıldı.');
}));
$('apply-console-fix')?.addEventListener('click', () => void action(async () => {
  await call('fix_console');
  const banner = $('console-fix-banner');
  if (banner) banner.hidden = true;
  notice('Windows Konsol Ana Bilgisayarı ayarı uygulandı. Arka plan konsol hata pencereleri artık açılmayacak.');
}));
$('dismiss-console-fix')?.addEventListener('click', () => {
  const banner = $('console-fix-banner');
  if (banner) banner.hidden = true;
});
void (async () => {
  try {
    const status = await call('console_status');
    const banner = $('console-fix-banner');
    if (banner && status?.needsFix) banner.hidden = false;
  } catch { /* ignore */ }
})();

$('update-app')?.addEventListener('click', () => void action(triggerUpdate));
$('safe-exit')?.addEventListener('click', () => void action(triggerSafeExit));

async function reconnectPool() {
  serviceStopped = false;
  sessionExpired = false;
  $('connection-state').textContent = 'Bağlanıyor…';
  $('connection-state').dataset.connected = 'false';
  $('connection-state').title = 'Bağlantı yenileniyor…';
  await refresh();
  if (snapshot && !sessionExpired && $('connection-state').dataset.connected === 'true') {
    startPolling();
    notice('Bağlantı yenilendi.');
    void refreshQuotas();
  }
}

$('connection-state')?.addEventListener('click', () => void reconnectPool());

let loadedAppVersion = '';

async function refresh() {
  if (refreshing || serviceStopped) return;
  refreshing = true;
  try {
    const wasOffline = $('connection-state').dataset.connected === 'false';
    snapshot = await call('snapshot');
    if (snapshot.version) {
      if (!loadedAppVersion) loadedAppVersion = snapshot.version;
      else if (snapshot.version !== loadedAppVersion) {
        if (!poolDirty) { location.reload(); return; }
        loadedAppVersion = snapshot.version;
        notice(`Servis v${snapshot.version} sürümüne güncellendi; taslağınızı kaydettikten sonra sayfayı yenileyin.`);
      }
    }
    $('app-version').textContent = `v${snapshot.version || 'bilinmiyor'}`;
    if (snapshot.updateStatus) applyUpdateStatus(snapshot.updateStatus);
    if (!settings || (!poolDirty && settings.revision !== snapshot.revision)) {
      const firstLoad = !settings;
      settings = await call('settings');
      if (firstLoad) {
        try {
          const draft = JSON.parse(localStorage.getItem('pool-draft') || 'null');
          if (draft?.base?.routes && draft?.config?.routes) {
            const merged = mergeScanDraft(settings.config, draft.base, draft.config);
            if (JSON.stringify(merged) !== JSON.stringify(baseConfig)) {
              settings.config = merged;
              dirty();
              notice('Kaydedilmemiş değişiklikler geri yüklendi. Kaydedebilir veya vazgeçebilirsiniz.');
            } else {
              try { localStorage.removeItem('pool-draft'); } catch { /* ignore */ }
            }
          }
        } catch { /* Invalid or unavailable browser drafts do not block the saved configuration. */ }
      }
      lastRenderedQuotasSig = quotasSignature(snapshot.quotas || {}, quotaErrors || {});
      renderPool();
      if (!$('settings').hidden) renderSettings();
    } else {
      syncQuotaViews();
    }
    $('connection-state').textContent = 'Bağlı';
    $('connection-state').dataset.connected = 'true';
    $('connection-state').title = 'Bağlı · Yenilemek için tıklayın';

    renderCalls();
    updateCardActivity();
    if (selectedTask && $('detail').open) {
      try {
        await openTask(selectedTask, false);
      } catch (taskErr) {
        if (/NOT_FOUND|bulunamadı/i.test(taskErr?.message || '')) {
          $('detail').close();
          $('detail').hidden = true;
          selectedTask = null;
          selectedTaskStamp = '';
        }
      }
    }
    if (wasOffline) notice('Bağlantı yeniden kuruldu.');
  } catch (error) {
    if (!serviceStopped) {
      $('connection-state').textContent = sessionExpired ? 'Oturum doldu' : 'Bağlantı yok';
      $('connection-state').dataset.connected = 'false';
      $('connection-state').title = sessionExpired
        ? 'Oturum süresi doldu · Masaüstü kısayolundan yeniden açın veya tıklayarak tekrar deneyin'
        : 'Bağlantı yok · Yeniden bağlanmak için tıklayın';
      notice(error.message, true);
    }
  } finally { refreshing = false; }
}

function settingField(label, value, update, choices, markDirty = true) {
  const wrapper = element('label', null, 'setting-field');
  wrapper.append(element('span', label));
  const input = choices ? document.createElement('select') : document.createElement('input');
  if (choices) {
    input.replaceChildren(...choices.map(choice => new Option(Array.isArray(choice) ? choice[1] : effortLabel(choice), Array.isArray(choice) ? choice[0] : choice)));
  } else input.maxLength = 100;
  input.value = value;
  input.addEventListener('change', () => {
    update(input.value);
    if (markDirty) dirty();
  });
  wrapper.append(input);
  return wrapper;
}

// Status text of an account card: the specific problem, never a generic "Sorunlu".
function accountStatus(iss) {
  if (iss.isDisabled) return ['Kapalı', 'subtle'];
  if (iss.state === 'verification_required') return ['Google hesap doğrulaması gerekli', 'error'];
  if (iss.state === 'auth_error') return ['Giriş gerekli', 'error'];
  if (iss.isError) return [iss.badge || 'Sorunlu', 'error'];
  if (iss.isUnknown) return ['Kota bilinmiyor', 'warn'];
  if (iss.state === 'quota_partial') return ['Kısmi', 'warn'];
  return ['Etkin', 'ok'];
}

function normalizeResetTime(value) {
  return typeof value === 'number' && value < 1e12 ? value * 1000 : value;
}

// One or two lines: identity · tool · status · observation time, then one mini bar per window
// ("5 sa: %96 · Yenilenme 08:47"). Wraps cleanly at the 390 px Remote width.
function compactAccountCard(sub, iss, subQuota, showTool) {
  const [statusText, statusTone] = accountStatus(iss);
  const head = element('span', null, 'settings-sub-top');
  const label = element('span', sub.subscriptionLabel, 'settings-sub-label');
  label.title = sub.subscriptionLabel;
  head.append(label);
  if (showTool) head.append(element('span', adapterDisplayName(sub.route.adapter), 'badge subtle settings-sub-tool'));
  head.append(element('span', statusText, `badge ${statusTone}`));
  const ago = formatObservedAgo(subQuota?.observedAt);
  if (ago) {
    const agoEl = element('span', ago, 'settings-sub-ago');
    agoEl.title = `Son gözlem: ${new Date(subQuota.observedAt).toLocaleString('tr-TR')}`;
    head.append(agoEl);
  }
  const rows = element('span', null, 'settings-sub-quota-rows');
  const bars = iss.state === 'verification_required' || iss.state === 'auth_error' ? [] : formatAccountCompactBars(subQuota);
  for (const bar of bars) {
    const line = element('span', null, `settings-sub-quota-line${bar.thirdParty ? ' is-cooldown' : ''}`);
    const track = element('span', null, 'settings-q-bar');
    const fill = element('span', null, `settings-q-fill level-${bar.level}`);
    fill.style.width = `${Math.max(0, Math.min(100, bar.remaining))}%`;
    track.append(fill);
    line.append(track, element('span', bar.text, 'settings-q-text'));
    line.title = bar.resetsAt ? `${bar.text} (${new Date(normalizeResetTime(bar.resetsAt)).toLocaleString('tr-TR')})` : bar.text;
    rows.append(line);
  }
  if (!bars.length) {
    const info = subQuota?.informational
      ? (subQuota.balanceUsd != null ? `Bakiye: $${subQuota.balanceUsd.toFixed(2)}` : sub.route.billing === 'free' ? 'Ücretsiz' : 'Hazır')
      : iss.isDisabled ? 'Devre dışı'
        : iss.state === 'verification_required' ? 'Ayrıntıda Doğrula düğmesiyle tamamlayın'
          : iss.isError ? (iss.detail || subQuota?.note || iss.badge) : 'Kota yüzdesi bildirilmiyor';
    rows.append(element('span', info, 'settings-sub-quota-empty'));
  }
  return [head, rows];
}

function renderSettingsSubscriptionPane(route, sub, email, issue) {
  const pane = element('div', null, 'settings-sub-pane');

  // Single compact header bar for the selected account (no duplicate tool name, login bar, or quota block)
  const sessionBar = element('div', null, 'subscription-session-bar');
  const sessionInfo = element('div', null, 'subscription-session-info');
  sessionInfo.append(
    element('strong', sub.subscriptionLabel, 'subscription-account-title'),
    element('span', billingLabels[route.billing] || route.billing, 'badge subtle'),
  );
  if (!route.api && route.runtime !== 'wsl' && accountAdapters.has(route.adapter)) {
    sessionInfo.append(element(
      'span',
      route.profile ? 'İzole profil' : 'Masaüstüyle paylaşımlı',
      `badge ${route.profile ? 'subtle' : 'warn'}`,
    ));
  }
  if (!issue.isDisabled && issue.state !== 'healthy') {
    sessionInfo.append(element(
      'span',
      issue.badge,
      `badge ${issue.isError ? 'error' : 'warn'}`,
    ));
  }

  const sessionActions = element('div', null, 'actions subscription-session-actions');
  const locked = !activeBillings.has(route.billing);
  const enabledToggle = makeSwitch({
    checked: route.enabled,
    disabled: locked,
    onChange: value => void action(async () => {
      const prevEnabled = route.enabled;
      const before = structuredClone(baseConfig);
      const draft = structuredClone(settings.config);
      const targetDraft = draft.routes.find(item => item.id === route.id);
      if (targetDraft) targetDraft.enabled = value;
      const isolated = structuredClone(before);
      const targetBase = isolated.routes.find(item => item.id === route.id);
      if (!targetBase) throw new Error('Bağlantı bulunamadı.');
      targetBase.enabled = value;
      try {
        // Anahtar anında kaydedilir: yalnız bu bağlantının etkin durumu kaydedilir, diğer taslaklar korunur.
        const saved = await call('save', { ...settings, config: isolated });
        settings = { ...saved, config: mergeScanDraft(saved.config, before, draft) };
        baseConfig = structuredClone(saved.config);
        poolDirty = JSON.stringify(settings.config) !== JSON.stringify(saved.config);
        pruneInactiveRouteSelections();
        rememberView();
        updateSave();
        renderSettings(true);
        renderPool();
        await refresh();
        notice(`${adapterLabels[route.adapter] || route.adapter} bağlantısı ${value ? 'etkinleştirildi' : 'kapatıldı'}.`);
      } catch (err) {
        route.enabled = prevEnabled;
        enabledToggle.input.checked = prevEnabled;
        enabledToggle.input.setAttribute('aria-checked', String(prevEnabled));
        const st = enabledToggle.wrap.querySelector('.switch-state');
        if (st) st.textContent = prevEnabled ? 'Etkin' : 'Kapalı';
        throw err;
      }
    }),
  });
  enabledToggle.input.dataset.locked = String(locked);
  enabledToggle.wrap.title = locked
    ? 'Ödeme / plan türü doğrulanmadan bağlantı etkinleştirilemez.'
    : 'Bağlantıyı etkinleştirir veya kapatır; değişiklik anında kaydedilir.';
  sessionActions.append(enabledToggle.wrap);

  if (issue.state === 'verification_required') {
    // Opens only a validated https://accounts.google.com link; without one, the official CLI
    // login window shows Google's verification prompt.
    const verifyUrl = validateGoogleVerificationUrl(snapshot?.quotas?.[route.id]?.verificationUrl || '');
    const verifyBtn = button('Doğrula', async () => {
      if (verifyUrl) {
        await call('open_verification', { routeId: route.id, url: verifyUrl });
        notice(`${sub.subscriptionLabel}: Google doğrulama sayfası varsayılan tarayıcınızda açıldı. Tamamladıktan sonra Kotayı yenile düğmesine basın.`);
      } else {
        const result = await call('login', { routeId: route.id });
        notice(result.message || 'Resmî CLI penceresi açıldı; Google doğrulamasını orada tamamlayın.');
      }
    });
    verifyBtn.classList.add('primary');
    verifyBtn.title = verifyUrl ? 'Google hesap doğrulamasını tarayıcıda açar (accounts.google.com).' : 'Doğrulama bağlantısı yakalanamadı; resmî CLI penceresini açar.';
    sessionActions.append(verifyBtn);
  }

  if (!route.api && !['custom', 'lmstudio', 'ollama'].includes(route.adapter)) {
    const q = snapshot?.quotas?.[route.id];
    const hasSession = Boolean(q && (q.status === 'available' || q.status === 'rate_limited' || q.windows?.length > 0)) || Boolean(email && q?.status !== 'auth_required');
    if (route.runtime !== 'wsl' && accountAdapters.has(route.adapter)) {
      const loginLabel = !route.profile
        ? 'İzole oturuma geç'
        : hasSession ? 'Hesabı değiştir' : 'Giriş yap';
      sessionActions.append(button(loginLabel, () => switchAccount(route.id)));
      if (route.profile && hasSession) {
        sessionActions.append(button('Oturumu kapat', async () => {
          const draft = poolDirty ? structuredClone(settings.config) : null;
          const before = baseConfig || settings?.config;
          const res = await call('logout_route', { routeId: route.id });
          settings = { ...res, config: draft ? mergeScanDraft(res.config, before, draft) : res.config };
          baseConfig = structuredClone(res.config);
          poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(res.config));
          updateSave();
          if (snapshot?.quotas) delete snapshot.quotas[route.id];
          renderSettings(true);
          renderPool();
          await refresh();
          notice(`${sub.subscriptionLabel} oturumu kapatıldı. İstediğiniz hesapla yeniden giriş yapabilirsiniz.`);
        }));
      }
    } else {
      sessionActions.append(button(hasSession ? 'Yeniden giriş' : 'Giriş yap', async () => {
        const result = await call('login', { routeId: route.id });
        notice(result.message);
      }));
    }
  }

  sessionActions.append(button('Kotayı yenile', async () => {
    const q = await call('quota', { routeId: route.id, force: true });
    applyQuotaSnapshot({ [route.id]: q }, { [route.id]: '' });
    notice(`${sub.subscriptionLabel} kotası güncellendi.`);
    void refresh();
  }));

  if (route.runtime === 'wsl' || (route.adapter === 'agy' && route.profile)) {
    sessionActions.append(button('İzinleri eşitle', async () => {
      const result = await call('sync_permissions', { routeId: route.id });
      const synced = result.synced[route.id] || { projects: 0, grants: 0, trusted: 0 };
      notice(`${sub.subscriptionLabel}: ${synced.projects} proje, ${synced.grants} izin ve ${synced.trusted} güvenilir klasör profil ile eşitlendi.`);
    }));
  }

  const removeRouteBtn = button('Kaldır', async () => {
    const draft = poolDirty ? structuredClone(settings.config) : null;
    const before = baseConfig || settings?.config;
    const res = await call('delete_route', { routeId: route.id });
    if (draft) draft.routes = draft.routes.filter(r => r.id !== route.id);
    if (before) before.routes = before.routes.filter(r => r.id !== route.id);
    selectedSettingsRoute.delete(route.adapter);
    if (selectedSettingsAllRoute === route.id) selectedSettingsAllRoute = '';
    settings = { ...res, config: draft ? mergeScanDraft(res.config, before, draft) : res.config };
    baseConfig = structuredClone(res.config);
    poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(res.config));
    updateSave();
    renderSettings();
    renderPool();
    await refresh();
    notice(`${sub.subscriptionLabel} (${adapterLabels[route.adapter] || route.adapter}) kaldırıldı.`);
  });
  removeRouteBtn.className = 'danger';
  sessionActions.append(removeRouteBtn);

  sessionBar.append(sessionInfo, sessionActions);
  pane.append(sessionBar);

  const accountQuota = snapshot?.quotas?.[route.id];
  const accountQuotaErr = quotaErrors[route.id] || '';
  const duplicateOf = accountQuota?.duplicateOf || '';
  const hasSiblingIsolated = !route.profile && !route.api && route.runtime !== 'wsl' && accountAdapters.has(route.adapter) &&
    (settings?.config?.routes || []).some(other => other.id !== route.id && other.adapter === route.adapter && Boolean(other.profile));
  if (duplicateOf) {
    pane.append(element(
      'div',
      `Kopya hesap çakışması: Bu paylaşımlı masaüstü bağlantısı şu anda ${duplicateOf} ile aynı hesaba bağlı. Kalıcı ayrı hesap için "İzole oturuma geç" kullanın.`,
      'settings-inline-alert error',
    ));
  } else if (hasSiblingIsolated) {
    pane.append(element(
      'div',
      'Not: Bu bağlantı masaüstü CLI oturumuyla paylaşımlıdır. Kalıcı izolasyon için "İzole oturuma geç" kullanabilirsiniz.',
      'settings-inline-alert warn',
    ));
  }
  if (issue.state === 'verification_required') {
    pane.append(element('div', 'Google hesap doğrulaması gerekli: Google bu Antigravity hesabının kullanılmasından önce tarayıcıda doğrulama istiyor. Doğrula düğmesiyle tamamlayın; bu sırada havuz bu hesabı seçmez.', 'settings-inline-alert error'));
  } else if (accountQuotaErr || (accountQuota?.note && (issue.isError || issue.isUnknown))) {
    pane.append(element('div', accountQuotaErr || accountQuota.note, `settings-inline-alert ${accountQuotaErr || issue.isError ? 'error' : 'warn'}`));
  }

  const grid = element('div', null, 'settings-grid');
  grid.append(
    settingField(route.api ? 'Görünen ad' : 'Görünen ad (boşsa e-posta)', route.label || '', value => {
      const clean = value.trim().slice(0, 80);
      if (clean) route.label = clean; else delete route.label;
    }),
    settingField('Ödeme / plan türü', route.billing, value => {
      route.billing = value;
      const nextLocked = !activeBillings.has(value);
      enabledToggle.input.disabled = nextLocked;
      enabledToggle.input.dataset.locked = String(nextLocked);
    }, Object.entries(billingLabels).map(([k, v]) => [k, v])),
    settingField('Dosya araçları', route.toolPolicy || 'native', value => { route.toolPolicy = value; }, [['native', 'Native CLI yetenekleri · istek text/read/write seçer'], ['configured', 'Yapılandırılmış model kapsamıyla sınırla']]),
    settingField('Öncelik (küçük değer önce)', route.priority, value => { route.priority = Number(value); }),
    settingField('Seçim için asgari kalan kota (%)', route.minRemainingPercent, value => { route.minRemainingPercent = Number(value); }),
  );
  pane.append(grid);

  if (route.api?.manualOnly) {
    pane.append(element('p', 'Bu bağlantı yalnızca açıkça seçildiğinde çalışır.', 'hint'));
  } else if (route.billing === 'paid_api') {
    const autoLabel = element('label', null, 'route-header');
    const autoCheck = document.createElement('input');
    autoCheck.type = 'checkbox';
    autoCheck.checked = route.autoSelect ?? route.billing !== 'paid_api';
    autoCheck.addEventListener('change', () => { route.autoSelect = autoCheck.checked; dirty(); });
    autoLabel.append(autoCheck, element('span', 'Bu ücretli API için kategori isteklerinde kullanıma izin ver'));
    pane.append(autoLabel);
  }

  if (route.api) {
    pane.append(settingField('API adresi', route.api.baseUrl, value => { route.api.baseUrl = value; }));
    const secretRef = route.api.secretRef || route.id;
    route.api.secretRef = secretRef;
    const hasKey = settings.secretStates?.[route.id];
    const keyRow = element('div', null, 'actions');
    const keyInput = document.createElement('input');
    keyInput.type = 'password';
    keyInput.setAttribute('aria-label', `${sub.subscriptionLabel} API anahtarı`);
    keyInput.placeholder = hasKey ? 'Kayıtlı anahtar var (değiştirmek için yeni anahtar yazın)' : 'API anahtarı girin';
    const keyBtn = button('Anahtarı kaydet', async () => {
      if (!keyInput.value.trim()) throw new Error('Kaydedilecek API anahtarını girin.');
      await call('secret', { secretRef, secret: keyInput.value });
      keyInput.value = '';
      settings.secretStates ||= {};
      settings.secretStates[route.id] = true;
      renderSettings(true);
      await refresh();
      notice(`${sub.subscriptionLabel} için API anahtarı yerel kasaya kaydedildi.`);
    });
    keyRow.append(keyInput, keyBtn);
    pane.append(keyRow);
  } else if (route.adapter !== 'codex') {
    const trustedLabel = element('label', null, 'route-header');
    const trusted = document.createElement('input');
    trusted.type = 'checkbox';
    trusted.checked = route.trustedSettings;
    trusted.addEventListener('change', () => { route.trustedSettings = trusted.checked; dirty(); });
    trustedLabel.append(trusted, element('span', `CLI yerel ayarlarını inceledim (Giriş komutu: ${loginCommandsLabel(route.adapter)})`));
    pane.append(trustedLabel);
  }

  // Hesaba bağlı modeller paneli + Aile & Arama filtreleri + Kalıcı settings dışlama onay kutusu
  const modelsPanel = element('div', null, 'route-models-panel');
  const filters = settings.config.modelFilters || [];
  const activeCount = route.models.filter(m => !modelFiltered(filters, route.id, m.id)).length;
  const filteredCount = route.models.length - activeCount;

  const panelHeader = element('div', null, 'route-models-header');
  panelHeader.append(element('strong', `Hesaba bağlı modeller (${route.models.length} model · ${activeCount} aktif${filteredCount ? ` · ${filteredCount} filtreli` : ''})`));

  const modelsToolbar = element('div', null, 'route-models-toolbar actions');
  if (!route.api && route.adapter !== 'custom') {
    modelsToolbar.append(button('Model sürümlerini yenile', async () => { await refreshCatalog(route.id); }));
  }
  if (filteredCount > 0) {
    modelsToolbar.append(button(`Tümünü sisteme dahil et (${filteredCount})`, async () => {
      settings.config.modelFilters = unhideModels(
        settings.config.modelFilters || [],
        settings.config.routes,
        route.models.map(m => ({ routeId: route.id, modelId: m.id })),
      );
      await savePreference('modelFilters');
      notice(`${sub.subscriptionLabel}: tüm modeller sisteme dahil edildi.`);
    }));
  }
  if (activeCount > 0) {
    modelsToolbar.append(button(`Tümünü filtrele (${activeCount})`, async () => {
      let next = settings.config.modelFilters || [];
      for (const m of route.models) {
        next = setRouteModelSettingsFilter(next, route.id, m.id, true, settings.config.routes);
      }
      settings.config.modelFilters = next;
      await savePreference('modelFilters');
      notice(`${sub.subscriptionLabel}: ${activeCount} model katalog ve havuzlardan gizlendi.`);
    }));
  }

  const familyBar = element('div', null, 'hierarchy-pills route-models-families');
  const modelsList = element('div', null, 'route-models-list');

  const renderRouteModelRows = () => {
    const q = (routeModelsSearch.get(route.id) || '').trim().toLocaleLowerCase('tr');
    const searchedModels = q
      ? route.models.filter(m => `${m.id} ${m.alias || ''} ${modelFamily(m.id)} ${familyLabel(modelFamily(m.id))}`.toLocaleLowerCase('tr').includes(q))
      : route.models;

    const byFam = new Map();
    for (const m of searchedModels) {
      const fam = modelFamily(m.id);
      byFam.set(fam, (byFam.get(fam) || 0) + 1);
    }
    const famList = [...byFam.entries()]
      .map(([id, count]) => ({ id, label: familyLabel(id), count }))
      .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
    let activeFamily = routeModelsFamily.get(route.id) || '__all__';
    if (activeFamily !== '__all__' && !famList.some(f => f.id === activeFamily)) {
      activeFamily = '__all__';
      routeModelsFamily.set(route.id, activeFamily);
    }

    if (famList.length > 1) {
      const famPills = [{ id: '__all__', label: 'Tüm aileler', count: searchedModels.length }, ...famList];
      familyBar.hidden = false;
      familyBar.replaceChildren(...famPills.map(f => {
        const btn = element('button', `${f.label} (${f.count})`);
        btn.type = 'button';
        const isSel = f.id === activeFamily;
        btn.classList.toggle('selected', isSel);
        btn.setAttribute('aria-pressed', String(isSel));
        btn.addEventListener('click', () => {
          routeModelsFamily.set(route.id, f.id);
          renderRouteModelRows();
        });
        return btn;
      }));
    } else {
      familyBar.hidden = true;
      familyBar.replaceChildren();
    }

    const familyFiltered = activeFamily === '__all__'
      ? searchedModels
      : searchedModels.filter(m => modelFamily(m.id) === activeFamily);
    const sortedModels = sortModels(familyFiltered.map(model => ({ route, model })), 'family', false, sortContext(''));

    if (!sortedModels.length) {
      modelsList.replaceChildren(element(
        'p',
        route.models.length ? 'Arama veya aile filtresine uyan model yok.' : 'Bu abonelikte henüz çekilmiş model yok. "Model sürümlerini yenile" düğmesine basın.',
        'empty',
      ));
      return;
    }

    modelsList.replaceChildren(...sortedModels.map(({ model }) => {
      const currentFilters = settings.config.modelFilters || [];
      const excluded = modelFiltered(currentFilters, route.id, model.id);
      const row = element('label', null, `route-model-row${excluded ? ' is-filtered' : ''}`);
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'route-model-exclude';
      check.checked = excluded;
      check.setAttribute('aria-label', `${model.id} modelini gizle / katalog ve havuz dışı bırak`);
      check.addEventListener('change', () => void action(async () => {
        settings.config.modelFilters = setRouteModelSettingsFilter(
          settings.config.modelFilters || [],
          route.id,
          model.id,
          check.checked,
          settings.config.routes,
        );
        await savePreference('modelFilters');
        notice(`${model.id} (${sub.subscriptionLabel}) ${check.checked ? 'sistemden gizlendi (katalog/havuz dışı)' : 'sisteme dahil edildi'}.`);
      }));

      const textWrap = element('div', null, 'route-model-info');
      const titleLine = element('div', null, 'route-model-title');
      const displayLabel = cleanModelDisplayName(model.id, model.alias);
      titleLine.append(element('strong', displayLabel));
      if (displayLabel !== model.id) titleLine.append(element('small', model.id));
      textWrap.append(titleLine);

      const meta = element('div', null, 'route-model-meta');
      meta.append(element('span', familyLabel(modelFamily(model.id)), 'badge subtle'));
      const sortedEff = sortEfforts(model.efforts);
      if (sortedEff.length) meta.append(element('span', sortedEff.join(', '), 'badge subtle'));
      const poolsList = memberships(model).map(m => groupLabel(m.group));
      if (poolsList.length) meta.append(element('span', `Havuz: ${poolsList.join(', ')}`, 'badge subtle'));
      meta.append(element('span', excluded ? 'Filtreli (Katalog/Havuz dışı)' : 'Sistemde aktif', `badge ${excluded ? 'warn' : 'ok'}`));

      row.append(check, textWrap, meta);
      return row;
    }));
  };

  if (route.models.length > 3) {
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'route-models-search';
    searchInput.value = routeModelsSearch.get(route.id) || '';
    searchInput.placeholder = 'Modellerde ara…';
    searchInput.setAttribute('aria-label', `${sub.subscriptionLabel} modellerinde ara`);
    searchInput.addEventListener('input', () => {
      routeModelsSearch.set(route.id, searchInput.value);
      renderRouteModelRows();
    });
    modelsToolbar.append(searchInput);
  }
  renderRouteModelRows();

  const addModelRow = element('div', null, 'actions');
  const newModelInput = document.createElement('input');
  newModelInput.setAttribute('aria-label', `${sub.subscriptionLabel} için yeni model kimliği`);
  newModelInput.placeholder = 'Bu aboneliğe manuel yeni model kimliği ekle';
  const addModelBtn = button('Model ekle', async () => {
    const id = newModelInput.value.trim();
    if (!id) throw new Error('Model kimliği girin.');
    if (route.models.some(m => m.id === id)) throw new Error('Bu model zaten ekli.');
    const kinds = ['mmx', 'ollama', 'lmstudio', 'omniroute'].includes(route.adapter) ? ['text'] : ['text', 'read', 'write'];
    route.models.push({ id, alias: id, group: route.billing === 'free' ? 'free' : 'unassigned', enabled: true, efforts: [], kinds });
    newModelInput.value = '';
    await saveModel(route.id, id);
  });
  addModelRow.append(newModelInput, addModelBtn);

  const modelsBody = element('div', null, 'route-models-body');
  modelsBody.append(panelHeader, modelsToolbar, familyBar, modelsList, addModelRow);
  modelsPanel.append(modelsBody);
  pane.append(modelsPanel);

  return pane;
}

// Bir liste yeniden kurulurken sayfa kaydırma konumu, odak ve açık paneller korunur;
// kullanıcı yerini kaybetmez.
function withStableView(render) {
  const scrollY = window.scrollY;
  const scrollContainers = ['pool-panel', 'settings', 'calls-panel', 'group-summary'].map(id => [id, $(id)?.scrollTop || 0, $(id)?.scrollLeft || 0]);
  const routeListScroll = document.querySelector('.route-models-list')?.scrollTop || 0;
  const restoreFocus = getViewFocus(document.activeElement);
  const opened = [...document.querySelectorAll('details[open]')];
  const detailKey = node => node.id || node.querySelector('summary')?.textContent?.trim() || '';
  try {
    render();
  } finally {
    const openDetails = new Set(opened.filter(node => !node.isConnected).map(detailKey).filter(Boolean));
    if (openDetails.size) {
      for (const node of document.querySelectorAll('details')) {
        const key = detailKey(node);
        if (openDetails.has(key)) node.open = true;
      }
    }
    window.scrollTo({ top: scrollY });
    for (const [id, top, left] of scrollContainers) {
      const el = $(id);
      if (el) { el.scrollTop = top; el.scrollLeft = left; }
    }
    const routeList = document.querySelector('.route-models-list');
    if (routeList) routeList.scrollTop = routeListScroll;
    restoreFocus();
  }
}

// Ayarlar sayfasının görüntülenen verisinin imzası: değişmediyse liste yeniden kurulmaz.
let settingsRenderSignature = '';
function settingsSignature() {
  const uiSig = [
    selectedSettingsTool,
    selectedSettingsAllRoute,
    [...collapsedSettingsTools].sort().join(','),
    [...selectedSettingsRoute.entries()].map(([key, value]) => `${key}=${value}`).join(','),
    $('routes-search')?.value || '',
    $('routes-filter')?.value || '',
    JSON.stringify(settings?.secretStates || {}),
    JSON.stringify(quotaErrors || {}),
    String(Boolean(settings?.config?.autoUpdate)),
    String(latestUpdateStatus?.targetVersion || ''),
    String(Boolean(latestUpdateStatus?.updateAvailable)),
  ].join('|');
  return settingsViewSignature(settings?.config, snapshot?.quotas || {}, uiSig);
}

function renderSettings(force = false) {
  if (!settings || !snapshot) return;
  const signature = settingsSignature();
  if (!force && signature === settingsRenderSignature) return;
  settingsRenderSignature = signature;
  withStableView(() => renderSettingsBody());
}

function renderSettingsBody() {
  if (!settings || !snapshot) return;
  fillOriginPlaceholders();
  renderSettingsUpdates();

  const routeSearch = ($('routes-search')?.value || '').trim().toLocaleLowerCase('tr');
  const routeFilter = $('routes-filter')?.value || 'all';

  const matchingRoutes = settings.config.routes.filter(route => {
    const email = routeEmail(route.id);
    const issue = modelIssueInfo(route, { id: '' }, snapshot?.quotas?.[route.id], quotaErrors[route.id]);
    if (routeFilter === 'enabled' && !route.enabled) return false;
    if (routeFilter === 'disabled' && route.enabled) return false;
    if (routeFilter === 'issues' && !issue.isError && !issue.isUnknown) return false;
    if (!routeSearch) return true;
    const hay = `${route.id} ${route.adapter} ${adapterLabels[route.adapter] || ''} ${email} ${route.profile || ''} ${route.api?.baseUrl || ''}`.toLocaleLowerCase('tr');
    return hay.includes(routeSearch);
  });

  if (!settings.config.routes.length) {
    const scanBtn = plainButton('Modelleri tara ve aktar', () => $('scan-import')?.click(), 'primary');
    $('settings-routes').replaceChildren(emptyState(
      'Henüz bağlantı eklenmemiş',
      'Bilgisayarınızdaki kurulu AI CLI araçlarını otomatik keşfetmek için taramayı başlatın veya aşağıdan özel API / CLI ekleyin.',
      [scanBtn],
    ));
    return;
  }
  if (!matchingRoutes.length) {
    const resetBtn = plainButton('Filtreyi temizle', () => {
      if ($('routes-search')) $('routes-search').value = '';
      if ($('routes-filter')) $('routes-filter').value = 'all';
      renderSettings();
    });
    $('settings-routes').replaceChildren(emptyState(
      'Filtreye uyan bağlantı yok',
      'Arama metnini veya bağlantı durumu filtresini temizleyerek tüm bağlantıları görebilirsiniz.',
      [resetBtn],
    ));
    return;
  }

  const toolGroups = toolGroupsForRoutes(matchingRoutes, emailsMap(), adapterLabels);
  if (selectedSettingsTool !== '__all__' && !toolGroups.some(g => g.adapter === selectedSettingsTool)) {
    selectedSettingsTool = '__all__';
  }

  // Level 1: "Tümü" + Alphabetical Tool Filter Bar
  const toolsNav = element('div', null, 'settings-tools-nav');
  const totalEnabled = matchingRoutes.filter(r => r.enabled).length;
  const anyError = matchingRoutes.some(r => modelIssueInfo(r, { id: '' }, snapshot?.quotas?.[r.id], quotaErrors[r.id]).isError);
  const allTab = element('button', null, `settings-tool-tab${selectedSettingsTool === '__all__' ? ' selected' : ''}${anyError ? ' has-issue' : ''}`);
  allTab.type = 'button';
  allTab.setAttribute('aria-pressed', String(selectedSettingsTool === '__all__'));
  allTab.append(
    element('strong', 'Tümü'),
    element('span', `${totalEnabled}/${matchingRoutes.length}`, 'badge subtle'),
  );
  allTab.addEventListener('click', () => {
    selectedSettingsTool = '__all__';
    rememberView();
    renderSettings();
  });
  toolsNav.append(allTab);

  for (const group of toolGroups) {
    const hasError = group.routes.some(sub => {
      const iss = modelIssueInfo(sub.route, { id: '' }, snapshot?.quotas?.[sub.id], quotaErrors[sub.id]);
      return iss.isError;
    });
    const enabledCount = group.routes.filter(sub => sub.enabled).length;
    const tab = element('button', null, `settings-tool-tab${group.adapter === selectedSettingsTool ? ' selected' : ''}${hasError ? ' has-issue' : ''}`);
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(group.adapter === selectedSettingsTool));
    tab.append(
      adapterIcon(group.adapter),
      element('strong', group.label),
      element('span', `${enabledCount}/${group.routes.length}`, 'badge subtle'),
    );
    tab.addEventListener('click', () => {
      selectedSettingsTool = group.adapter;
      rememberView();
      renderSettings();
    });
    toolsNav.append(tab);
  }

  const isAllView = selectedSettingsTool === '__all__';
  const visibleTools = isAllView ? toolGroups : toolGroups.filter(g => g.adapter === selectedSettingsTool);
  if (isAllView && selectedSettingsAllRoute && !matchingRoutes.some(r => r.id === selectedSettingsAllRoute)) {
    selectedSettingsAllRoute = '';
  }

  const toolSections = visibleTools.map(tool => {
    const wrap = element('div', null, 'settings-tool-wrap');
    const baseAccountRoute = settings.config.routes.find(r => r.adapter === tool.adapter && !r.api && !r.profile)
      || tool.routes.find(sub => !sub.isApi)?.route;
    const canAddAccount = Boolean(baseAccountRoute && accountAdapters.has(tool.adapter));
    const enabledCount = tool.routes.filter(sub => sub.enabled).length;

    let cardContainer;
    if (isAllView) {
      const details = document.createElement('details');
      details.className = 'settings-tool-card';
      details.open = !collapsedSettingsTools.has(tool.adapter);
      const summary = element('summary', null, `settings-tool-header${canAddAccount ? ' has-add-account' : ''}`);
      const toolTitle = element('div', null, 'settings-tool-title');
      toolTitle.append(
        element('span', '', 'settings-tool-chevron'),
        adapterIcon(tool.adapter),
        element('h4', tool.label),
        element('span', `${enabledCount}/${tool.routes.length} etkin`, 'badge subtle'),
      );
      summary.append(toolTitle);
      details.append(summary);
      details.addEventListener('toggle', () => {
        if (details.open) collapsedSettingsTools.delete(tool.adapter);
        else collapsedSettingsTools.add(tool.adapter);
        rememberView();
      });
      cardContainer = details;
    } else {
      // Single tool selected via top tabs: always open, never collapses on click
      const section = document.createElement('section');
      section.className = 'settings-tool-card is-static-open';
      const header = element('div', null, `settings-tool-header${canAddAccount ? ' has-add-account' : ''}`);
      const toolTitle = element('div', null, 'settings-tool-title');
      toolTitle.append(
        adapterIcon(tool.adapter),
        element('h4', tool.label),
        element('span', `${enabledCount}/${tool.routes.length} etkin`, 'badge subtle'),
      );
      header.append(toolTitle);
      section.append(header);
      cardContainer = section;
    }

    let activeSubId = isAllView
      ? (tool.routes.some(sub => sub.id === selectedSettingsAllRoute) ? selectedSettingsAllRoute : '')
      : selectedSettingsRoute.get(tool.adapter);
    if (!isAllView && activeSubId && !tool.routes.some(sub => sub.id === activeSubId)) {
      activeSubId = '';
    }
    if (!isAllView && activeSubId === undefined) {
      activeSubId = tool.routes[0]?.id || '';
      if (activeSubId) selectedSettingsRoute.set(tool.adapter, activeSubId);
    }
    const activeSub = activeSubId ? tool.routes.find(sub => sub.id === activeSubId) || null : null;

    // Level 2: Uniform Account Cards Grid (no progress bars; fixed group/period order + reset times)
    const subsNav = element('div', null, 'settings-subs-nav');
    for (const sub of tool.routes) {
      const iss = modelIssueInfo(sub.route, { id: '' }, snapshot?.quotas?.[sub.id], quotaErrors[sub.id]);
      const isSel = sub.id === activeSub?.id;
      const subBtn = element('button', null, `settings-sub-tab${isSel ? ' selected' : ''}${iss.isError ? ' has-issue' : ''}${!sub.enabled ? ' is-disabled' : ''}`);
      subBtn.type = 'button';
      subBtn.setAttribute('aria-pressed', String(isSel));
      subBtn.append(...compactAccountCard(sub, iss, snapshot?.quotas?.[sub.id], isAllView));

      subBtn.addEventListener('click', () => {
        if (isAllView) {
          selectedSettingsAllRoute = selectedSettingsAllRoute === sub.id ? '' : sub.id;
        } else {
          selectedSettingsRoute.set(tool.adapter, isSel ? '' : sub.id);
        }
        rememberView();
        renderSettings();
      });
      subsNav.append(subBtn);
    }

    const bodyWrap = element('div', null, 'settings-tool-body');
    bodyWrap.append(subsNav);

    // Level 3: Selected Account Settings & Models (clean, zero duplication)
    if (activeSub) {
      const email = activeSub.email || routeEmail(activeSub.id);
      const issue = modelIssueInfo(activeSub.route, { id: '' }, snapshot?.quotas?.[activeSub.id], quotaErrors[activeSub.id]);
      bodyWrap.append(renderSettingsSubscriptionPane(activeSub.route, activeSub, email, issue));
    }
    cardContainer.append(bodyWrap);
    wrap.append(cardContainer);
    // Keep + Hesap ekle outside <summary> so interactive controls are never nested or collapse the section.
    if (canAddAccount) {
      const addAccBtn = button('+ Hesap ekle', () => addAccount(baseAccountRoute.id));
      addAccBtn.classList.add('primary', 'settings-tool-add');
      addAccBtn.setAttribute('aria-label', `${tool.label} için yeni hesap ekle`);
      wrap.append(addAccBtn);
    }
    return wrap;
  });

  $('settings-routes').replaceChildren(toolsNav, ...toolSections);
  if (busy) $('settings-routes').querySelectorAll('input,select,textarea,button').forEach(node => { node.disabled = true; });
}

$('routes-search')?.addEventListener('input', () => renderSettings());
$('routes-filter')?.addEventListener('change', () => renderSettings());

function loginCommandsLabel(adapter) {
  const found = snapshot?.installed?.find(cli => cli.adapter === adapter);
  return found?.loginCommand || adapter;
}

$('refresh').addEventListener('click', () => void action(async () => {
  await autoSyncCatalogs({ showErrors: true, refreshAfter: false, ignoreBusy: true });
  await refresh();
}).finally(() => { void refreshQuotas(); }));
$('scan-import').addEventListener('click', () => void action(runScanImport));
$('sync-all-permissions')?.addEventListener('click', () => void action(async () => {
  const result = await call('sync_permissions', {});
  const ids = Object.keys(result.synced || {});
  notice(ids.length ? `${ids.length} Antigravity profilinin proje ve izin ayarları eşitlendi (${ids.join(', ')}).` : 'Eşitlenecek ek Antigravity profili bulunamadı.');
}));
$('close-detail').addEventListener('click', () => $('detail').close());
$('detail').addEventListener('close', () => {
  $('detail').hidden = true;
  selectedTask = null;
  selectedTaskStamp = '';
  const opener = detailOpener;
  const openerId = detailOpenerId;
  detailOpener = null;
  detailOpenerId = '';
  if (!switchingPage) {
    const target = (opener && opener.isConnected && !opener.closest('[hidden]'))
      ? opener
      : (openerId ? $(openerId) : null);
    if (target && !target.closest('[hidden]')) {
      target.focus?.();
    }
  }
});
$('open-settings').addEventListener('click', () => switchPage('settings'));

function makeSwitch({ checked = false, disabled = false, onChange, onLabel = 'Etkin', offLabel = 'Kapalı' } = {}) {
  const wrap = element('label', null, 'switch');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.disabled = disabled;
  input.setAttribute('role', 'switch');
  input.setAttribute('aria-checked', String(checked));
  const state = element('span', checked ? onLabel : offLabel, 'switch-state');
  const track = element('span', null, 'switch-track');
  track.append(element('span', null, 'switch-thumb'));
  input.addEventListener('change', () => {
    state.textContent = input.checked ? onLabel : offLabel;
    input.setAttribute('aria-checked', String(input.checked));
    onChange?.(input.checked);
  });
  wrap.append(input, track, state);
  return { wrap, input };
}

async function saveSettings() {
  settings = await call('save', settings);
  poolDirty = false;
  renderSettings();
  renderPool();
  await refresh();
  notice('Kaydedildi.');
}

async function saveModel(routeId, modelId, enableRoute = false, message = 'Model değişikliği kaydedildi.') {
  dirty();
  const before = structuredClone(baseConfig), draft = structuredClone(settings.config);
  const saved = await call('save', { ...settings, config: modelSaveConfig(before, draft, routeId, modelId, enableRoute) });
  settings = { ...saved, config: mergeScanDraft(saved.config, before, draft) };
  poolDirty = JSON.stringify(settings.config) !== JSON.stringify(saved.config);
  updateSave();
  renderPool();
  if (!$('settings').hidden) renderSettings();
  await refresh();
  notice(message);
}

async function saveModelsBatch(targets, enableRoutes = false, message = 'Seçilen modeller kaydedildi.') {
  if (!targets.length) return;
  dirty();
  const before = structuredClone(baseConfig), draft = structuredClone(settings.config);
  const saved = await call('save', { ...settings, config: batchModelSaveConfig(before, draft, targets, enableRoutes) });
  settings = { ...saved, config: mergeScanDraft(saved.config, before, draft) };
  poolDirty = JSON.stringify(settings.config) !== JSON.stringify(saved.config);
  updateSave();
  renderPool();
  if (!$('settings').hidden) renderSettings();
  await refresh();
  notice(message);
}

$('save-pool').addEventListener('click', () => void action(saveSettings));

const apiProviderPresets = Object.freeze({
  gemini: {
    id: 'gemini-api-free', url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    billing: 'free', model: 'gemini-3.5-flash-lite',
    note: 'Google AI Studio ücretsiz proje API anahtarı gerektirir.',
    confirmation: 'Anahtarın faturalandırması açılmamış bir Google AI Studio projesine ait olduğunu doğruladım.',
  },
  deepseek: {
    id: 'deepseek-api', url: 'https://api.deepseek.com',
    billing: 'paid_api', model: 'deepseek-flash',
    note: 'DeepSeek Platform API anahtarı gerekir. İstekler API bakiyesine yazılır ve otomatik model seçimine girmez.',
    confirmation: 'Bu bağlantının DeepSeek API bakiyesinden harcayabileceğini anladım.',
  },
});

const apiFieldIds = ['api-id', 'api-base-url', 'api-key', 'api-provider-confirm', 'api-models'];

function updateApiPreset() {
  const preset = apiProviderPresets[$('api-provider-preset').value];
  $('api-provider-note').textContent = preset?.note || '';
  $('api-provider-confirm-label').hidden = !preset;
  $('api-provider-confirm-text').textContent = preset?.confirmation || '';
  $('api-provider-confirm').checked = false;
  for (const id of ['api-base-url', 'api-protocol', 'api-billing', 'api-models']) $(id).dataset.locked = String(Boolean(preset));
  if (preset) {
    $('api-id').value = preset.id;
    $('api-base-url').value = preset.url;
    $('api-protocol').value = 'openai';
    $('api-billing').value = preset.billing;
    $('api-models').value = preset.model;
  }
  $('api-key').value = '';
  for (const id of apiFieldIds) setApiFieldError(id);
  for (const id of ['api-base-url', 'api-protocol', 'api-billing', 'api-models']) $(id).disabled = Boolean(preset);
}

$('api-provider-preset').addEventListener('change', updateApiPreset);
for (const id of apiFieldIds) {
  $(id).addEventListener('input', () => {
    if ($(id).getAttribute('aria-invalid') === 'true') setApiFieldError(id);
  });
}
$('add-api-route').addEventListener('click', () => {
  if (busy || !settings || !baseConfig || !snapshot) return;
  const id = $('api-id').value.trim();
  const protocol = $('api-protocol').value;
  const billing = $('api-billing').value;
  const baseUrl = $('api-base-url').value.trim();
  const apiKey = $('api-key').value.trim();
  const modelNames = $('api-models').value.split(',').map(s => s.trim()).filter(Boolean);
  const preset = apiProviderPresets[$('api-provider-preset').value];
  const errors = apiSettingsErrors({ id, baseUrl, modelNames, preset, apiKey, confirmed: $('api-provider-confirm').checked }, baseConfig.routes);
  for (const fieldId of apiFieldIds) setApiFieldError(fieldId, errors[fieldId]);
  const firstError = Object.keys(errors)[0];
  if (firstError) { $(firstError).focus(); return; }
  void action(() => addApiRoute({ id, protocol, billing, baseUrl, apiKey, modelNames, preset }));
});

async function addApiRoute({ id, protocol, billing, baseUrl, apiKey, modelNames, preset }) {
  const hostAdapter = protocol === 'anthropic' ? 'claude' : 'opencode';
  const cli = snapshot.installed.find(item => item.adapter === hostAdapter && item.executable);
  if (!cli) throw new Error(`${protocol} API yuvası için bilgisayarınızda ${hostAdapter} CLI kurulu olmalıdır.`);
  const before = structuredClone(baseConfig);
  const draft = poolDirty ? structuredClone(settings.config) : null;
  const route = {
    id, adapter: hostAdapter, executable: cli.executable, enabled: true, billing, trustedSettings: true,
    ...(preset ? { autoSelect: false } : {}),
    priority: billing === 'paid_api' ? 200 : 100,
    api: { protocol, baseUrl, secretRef: id, ...(preset ? { manualOnly: true } : {}) },
    models: modelNames.map(m => ({ id: m, alias: m, group: !preset && billing === 'free' ? 'free' : 'unassigned', enabled: true, efforts: [], kinds: ['text', 'read', 'write'] })),
  };
  const candidate = structuredClone(before);
  candidate.routes.push(route);
  const saved = await call('save', { ...settings, config: candidate, secrets: apiKey ? { [id]: apiKey } : {} });
  settings = { ...saved, config: draft ? mergeScanDraft(saved.config, before, draft) : saved.config };
  baseConfig = structuredClone(saved.config);
  poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(saved.config));
  updateSave();
  $('api-id').value = '';
  $('api-base-url').value = '';
  $('api-key').value = '';
  $('api-models').value = '';
  $('api-provider-preset').value = '';
  updateApiPreset();
  renderSettings(true);
  renderPool();
  await refresh();
  notice(preset ? `${id} bağlantısı eklendi. Kullanmak için modeli havuza ekleyip bağlantıyı seçin.` : `${id} API bağlantısı eklendi ve etkinleştirildi.`);
}

$('add-custom-cli').addEventListener('click', () => void action(async () => {
  const id = $('custom-cli-id').value.trim();
  const executable = $('custom-cli-exe').value.trim();
  const argsTemplate = $('custom-cli-args').value.trim().split(/\s+/).filter(Boolean);
  const billing = $('custom-cli-billing').value;
  const modelNames = $('custom-cli-models').value.split(',').map(s => s.trim()).filter(Boolean);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Bağlantı kimliği yalnızca harf, rakam, tire ve alt çizgi içermelidir.');
  if (baseConfig.routes.some(route => route.id === id)) throw new Error('Bu bağlantı kimliği zaten tanımlı.');
  if (!executable) throw new Error('Çalıştırılabilir dosya yolunu girin.');
  if (!argsTemplate.length) throw new Error('Argüman şablonunu girin.');
  if (!modelNames.length) throw new Error('En az bir model kimliği girin.');
  const before = structuredClone(baseConfig);
  const draft = poolDirty ? structuredClone(settings.config) : null;
  const route = {
    id, adapter: 'custom', executable, argsTemplate, promptStdin: !argsTemplate.some(a => a.includes('{prompt}')),
    enabled: false, billing, trustedSettings: true, priority: 100,
    models: modelNames.map(m => ({ id: m, alias: m, group: billing === 'free' ? 'free' : 'unassigned', enabled: true, efforts: [], kinds: ['text', 'read', 'write'] })),
  };
  const candidate = structuredClone(before);
  candidate.routes.push(route);
  const saved = await call('save', { ...settings, config: candidate });
  settings = { ...saved, config: draft ? mergeScanDraft(saved.config, before, draft) : saved.config };
  baseConfig = structuredClone(saved.config);
  poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(saved.config));
  updateSave();
  $('custom-cli-id').value = '';
  $('custom-cli-exe').value = '';
  $('custom-cli-args').value = '';
  $('custom-cli-models').value = '';
  renderSettings(true);
  renderPool();
  await refresh();
  notice(`${id} özel CLI bağlantısı eklendi.`);
}));

function switchPage(page) {
  switchingPage = true;
  try {
    $('pool-panel').hidden = page !== 'pool';
    $('calls-panel').hidden = page !== 'calls';
    $('settings').hidden = page !== 'settings';
    if (page === 'pool') renderPool();
    if (page === 'calls') renderCalls();
    if (page === 'settings' && settings) renderSettings();
    if ($('detail').open) $('detail').close();
    $('detail').hidden = true;
    selectedTask = null;
    selectedTaskStamp = '';
    for (const [id, target] of [['pool-tab', 'pool'], ['calls-tab', 'calls'], ['open-settings', 'settings']]) {
      const selected = page === target;
      $(id).setAttribute('aria-selected', String(selected));
      $(id).tabIndex = selected ? 0 : -1;
    }
  } finally { switchingPage = false; }
}

document.querySelector('.skip').addEventListener('click', () => { switchPage('pool'); $('toggle-pool').focus(); });
$('pool-tab').addEventListener('click', () => switchPage('pool'));
$('calls-tab').addEventListener('click', () => switchPage('calls'));
document.querySelector('.main-tabs').addEventListener('keydown', handlePageTabKeys);
$('pool-more-filters').addEventListener('click', event => {
  const toggle = event.currentTarget;
  const open = toggle.getAttribute('aria-expanded') !== 'true';
  toggle.setAttribute('aria-expanded', String(open));
  $('pool-panel').classList.toggle('show-pool-options', open);
});
$('pool-search').addEventListener('input', () => { $('pool-models').scrollTop = 0; renderCatalog(); });
$('pool-member-search')?.addEventListener('input', () => { $('pool-members').scrollTop = 0; renderPool(); });
$('hidden-search')?.addEventListener('input', () => { $('hidden-models').scrollTop = 0; renderHidden(); });
$('discard-settings').addEventListener('click', () => void action(async () => {
  settings = await call('settings');
  poolDirty = false;
  baseConfig = structuredClone(settings.config);
  renderSettings(true);
  renderPool();
  updateSave();
}));

function updateDisplayModeUI() {
  document.body.dataset.displayMode = displayMode;
  const toggleBtn = $('toggle-display-mode');
  if (toggleBtn) {
    toggleBtn.dataset.activeMode = displayMode;
    toggleBtn.setAttribute('aria-pressed', String(displayMode === 'mini'));
  }
}

function setDisplayMode(mode) {
  displayMode = normalizeDisplayMode(mode);
  expandedMiniCards.clear();
  const prefs = loadUiCatalogPrefs();
  if (displayMode === 'mini' && cardVariantDisplayMode(prefs.cardVariant) !== 'mini') {
    applyUiCatalogPrefs(saveUiCatalogPrefs({ cardVariant: 'mini' }));
  } else if (displayMode === 'detailed' && cardVariantDisplayMode(prefs.cardVariant) === 'mini') {
    applyUiCatalogPrefs(saveUiCatalogPrefs({ cardVariant: 'detailed' }));
  }
  const latestVariant = loadUiCatalogPrefs().cardVariant;
  if ($('ui-card-variant')) $('ui-card-variant').value = latestVariant;
  if ($('pool-card-variant')) $('pool-card-variant').value = latestVariant;
  updateDisplayModeUI();
  rememberView();
  renderPool();
}

$('toggle-display-mode')?.addEventListener('click', () => {
  setDisplayMode(displayMode === 'mini' ? 'detailed' : 'mini');
});
updateDisplayModeUI();

let confirmResolver = null;
function finishConfirm(result) {
  const dlg = $('confirm-dialog');
  if (dlg?.open) dlg.close();
  const resolve = confirmResolver;
  confirmResolver = null;
  if (resolve) resolve(Boolean(result));
}
$('confirm-ok-btn')?.addEventListener('click', () => finishConfirm(true));
$('confirm-cancel-btn')?.addEventListener('click', () => finishConfirm(false));
$('confirm-cancel-x')?.addEventListener('click', () => finishConfirm(false));
$('confirm-dialog')?.addEventListener('cancel', event => {
  event.preventDefault();
  finishConfirm(false);
});
$('confirm-dialog')?.addEventListener('close', () => {
  if (confirmResolver) finishConfirm(false);
});

function askConfirm({ title = 'İşlemi onayla', message = '', detail = '', confirmLabel = 'Onayla', danger = false } = {}) {
  const dlg = $('confirm-dialog');
  if (!dlg) return Promise.resolve(window.confirm(message));
  if (confirmResolver) finishConfirm(false);
  $('confirm-dialog-heading').textContent = title;
  $('confirm-dialog-message').textContent = message;
  $('confirm-dialog-detail').textContent = detail;
  const okBtn = $('confirm-ok-btn');
  const cancelBtn = $('confirm-cancel-btn');
  const cancelX = $('confirm-cancel-x');
  okBtn.textContent = confirmLabel;
  okBtn.className = danger ? 'danger' : 'primary';
  okBtn.disabled = false;
  if (cancelBtn) cancelBtn.disabled = false;
  if (cancelX) cancelX.disabled = false;
  dlg.showModal();
  (danger && cancelBtn ? cancelBtn : okBtn).focus();
  return new Promise(resolve => {
    confirmResolver = resolve;
  });
}

function confirmTargetsDetail(targets = []) {
  if (!targets.length) return '';
  const names = targets.slice(0, 5).map(t => t.modelId || t);
  return targets.length > 5 ? `${names.join(', ')} (+${targets.length - 5} diğer)` : names.join(', ');
}



function formatResetShort(resetsAt) {
  if (resetsAt == null || resetsAt === '') return '';
  const ms = typeof resetsAt === 'number' && resetsAt < 1e12 ? resetsAt * 1000 : Date.parse(resetsAt);
  if (!Number.isFinite(ms)) return '';
  const diffMs = ms - Date.now();
  const locale = getLang() === 'en' ? 'en-US' : 'tr-TR';
  if (diffMs >= 0 && diffMs < 24 * 3600 * 1000) {
    return new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

function formatResetLabel(resetsAt) {
  if (resetsAt == null || resetsAt === '') return '';
  const ms = typeof resetsAt === 'number' && resetsAt < 1e12 ? resetsAt * 1000 : Date.parse(resetsAt);
  if (!Number.isFinite(ms)) return '';
  const full = new Date(ms).toLocaleString(getLang() === 'en' ? 'en-US' : 'tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  return full ? `Yenilenme: ${full}` : '';
}

const probingModels = new Set();
const probeKey = (routeId, modelId) => `${routeId}\0${modelId}`;

function formatShortStamp(iso) {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const now = new Date();
  const d = new Date(ms);
  const locale = getLang() === 'en' ? 'en-US' : 'tr-TR';
  if (now.toDateString() === d.toDateString()) {
    return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

function applyModelTestBadge(link, card, task, isProbing = false) {
  if (!link) return;
  const active = Boolean(isProbing || (task && activeStates.has(task.state)));
  card?.classList.toggle('is-active', active);
  card?.classList.toggle('is-probing', Boolean(isProbing));
  link.classList.add('model-test-pill');
  link.classList.remove('is-ok', 'is-err', 'is-running');
  if (!task && !isProbing) {
    link.hidden = true;
    link.textContent = '';
    link.dataset.taskId = '';
    return;
  }
  link.hidden = false;
  link.dataset.taskId = task?.id || '';
  const stamp = formatShortStamp(task?.completedAt || task?.updated || task?.created);
  if (active) {
    link.classList.add('is-running');
    link.textContent = '● Test…';
    link.title = 'Test çalışıyor (ayrıntılar için tıklayın)';
  } else if (task.state === 'succeeded') {
    link.classList.add('is-ok');
    link.textContent = stamp ? `✓ OK · ${stamp}` : '✓ OK';
    link.title = `Son test başarılı${stamp ? ` (${stamp})` : ''} · ayrıntılar için tıklayın`;
  } else {
    link.classList.add('is-err');
    const errLabel = labels[task.state] || task.state;
    link.textContent = stamp ? `✕ ${errLabel} · ${stamp}` : `✕ ${errLabel}`;
    link.title = `Son test: ${errLabel}${stamp ? ` (${stamp})` : ''} · ayrıntılar için tıklayın`;
  }
}

async function probeModelCard(route, model, row, testBtn, link) {
  const key = probeKey(route.id, model.id);
  if (probingModels.has(key)) return;
  const savedRoute = baseConfig?.routes?.find(item => item.id === route.id);
  const savedModel = savedRoute?.models?.find(item => item.id === model.id);
  if (!savedModel) {
    notice('Modeli test etmeden önce kaydedin.', true);
    return;
  }
  probingModels.add(key);
  const origLabel = testBtn.textContent;
  testBtn.disabled = true;
  testBtn.textContent = 'Test…';
  applyModelTestBadge(link, row, snapshot?.tasks?.find(t => t.routeId === route.id && t.modelId === model.id), true);
  try {
    const activeMember = row.classList.contains('membership-row')
      ? (isAllGroup(selectedGroup) ? memberships(savedModel)[0] : memberships(savedModel).find(item => item.group === selectedGroup))
      : null;
    await call('probe_model', { routeId: route.id, modelId: model.id, ...(activeMember ? { group: activeMember.group } : {}) });
    await refresh();
  } catch (err) {
    notice(err.message || 'Test başlatılamadı.', true);
  } finally {
    probingModels.delete(key);
    testBtn.disabled = false;
    testBtn.textContent = origLabel;
    updateCardActivity();
  }
}

function buildUsageLine(label, remaining, used, resetsAt) {
  const line = element('div', null, 'usage-line usage-line-compact');
  line.dataset.level = quotaLevel(remaining);
  const resetShort = formatResetShort(resetsAt);
  line.append(
    element('span', label, 'usage-period'),
    element('strong', `%${remaining.toFixed(0)}`, 'usage-pct'),
    element('small', resetShort ? `↻ ${resetShort}` : '', 'usage-reset'),
  );
  line.title = `${label}: %${remaining.toFixed(0)} kalan (%${used.toFixed(0)} kullanıldı)${resetShort ? ` · Yenilenme: ${resetShort}` : ''}`;
  return line;
}

function compactQuotaPills(q, modelId = '', error = '', issue = null, billing) {
  const wrap = element('div', null, 'quota-compact-pills');
  const items = formatCompactQuotaWindows(q, modelId, Date.now(), billing);
  if (items.length) {
    for (const item of items) {
      const pill = element('span', null, `quota-pill level-${item.level}`);
      const resetShort = formatResetShort(item.resetsAt);
      pill.append(
        element('span', item.label, 'quota-pill-period'),
        element('span', `%${item.remaining}`, 'quota-pill-pct'),
        ...(resetShort ? [element('span', `↻ ${resetShort}`, 'quota-pill-reset')] : []),
      );
      const resetText = formatResetLabel(item.resetsAt);
      pill.title = `${item.fullLabel || item.name}: %${item.remaining} kalan${resetText ? ` · ${resetText}` : ''}`;
      wrap.append(pill);
    }
    return wrap;
  }
  if (issue?.isDisabled) {
    wrap.append(element('span', 'Kapalı', 'quota-pill level-muted'));
    return wrap;
  }
  if (issue?.state === 'auth_error' || issue?.state === 'subscription_error') {
    wrap.append(element('span', 'Giriş!', 'quota-pill level-low'));
    return wrap;
  }
  if (error || q?.status === 'error') {
    wrap.append(element('span', 'Hata', 'quota-pill level-low'));
    return wrap;
  }
  if (q?.informational) {
    wrap.append(element('span', q.balanceUsd != null ? `$${q.balanceUsd.toFixed(2)}` : 'Hazır', 'quota-pill level-ok'));
    return wrap;
  }
  wrap.append(element('span', 'Kota ?', 'quota-pill level-unknown'));
  return wrap;
}

function quotaBody(q, modelId = '', error, options = {}) {
  const cell = element('div', null, 'quota-body');
  const windows = sortQuotaWindows(quotaWindows(q, modelId, Date.now(), options.billing), q);
  for (const window of windows) {
    const name = quotaWindowLabel(window, q, modelId);
    cell.append(buildUsageLine(name, window.remaining, window.used, window.resetsAt));
  }
  if (q?.note) cell.append(element('small', q.note, 'quota-note'));
  if (!windows.length) {
    cell.append(element('p', error || (quotasRefreshing ? 'Kota sorgulanıyor…' : q?.status === 'auth_required' ? 'Giriş gerekli' : q?.lastRejectedAt ? 'Son Qwen CLI çağrısı kota nedeniyle reddedildi; bu geçmiş hata kalan kotayı ölçmez' : q?.status === 'rate_limited' ? 'Son CLI çağrısı kota nedeniyle reddedildi; yüzde/bakiye bilgisi mevcut değil' : q ? 'Sağlayıcı yüzde kotası bildirmiyor' : 'Kota henüz sorgulanmadı'), 'hint'));
  }
  if (windows.length && !options.compactStamp) {
    cell.append(element('small', `${q.scope === 'model' ? 'Model kotası' : 'Hesap kotası'}${q.observedAt ? ` · Ölçüm: ${new Date(q.observedAt).toLocaleTimeString('tr-TR')}` : ''}${Date.now() - Date.parse(q.observedAt) >= 60000 ? ' · eski ölçüm' : ''}${error ? ' · son sorgu başarısız' : ''}`, 'quota-stamp'));
  }
  return cell;
}

function quotaCell(route, model) {
  const cell = element('div', null, 'quota-cell');
  const q = snapshot?.quotas?.[route.id];
  const billing = model.billing ?? route.billing;
  const windows = quotaWindows(q, model.id, Date.now(), billing);
  if (!windows.length) {
    const text = quotaFlatText(q, quotaErrors[route.id]);
    if (text) cell.append(element('small', text, 'quota-flat'));
    return cell;
  }
  const panel = element('div', null, 'quota-details');
  panel.dataset.level = quotaLevel(Math.min(...windows.map(window => window.remaining)));
  panel.append(quotaBody(q, model.id, quotaErrors[route.id], { billing }));
  cell.append(panel);
  return cell;
}

function quotaFlatText(q, error = '') {
  if (error) return `Kota sorgusu başarısız: ${error}`;
  if (q?.note) return q.note;
  if (!q) return quotasRefreshing ? 'Kota sorgulanıyor…' : 'Kota henüz sorgulanmadı';
  if (q.status === 'auth_required') return 'Giriş gerekli';
  if (q.status === 'rate_limited') return 'Son çağrı kota nedeniyle reddedildi';
  if (q.status === 'available') return 'Kota yüzdesi bildirilmiyor';
  return 'Kota yüzdesi bildirilmiyor';
}

function entryMatchesQuotaFilter(route, model) {
  return quotaMatches(
    snapshot?.quotas?.[route.id],
    model.id,
    $('quota-filter').value,
    route,
    model,
    quotaErrors[route.id] || '',
  );
}

function makeHierarchyLevel(labelText, items, selectedVal, onPick, variant = 'flat') {
  const level = element('div', null, `hierarchy-level level-${variant}`);
  const head = element('div', null, 'hierarchy-level-head');
  head.append(element('span', labelText, 'hierarchy-level-title'));
  const pills = element('div', null, 'hierarchy-pills');
  for (const item of items) {
    const disabledSuffix = variant !== 'tool' && item.enabled === false ? ' (Kapalı)' : '';
    const btn = element('button', null);
    btn.type = 'button';
    btn.dataset.viewKey = JSON.stringify([variant, item.id]);
    if (variant === 'tool' && item.id !== '__all__') {
      btn.append(adapterIcon(item.id));
      btn.append(document.createTextNode(`${item.label}${disabledSuffix} (${item.count})`));
    } else if (item.id !== '__all__' && item.toolLabel) {
      btn.classList.add('sub-pill-btn');
      const top = element('span', null, 'sub-pill-top');
      top.append(
        element('span', `${item.subscriptionLabel || item.label}${disabledSuffix}`, 'sub-pill-mail'),
        element('span', `(${item.count})`, 'sub-pill-count'),
      );
      const sub = element('small', null, 'sub-pill-tool');
      if (item.tool) sub.append(adapterIcon(item.tool));
      sub.append(element('span', item.toolLabel));
      btn.append(top, sub);
    } else {
      if (variant === 'email' && item.id !== '__all__') btn.classList.add('mail-pill-btn');
      btn.append(document.createTextNode(`${item.label}${disabledSuffix} (${item.count})`));
    }
    btn.title = `${item.label}${disabledSuffix} (${item.count})`;
    const isSelected = item.id === selectedVal;
    btn.classList.toggle('selected', isSelected);
    if (variant !== 'tool' && item.enabled === false) btn.classList.add('is-disabled');
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.addEventListener('click', () => onPick(item.id));
    pills.append(btn);
  }
  level.append(head, pills);
  return level;
}

function renderHierarchyNav(container, entries, navState, onChange, extraTopRow = null) {
  if (!container) return { tool: '__all__', routeId: '__all__', family: '__all__', filtered: entries, tools: [], subscriptions: [], families: [] };
  const result = filterHierarchy(entries, navState, emailsMap(), adapterLabels, familyLabel);
  navState.tool = result.tool;
  navState.routeId = result.routeId;
  navState.family = result.family;

  const rows = [];
  if (extraTopRow && extraTopRow.items?.length) {
    rows.push(makeHierarchyLevel(extraTopRow.label, extraTopRow.items, extraTopRow.value, extraTopRow.onSelect, 'flat'));
  }
  if (entries.length) {
    if (result.tools.length > 2 || result.tool !== '__all__') rows.push(makeHierarchyLevel('Araçlar', result.tools, result.tool, toolId => {
      onChange({ tool: toolId, routeId: '__all__', family: '__all__' });
    }, 'tool'));
    if (result.subscriptions.length > 2 || result.routeId !== '__all__') {
      rows.push(makeHierarchyLevel('Abonelikler', result.subscriptions, result.routeId, subId => {
        onChange({ tool: result.tool, routeId: subId, family: '__all__' });
      }, 'flat'));
    }
    if (result.families.length > 2 || result.family !== '__all__') {
      rows.push(makeHierarchyLevel('Model aileleri', result.families, result.family, famId => {
        onChange({ tool: result.tool, routeId: result.routeId, family: famId });
      }, 'flat'));
    }
  }
  container.replaceChildren(...rows);
  return result;
}

function renderEmailHierarchyNav(container, entries, currentEmail, onSelectEmail, currentFamily, onSelectFamily, extraTopRow = null) {
  if (!container) return entries;
  const byMail = new Map();
  for (const item of entries) {
    const mail = routeEmail(item.route.id) || '__no_email__';
    byMail.set(mail, (byMail.get(mail) || 0) + 1);
  }
  const mailItems = [
    { id: '__all__', label: 'Tüm hesaplar', count: entries.length },
    ...[...byMail.entries()]
      .sort((a, b) => (a[0] === '__no_email__' ? '~~~' : a[0]).localeCompare(b[0] === '__no_email__' ? '~~~' : b[0], 'tr'))
      .map(([id, count]) => ({ id, label: id === '__no_email__' ? 'E-postasız / API' : id, count })),
  ];
  const validEmail = currentEmail && mailItems.some(m => m.id === currentEmail) ? currentEmail : '__all__';
  const emailFiltered = validEmail === '__all__'
    ? entries
    : entries.filter(item => (routeEmail(item.route.id) || '__no_email__') === validEmail);

  const subResult = filterHierarchy(emailFiltered, { tool: '__all__', routeId: '__all__', family: currentFamily }, emailsMap(), adapterLabels, familyLabel);
  const rows = [];
  if (extraTopRow && extraTopRow.items?.length) {
    rows.push(makeHierarchyLevel(extraTopRow.label, extraTopRow.items, extraTopRow.value, extraTopRow.onSelect, 'flat'));
  }
  if (entries.length) {
    rows.push(makeHierarchyLevel('Hesaplar', mailItems, validEmail, id => onSelectEmail(id), 'email'));
    if (subResult.families.length > 1) {
      rows.push(makeHierarchyLevel('Model aileleri', subResult.families, subResult.family, famId => onSelectFamily(famId), 'flat'));
    }
  }
  container.replaceChildren(...rows);
  return subResult.filtered;
}

function searchHaystack(route, model) {
  const email = routeEmail(route.id);
  const groupText = memberships(model).map(m => groupLabel(m.group)).join(' ');
  return `${model.id} ${model.alias || ''} ${route.id} ${route.adapter} ${adapterLabels[route.adapter] || ''} ${email} ${groupText}`.toLocaleLowerCase('tr');
}

async function moveEntryOrder(entries, fromIndex, toIndex, scopeGroup, sortSelectId) {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= entries.length || toIndex >= entries.length) return;
  const reordered = [...entries];
  const [moved] = reordered.splice(fromIndex, 1);
  reordered.splice(toIndex, 0, moved);
  const targets = [];
  reordered.forEach(({ route, model }, index) => {
    const orderValue = Math.min(10000, index);
    if (scopeGroup && scopeGroup !== '__all__') {
      model.memberships = memberships(model);
      const member = model.memberships.find(item => item.group === scopeGroup);
      if (member) member.order = orderValue;
    } else {
      model.order = orderValue;
    }
    targets.push({ routeId: route.id, modelId: model.id });
  });
  const selectEl = $(sortSelectId);
  if (selectEl && selectEl.value !== 'manual') {
    selectEl.value = 'manual';
    viewPreferences[sortSelectId] = 'manual';
    rememberView();
  }
  await saveModelsBatch(targets, false, 'Özel sıralama kaydedildi.');
}

function renderPool() {
  if (!settings) return;
  withStableView(() => renderPoolBody());
}

function renderPoolBody() {
  if (!isAllGroup(selectedGroup) && !poolGroups().includes(selectedGroup)) {
    selectedGroup = poolGroups()[0] || '__all__';
  }
  renderCategoryEditor();
  updateSave();

  const routes = activeRoutesForDisplay();
  pruneInactiveRouteSelections();
  const includeDisabledModels = showDisabledRoutes || $('quota-filter')?.value === 'disabled';
  const billingFilter = $('member-billing-filter')?.value || 'all';
  const baseMemberPool = routes.flatMap(route =>
    route.models
      .filter(model =>
        (includeDisabledModels || model.enabled !== false)
        && !modelFiltered(settings.config.modelFilters, route.id, model.id)
        && memberships(model).length > 0
        && billingMatches(route, model, billingFilter)
        && entryMatchesQuotaFilter(route, model),
      )
      .map(model => ({ route, model })),
  );

  // Render compact top group tabs: UI-only "Tümünü Göster" (__all__) + each pool category
  const allCard = element('button', null, 'group-card group-__all__');
  allCard.type = 'button';
  allCard.dataset.viewKey = '__all__';
  allCard.title = 'Tüm havuz kategorilerindeki modelleri tek ekranda göster';
  allCard.setAttribute('aria-pressed', String(isAllGroup(selectedGroup)));
  allCard.append(element('strong', groupLabels.__all__), element('span', `(${baseMemberPool.length})`));
  allCard.addEventListener('click', () => {
    selectedGroup = '__all__';
    selectedPoolSubgroup = '';
    selectedPoolItems.clear();
    rememberView();
    renderPool();
  });

  const groupCards = poolGroups().map(group => {
    const count = baseMemberPool.filter(({ model }) => memberships(model).some(member => member.group === group)).length;
    const card = element('button', null, `group-card group-${group}`);
    card.type = 'button';
    card.dataset.viewKey = group;
    card.setAttribute('aria-pressed', String(selectedGroup === group));
    const title = element('strong', groupLabel(group));
    if (title.textContent !== groupLabels[group]) title.dataset.noI18n = '';
    card.append(title, element('span', `(${count})`));
    card.addEventListener('click', () => {
      selectedGroup = group;
      selectedPoolSubgroup = '';
      selectedPoolItems.clear();
      rememberView();
      renderPool();
    });
    return card;
  });
  $('group-summary').replaceChildren(allCard, ...groupCards);

  $('members-heading').textContent = isAllGroup(selectedGroup) ? 'Havuzdaki tüm modeller' : `${groupLabel(selectedGroup)} üyeleri`;
  const allHiddenCount = routes.reduce(
    (sum, r) => sum + r.models.filter(m => modelFiltered(settings.config.modelFilters, r.id, m.id) && hiddenReasonCategory(r, m) !== 'settings').length,
    0,
  );
  $('filter-count').textContent = allHiddenCount;

  const memberScroll = $('pool-members').scrollLeft, memberTop = $('pool-members').scrollTop;
  const search = ($('pool-member-search')?.value || '').trim().toLocaleLowerCase('tr');
  const groupFiltered = baseMemberPool.filter(({ model }) =>
    isAllGroup(selectedGroup) ? memberships(model).length > 0 : memberships(model).some(m => m.group === selectedGroup),
  );
  const searched = search
    ? groupFiltered.filter(({ route, model }) => searchHaystack(route, model).includes(search))
    : groupFiltered;

  const memberView = $('member-view').value;
  const poolNavEl = $('pool-hierarchy-nav') || $('pool-sub-nav');
  let subFiltered = searched;
  if (memberView === 'all') {
    poolNavEl?.replaceChildren();
  } else if (memberView === 'email') {
    subFiltered = renderEmailHierarchyNav(
      poolNavEl,
      searched,
      selectedPoolSubgroup || '__all__',
      id => {
        selectedPoolSubgroup = id;
        poolNav.family = '__all__';
        selectedPoolItems.clear();
        rememberView();
        renderPool();
      },
      poolNav.family,
      famId => {
        poolNav.family = famId;
        selectedPoolItems.clear();
        rememberView();
        renderPool();
      },
    );
  } else {
    subFiltered = renderHierarchyNav(poolNavEl, searched, poolNav, next => {
      poolNav = next;
      selectedPoolItems.clear();
      rememberView();
      renderPool();
    }).filtered;
  }

  const memberSort = $('member-sort')?.value || 'az';
  const sorted = sortModels(subFiltered, memberSort, false, sortContext(selectedGroup));
  const poolAccounts = new Set(sorted.map(({ route }) => route.id)).size;
  if ($('pool-member-count')) $('pool-member-count').textContent = poolAccounts ? `${poolAccounts} hesap · ${sorted.length} model` : `${sorted.length} model`;

  const visibleMemberKeys = new Set();
  const rows = sorted.map((entry, idx) => {
    const { route, model } = entry;
    const member = isAllGroup(selectedGroup)
      ? { group: '__all__', memberships: memberships(model) }
      : memberships(model).find(item => item.group === selectedGroup);
    visibleMemberKeys.add(JSON.stringify([route.id, model.id]));
    return modelCard(route, model, member, {
      reorderList: sorted,
      index: idx,
      scopeGroup: selectedGroup,
      sortSelectId: 'member-sort',
      boardKey: 'pool',
    });
  });

  for (const key of [...selectedPoolItems]) {
    if (!visibleMemberKeys.has(key)) selectedPoolItems.delete(key);
  }
  renderPoolBatchBar([...visibleMemberKeys].map(key => JSON.parse(key)));
  $('pool-members').classList.toggle('is-mini-grid', displayMode === 'mini');
  if (rows.length) {
    $('pool-members').replaceChildren(...rows);
  } else {
    const hasFilter = Boolean(
      ($('pool-member-search')?.value || '').trim()
      || ($('member-billing-filter')?.value && $('member-billing-filter').value !== 'all')
      || ($('quota-filter')?.value && $('quota-filter').value !== 'all')
      || poolNav.tool !== '__all__'
      || poolNav.routeId !== '__all__'
      || poolNav.family !== '__all__',
    );
    const emptyActions = [];
    if (hasFilter) {
      emptyActions.push(plainButton('Filtreleri temizle', () => {
        if ($('pool-member-search')) $('pool-member-search').value = '';
        if ($('member-billing-filter')) $('member-billing-filter').value = 'all';
        if ($('quota-filter')) $('quota-filter').value = 'all';
        poolNav = { tool: '__all__', routeId: '__all__', family: '__all__' };
        renderPool();
      }));
    } else if (settings?.config?.routes?.length) {
      emptyActions.push(plainButton('Model kataloğuna git', () => {
        setPanel('catalog', true);
        $('catalog-area')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 'primary'));
    } else {
      emptyActions.push(plainButton('Ayarlar\'a git ve tara', () => {
        $('open-settings')?.click();
        $('scan-import')?.focus();
      }, 'primary'));
    }
    $('pool-members').replaceChildren(emptyState(
      hasFilter ? 'Filtreye uyan havuz modeli yok' : 'Bu havuzda henüz model yok',
      hasFilter
        ? 'Etkin arama, kota veya ödeme filtresini temizleyerek havuz modellerini yeniden görüntüleyebilirsiniz.'
        : 'Aşağıdaki Model kataloğundan seçtiğiniz modelleri havuza ekleyerek ajanların kullanımına açabilirsiniz.',
      emptyActions,
    ));
  }
  $('pool-members').scrollLeft = memberScroll;
  $('pool-members').scrollTop = memberTop;
  renderCatalog();
  renderHidden();
}

function renderPoolBatchBar(visibleItems) {
  const bar = $('pool-batch-bar');
  if (!bar) return;
  if (!visibleItems.length) {
    bar.hidden = true;
    bar.replaceChildren();
    return;
  }
  bar.hidden = false;
  const selectedCount = selectedPoolItems.size;
  const info = element('span', selectedCount ? `${selectedCount} model seçildi` : `${visibleItems.length} model`);
  const actions = element('div', null, 'actions');
  actions.append(button(selectedCount === visibleItems.length ? 'Seçimi temizle' : 'Tümünü seç', async () => {
    if (selectedCount === visibleItems.length) selectedPoolItems.clear();
    else visibleItems.forEach(([rId, mId]) => selectedPoolItems.add(JSON.stringify([rId, mId])));
    renderPool();
  }));

  if (selectedCount > 0) {
    const getTargets = () => [...selectedPoolItems].map(key => { const [routeId, modelId] = JSON.parse(key); return { routeId, modelId }; });
    const removeLabel = isAllGroup(selectedGroup)
      ? `Tüm havuzlardan çıkar (${selectedCount})`
      : `Havuzdan çıkar (${selectedCount})`;
    const removeSelected = confirmedButton(removeLabel, () => {
      const targets = getTargets();
      return {
        title: 'Havuzdan çıkar',
        message: isAllGroup(selectedGroup)
          ? `${targets.length} modeli tüm havuzlardan çıkarmak istiyor musunuz?`
          : `${targets.length} modeli "${groupLabel(selectedGroup)}" havuzundan çıkarmak istiyor musunuz?`,
        detail: confirmTargetsDetail(targets),
        confirmLabel: 'Çıkar',
        danger: true,
        targets,
      };
    }, async ({ targets }) => {
      for (const { routeId, modelId } of targets) {
        const r = settings.config.routes.find(item => item.id === routeId);
        const m = r?.models.find(item => item.id === modelId);
        if (m) m.memberships = isAllGroup(selectedGroup) ? [] : memberships(m).filter(item => item.group !== selectedGroup);
      }
      selectedPoolItems.clear();
      await saveModelsBatch(targets, false, `${targets.length} model havuzdan çıkarıldı.`);
    });
    removeSelected.classList.add('danger');

    const disableBtn = confirmedButton('Devre dışı bırak', () => {
      const targets = getTargets();
      return {
        title: 'Modelleri devre dışı bırak',
        message: `${targets.length} modeli devre dışı bırakmak istiyor musunuz?`,
        detail: confirmTargetsDetail(targets),
        confirmLabel: 'Devre dışı bırak',
        targets,
      };
    }, async ({ targets }) => {
      for (const { routeId, modelId } of targets) {
        const m = settings.config.routes.find(r => r.id === routeId)?.models.find(item => item.id === modelId);
        if (m) m.enabled = false;
      }
      selectedPoolItems.clear();
      await saveModelsBatch(targets, false, `${targets.length} model devre dışı bırakıldı.`);
    });

    const enableBtn = button('Etkinleştir', async () => {
      const targets = getTargets();
      for (const { routeId, modelId } of targets) {
        const r = settings.config.routes.find(item => item.id === routeId);
        const m = r?.models.find(item => item.id === modelId);
        if (r && m) { m.enabled = true; r.enabled = true; }
      }
      selectedPoolItems.clear();
      await saveModelsBatch(targets, true, `${targets.length} model etkinleştirildi.`);
    });

    const hideBtn = confirmedButton('Gizle', () => {
      const targets = getTargets();
      return {
        title: 'Modelleri gizle',
        message: `${targets.length} modeli gizlenenler listesine taşımak istiyor musunuz?`,
        detail: confirmTargetsDetail(targets),
        confirmLabel: 'Gizle',
        targets,
      };
    }, async ({ targets }) => {
      const filters = settings.config.modelFilters ||= [];
      for (const { routeId, modelId } of targets) {
        const r = settings.config.routes.find(item => item.id === routeId);
        const m = r?.models.find(item => item.id === modelId);
        const issue = modelIssueInfo(r, m || { id: modelId }, snapshot?.quotas?.[routeId], quotaErrors[routeId]);
        const reason = (issue.state === 'auth_error' || issue.state === 'subscription_error') ? 'auth_issue' : issue.isUnknown ? 'unknown_quota' : 'manual';
        const rule = { match: 'model', value: modelId, routeId, reason };
        if (!filters.some(item => item.match === rule.match && item.routeId === rule.routeId && item.value === rule.value)) filters.push(rule);
      }
      selectedPoolItems.clear();
      await savePreference('modelFilters');
      notice(`${targets.length} model gizlenenler listesine taşındı.`);
    });

    actions.append(enableBtn, disableBtn, hideBtn, removeSelected);
  }
  bar.replaceChildren(info, actions);
}

async function refreshCatalog(routeId) {
  if (poolDirty) { await runScanImport(routeId); return; }
  settings = await call('refresh_catalog', { routeId });
  baseConfig = structuredClone(settings.config);
  renderPool();
  if (!$('settings').hidden) renderSettings();
  await refresh();
  const countText = Number.isFinite(settings.totalModels) ? `${settings.totalModels} model ` : '';
  notice(`${routeId}: ${countText}senkronize edildi${settings.addedModels ? ` (+${settings.addedModels} yeni model)` : ''}.`);
}

function familyLabel(value) {
  return ({
    argon: 'Argon',
    hydrogen: 'Hydrogen',
    neon: 'Neon',
    sol: 'Sol',
    terra: 'Terra',
    astra: 'Astra',
    luna: 'Luna',
    opus: 'Opus',
    sonnet: 'Sonnet',
    haiku: 'Haiku',
    fable: 'Fable',
    gemini: 'Gemini',
    qwen: 'Qwen',
    glm: 'GLM',
    gpt: 'GPT',
    'gpt-oss': 'GPT OSS',
  })[value] || value;
}

function renderCatalog() {
  if (!settings) return;
  withStableView(() => renderCatalogBody());
}

function renderCatalogBody() {
  const scroll = $('pool-models').scrollTop;
  const routes = activeRoutesForDisplay();
  const includeDisabledModels = showDisabledRoutes || $('quota-filter')?.value === 'disabled';
  const billingFilter = $('billing-filter').value;
  const all = routes.flatMap(route =>
    route.models
      .filter(model =>
        (includeDisabledModels || model.enabled !== false)
        && !modelFiltered(settings.config.modelFilters, route.id, model.id)
        && entryMatchesQuotaFilter(route, model)
        && billingMatches(route, model, billingFilter),
      )
      .map(model => ({ route, model })),
  );

  const search = $('pool-search').value.trim().toLocaleLowerCase('tr');
  const searched = search
    ? all.filter(({ route, model }) => searchHaystack(route, model).includes(search))
    : all;

  const viewMode = $('catalog-view').value;
  let filtered = searched;
  let catalogHeaderMeta = '';

  if (viewMode === 'all') {
    $('route-nav').replaceChildren();
    $('catalog-status').replaceChildren();
    const accountCount = new Set(searched.map(({ route }) => route.id)).size;
    catalogHeaderMeta = `${accountCount} hesap · ${searched.length} model`;
  } else if (viewMode === 'email') {
    filtered = renderEmailHierarchyNav(
      $('route-nav'),
      searched,
      selectedEmail || '__all__',
      id => {
        selectedEmail = id;
        selectedFamily = '__all__';
        selectedCatalogItems.clear();
        rememberView();
        $('pool-models').scrollTop = 0;
        renderCatalog();
      },
      selectedFamily || '__all__',
      famId => {
        selectedFamily = famId;
        selectedCatalogItems.clear();
        rememberView();
        $('pool-models').scrollTop = 0;
        renderCatalog();
      },
    );
    $('catalog-status').replaceChildren();
    const accountCount = new Set(filtered.map(({ route }) => route.id)).size;
    catalogHeaderMeta = selectedEmail && selectedEmail !== '__all__'
      ? `${selectedEmail === '__no_email__' ? 'E-postasız / API' : selectedEmail} · ${filtered.length} model`
      : `Tüm hesaplar (${accountCount}) · ${filtered.length} model`;
  } else {
    const hierarchy = renderHierarchyNav($('route-nav'), searched, catalogNav, next => {
      catalogNav = next;
      selectedCatalogItems.clear();
      rememberView();
      $('pool-models').scrollTop = 0;
      renderCatalog();
    });
    filtered = hierarchy.filtered;
    const route = hierarchy.routeId !== '__all__' ? routes.find(r => r.id === hierarchy.routeId) : null;
    const accountCount = Math.max(0, hierarchy.subscriptions.length - 1);
    const selectedToolObj = hierarchy.tools.find(t => t.id === hierarchy.tool);
    if (route) {
      const subText = `${adapterLabels[route.adapter] || route.adapter} · ${cleanRouteLabel(route, routeEmail(route.id))}`;
      catalogHeaderMeta = `${subText} · ${filtered.length} model`;
    } else if (hierarchy.tool !== '__all__') {
      catalogHeaderMeta = `${selectedToolObj?.label || hierarchy.tool} · ${accountCount} hesap · ${filtered.length} model`;
    } else {
      catalogHeaderMeta = `Tüm abonelikler · ${accountCount} hesap · ${filtered.length} model`;
    }

    if (route && route.adapter !== 'codex' && !route.api && route.billing !== 'free' && !route.trustedSettings) {
      const status = element('div', null, 'actions');
      const label = element('label', null, 'trust-field'), check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = route.trustedSettings;
      check.addEventListener('change', () => { route.trustedSettings = check.checked; dirty(); });
      label.append(check, element('span', 'Yerel ayarları ve planı doğruladım'));
      status.append(label);
      $('catalog-status').replaceChildren(status);
    } else {
      $('catalog-status').replaceChildren();
    }
  }

  const catalogSort = $('catalog-sort').value;
  const entries = sortModels(filtered, catalogSort, catalogSort === 'family', sortContext(''));
  const visibleCatalogKeys = new Set(entries.map(({ route, model }) => JSON.stringify([route.id, model.id])));
  for (const key of [...selectedCatalogItems]) {
    if (!visibleCatalogKeys.has(key)) selectedCatalogItems.delete(key);
  }
  renderCatalogBatchBar(entries);

  $('pool-models').classList.toggle('is-mini-grid', displayMode === 'mini');
  $('pool-models').replaceChildren(...entries.map(({ route, model }, idx) => modelCard(route, model, null, {
    reorderList: entries,
    index: idx,
    scopeGroup: '',
    sortSelectId: 'catalog-sort',
    boardKey: 'catalog',
  })));
  if (!entries.length) {
    const noRoutes = !settings?.config?.routes?.length;
    const catActions = noRoutes
      ? [plainButton('Ayarlar\'a git ve tara', () => { $('open-settings')?.click(); $('scan-import')?.focus(); }, 'primary')]
      : [plainButton('Filtreleri temizle', () => {
        if ($('pool-search')) $('pool-search').value = '';
        if ($('billing-filter')) $('billing-filter').value = 'all';
        if ($('quota-filter')) $('quota-filter').value = 'all';
        catalogNav = { tool: '__all__', routeId: '__all__', family: '__all__' };
        renderPool();
      })];
    $('pool-models').append(emptyState(
      noRoutes ? 'Henüz taranmış model yok' : 'Arama veya filtreye uyan model yok',
      noRoutes
        ? 'Bilgisayarınızdaki kurulu AI CLI araçlarını tarayarak modellerinizi tek tıkla içeri aktarın.'
        : 'Kota, ödeme veya arama filtrelerini sıfırlayarak katalogdaki tüm modelleri görebilirsiniz.',
      catActions,
    ));
  }
  $('catalog-count').textContent = catalogHeaderMeta || `${entries.length} model`;
  $('pool-models').scrollTop = scroll;
}

function renderCatalogBatchBar(entries) {
  const bar = $('catalog-batch-bar');
  if (!bar) return;
  if (!entries.length) {
    bar.hidden = true;
    bar.replaceChildren();
    return;
  }
  bar.hidden = false;
  const selectedCount = selectedCatalogItems.size;
  const info = element('span', selectedCount ? `${selectedCount} model seçildi` : `${entries.length} model`);
  const actions = element('div', null, 'actions');
  actions.append(button(selectedCount === entries.length ? 'Seçimi temizle' : 'Tümünü seç', async () => {
    if (selectedCount === entries.length) selectedCatalogItems.clear();
    else entries.forEach(({ route, model }) => selectedCatalogItems.add(JSON.stringify([route.id, model.id])));
    renderCatalog();
  }));

  if (selectedCount > 0) {
    const targets = () => [...selectedCatalogItems].map(key => { const [routeId, modelId] = JSON.parse(key); return { routeId, modelId }; });
    const addSelected = plainButton(`Seçilenleri havuza ekle (${selectedCount})`, () => {
      openPoolPicker(null, null, targets());
    });
    addSelected.classList.add('primary');

    const disableSelected = confirmedButton('Devre dışı bırak', () => {
      const list = targets();
      return {
        title: 'Modelleri devre dışı bırak',
        message: `${list.length} modeli devre dışı bırakmak istiyor musunuz?`,
        detail: confirmTargetsDetail(list),
        confirmLabel: 'Devre dışı bırak',
        list,
      };
    }, async ({ list }) => {
      for (const { routeId, modelId } of list) {
        const m = settings.config.routes.find(r => r.id === routeId)?.models.find(item => item.id === modelId);
        if (m) m.enabled = false;
      }
      selectedCatalogItems.clear();
      await saveModelsBatch(list, false, `${list.length} model devre dışı bırakıldı.`);
    });

    const hideSelected = confirmedButton(`Gizle (${selectedCount})`, () => {
      const list = targets();
      return {
        title: 'Modelleri gizle',
        message: `${list.length} modeli katalogdan gizlemek istiyor musunuz?`,
        detail: confirmTargetsDetail(list),
        confirmLabel: 'Gizle',
        list,
      };
    }, async ({ list }) => {
      const filters = settings.config.modelFilters ||= [];
      for (const { routeId, modelId } of list) {
        const r = settings.config.routes.find(item => item.id === routeId);
        const m = r?.models.find(item => item.id === modelId);
        const issue = modelIssueInfo(r, m || { id: modelId }, snapshot?.quotas?.[routeId], quotaErrors[routeId]);
        const reason = (issue.state === 'auth_error' || issue.state === 'subscription_error') ? 'auth_issue' : issue.isUnknown ? 'unknown_quota' : 'manual';
        const rule = { match: 'model', value: modelId, routeId, reason };
        if (!filters.some(item => item.match === rule.match && item.routeId === rule.routeId && item.value === rule.value)) filters.push(rule);
      }
      selectedCatalogItems.clear();
      await savePreference('modelFilters');
      notice(`${list.length} model katalogdan gizlendi.`);
    });
    actions.append(addSelected, disableSelected, hideSelected);
  }
  bar.replaceChildren(info, actions);
}

function hiddenReasonCategory(route, model) {
  const filters = settings?.config?.modelFilters || [];
  if (isSettingsFiltered(filters, route.id, model.id)) return 'settings';
  const matching = filters.filter(rule => modelFiltered([rule], route.id, model.id));
  const explicitReason = matching.find(r => r.reason)?.reason;
  const issue = modelIssueInfo(route, model, snapshot?.quotas?.[route.id], quotaErrors[route.id]);
  if (['auth_error', 'subscription_error', 'billing_unconfirmed', 'connection_error'].includes(issue.state) || explicitReason === 'auth_issue') {
    return 'auth_issue';
  }
  if (issue.isUnknown || explicitReason === 'unknown_quota') {
    return 'unknown_quota';
  }
  return 'manual';
}

const hiddenReasonLabels = {
  auth_issue: 'Giriş / Abonelik sorunlu',
  unknown_quota: 'Kotası okunamayan',
  manual: 'Elle gizlenen',
  settings: 'Ayarlarda filtrelenen',
};

async function restoreHiddenTargets(targets, successMessage) {
  if (!targets.length) return;
  settings.config.modelFilters = unhideModels(settings.config.modelFilters, settings.config.routes, targets);
  selectedHiddenItems.clear();
  await savePreference('modelFilters');
  notice(successMessage || `${targets.length} model kataloga geri yüklendi.`);
}

function renderHidden() {
  if (!settings || !$('hidden-area')) return;
  const filters = settings.config.modelFilters || [];
  const allHidden = [];
  for (const route of activeRoutesForDisplay()) {
    for (const model of route.models) {
      if (modelFiltered(filters, route.id, model.id)) {
        allHidden.push({ route, model, reasonKey: hiddenReasonCategory(route, model) });
      }
    }
  }
  const viewMode = $('hidden-view')?.value || 'reason';
  const operationalHidden = allHidden.filter(item => item.reasonKey !== 'settings');
  const settingsHidden = allHidden.filter(item => item.reasonKey === 'settings');
  const scopedHidden = viewMode === 'settings' ? settingsHidden : operationalHidden;
  if ($('hidden-panel-count')) {
    $('hidden-panel-count').textContent = `${operationalHidden.length} model${settingsHidden.length ? ` (+${settingsHidden.length} ayar filtresi)` : ''}`;
  }

  const search = ($('hidden-search')?.value || '').trim().toLocaleLowerCase('tr');
  const searched = search
    ? scopedHidden.filter(({ route, model, reasonKey }) => `${searchHaystack(route, model)} ${hiddenReasonLabels[reasonKey] || ''}`.toLocaleLowerCase('tr').includes(search))
    : scopedHidden;

  let subFiltered = searched;
  if (viewMode === 'all') {
    $('hidden-nav').replaceChildren();
  } else if (viewMode === 'settings') {
    subFiltered = renderHierarchyNav($('hidden-nav'), searched, hiddenNav, next => {
      hiddenNav = next;
      selectedHiddenItems.clear();
      rememberView();
      renderHidden();
    }).filtered;
  } else {
    const reasonItems = ['auth_issue', 'unknown_quota', 'manual']
      .map(id => ({ id, label: hiddenReasonLabels[id], count: searched.filter(e => e.reasonKey === id).length }))
      .filter(g => g.count > 0);
    if (selectedHiddenReason !== '__all__' && !reasonItems.some(r => r.id === selectedHiddenReason)) {
      selectedHiddenReason = '__all__';
    }
    const reasonFiltered = selectedHiddenReason === '__all__'
      ? searched
      : searched.filter(e => e.reasonKey === selectedHiddenReason);
    const extraTopRow = reasonItems.length
      ? {
        label: 'Neden',
        items: [{ id: '__all__', label: 'Tümü', count: searched.length }, ...reasonItems],
        value: selectedHiddenReason,
        onSelect: val => {
          selectedHiddenReason = val;
          selectedHiddenItems.clear();
          rememberView();
          renderHidden();
        },
      }
      : null;

    if (viewMode === 'email') {
      subFiltered = renderEmailHierarchyNav(
        $('hidden-nav'),
        reasonFiltered,
        selectedHiddenSubgroup || '__all__',
        id => {
          selectedHiddenSubgroup = id;
          hiddenNav.family = '__all__';
          selectedHiddenItems.clear();
          rememberView();
          renderHidden();
        },
        hiddenNav.family,
        famId => {
          hiddenNav.family = famId;
          selectedHiddenItems.clear();
          rememberView();
          renderHidden();
        },
        extraTopRow,
      );
    } else {
      subFiltered = renderHierarchyNav($('hidden-nav'), reasonFiltered, hiddenNav, next => {
        hiddenNav = next;
        selectedHiddenItems.clear();
        rememberView();
        renderHidden();
      }, extraTopRow).filtered;
    }
  }

  const sorted = sortModels(subFiltered, $('hidden-sort')?.value || 'status', hiddenNav.family !== '__all__', sortContext(''));
  const visibleHiddenKeys = new Set(sorted.map(({ route, model }) => JSON.stringify([route.id, model.id])));
  for (const key of [...selectedHiddenItems]) {
    if (!visibleHiddenKeys.has(key)) selectedHiddenItems.delete(key);
  }

  // Hidden batch bar
  const bar = $('hidden-batch-bar');
  if (bar) {
    if (!scopedHidden.length) {
      bar.hidden = true;
      bar.replaceChildren();
    } else {
      bar.hidden = false;
      const selectedCount = selectedHiddenItems.size;
      const unknownTargets = scopedHidden.filter(e => e.reasonKey === 'unknown_quota').map(e => ({ routeId: e.route.id, modelId: e.model.id }));
      const authTargets = scopedHidden.filter(e => e.reasonKey === 'auth_issue').map(e => ({ routeId: e.route.id, modelId: e.model.id }));
      const info = element('span', selectedCount ? `${selectedCount} gizli model seçildi` : `${sorted.length} / ${scopedHidden.length} gizlenen model`);
      const actions = element('div', null, 'actions');

      if (sorted.length) {
        actions.append(button(selectedCount === sorted.length ? 'Seçimi temizle' : 'Tümünü seç', async () => {
          if (selectedCount === sorted.length) selectedHiddenItems.clear();
          else sorted.forEach(({ route, model }) => selectedHiddenItems.add(JSON.stringify([route.id, model.id])));
          renderHidden();
        }));
      }
      if (selectedCount > 0) {
        const restoreSelBtn = button(`Seçilenleri geri yükle (${selectedCount})`, async () => {
          const list = [...selectedHiddenItems].map(key => { const [routeId, modelId] = JSON.parse(key); return { routeId, modelId }; });
          await restoreHiddenTargets(list, `${list.length} model kataloga geri yüklendi.`);
        });
        restoreSelBtn.classList.add('primary');
        actions.append(restoreSelBtn);
      }
      if (unknownTargets.length > 0) {
        actions.append(button(`Kotası bilinmeyenleri geri yükle (${unknownTargets.length})`, async () => {
          await restoreHiddenTargets(unknownTargets, `Kotası bilinmeyen ${unknownTargets.length} model geri yüklendi.`);
        }));
      }
      if (authTargets.length > 0) {
        actions.append(button(`Giriş sorunluları geri yükle (${authTargets.length})`, async () => {
          await restoreHiddenTargets(authTargets, `Giriş/abonelik sorunlu ${authTargets.length} model geri yüklendi.`);
        }));
      }
      actions.append(button(`Tümünü geri yükle (${scopedHidden.length})`, async () => {
        const list = scopedHidden.map(e => ({ routeId: e.route.id, modelId: e.model.id }));
        await restoreHiddenTargets(list, viewMode === 'settings' ? 'Ayarlarda filtrelenen tüm modeller geri yüklendi.' : 'Tüm gizlenen modeller geri yüklendi.');
      }));
      bar.replaceChildren(info, actions);
    }
  }

  $('hidden-models').classList.toggle('is-mini-grid', displayMode === 'mini');
  if (sorted.length) {
    $('hidden-models').replaceChildren(...sorted.map(({ route, model }) => modelCard(route, model, null, { hiddenView: true, reasonKey: hiddenReasonCategory(route, model), boardKey: 'hidden' })));
  } else {
    const hiddenActions = scopedHidden.length
      ? [plainButton('Filtreyi temizle', () => {
        if ($('hidden-search')) $('hidden-search').value = '';
        hiddenNav = { tool: '__all__', routeId: '__all__', family: '__all__' };
        renderHidden();
      })]
      : [];
    $('hidden-models').replaceChildren(emptyState(
      scopedHidden.length ? 'Bu alt filtrede gizlenen model yok' : viewMode === 'settings' ? 'Ayarlarda filtrelenen model yok' : 'Gizlenen model yok',
      scopedHidden.length
        ? 'Gizlenenler aramasını veya alt filtreleri temizleyerek tüm gizli modelleri görebilirsiniz.'
        : 'Model kartlarındaki "Gizle" düğmesiyle sorunlu veya kullanmadığınız modelleri buraya taşıyabilirsiniz.',
      hiddenActions,
    ));
  }
}

// New catalog models keep a "Yeni" label until the owner has seen them: once a card is shown,
// the server flag is cleared and the label stays for the rest of this page session.
const seenNewModels = new Set();
let newModelAckTimer = null;
function catalogStateBadges(route, model) {
  const key = JSON.stringify([route.id, model.id]);
  const badges = [];
  if (model.isNew || seenNewModels.has(key)) {
    badges.push(element('span', 'Yeni', 'badge new-model'));
    if (model.isNew && !seenNewModels.has(key)) {
      seenNewModels.add(key);
      scheduleNewModelAck();
    }
  }
  if (model.catalogAvailable === false) {
    const gone = element('span', 'Kullanılamıyor', 'badge warn');
    gone.title = 'CLI bu modeli artık listelemiyor; kayıt ve havuz üyelikleri korunuyor.';
    badges.push(gone);
  }
  return badges;
}
function scheduleNewModelAck() {
  if (newModelAckTimer) return;
  newModelAckTimer = setTimeout(() => {
    newModelAckTimer = null;
    if (document.hidden || busy || serviceStopped) return;
    void (async () => {
      try {
        const before = structuredClone(baseConfig || settings?.config || {});
        const res = await call('acknowledge_new_models', {});
        if (!res?.config) return;
        const draft = poolDirty && settings?.config ? structuredClone(settings.config) : null;
        settings = { ...res, config: draft ? mergeScanDraft(res.config, before, draft) : res.config };
        baseConfig = structuredClone(res.config);
        poolDirty = Boolean(draft && JSON.stringify(settings.config) !== JSON.stringify(res.config));
        updateSave();
      } catch { /* the label returns on the next view and is acknowledged then */ }
    })();
  }, 4000);
}

function modelCard(route, model, member, options = {}) {
  const { hiddenView = false, reasonKey = '', reorderList = null, index = -1, scopeGroup = '', sortSelectId = '', boardKey = '' } = options;
  const row = element('div', null, `model-card ${member ? 'membership-row' : hiddenView ? 'hidden-row' : 'catalog-row'}`);
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', `${model.id} · ${route.id}`);
  row.dataset.routeId = route.id;
  row.dataset.modelId = model.id;

  const effectiveBoard = boardKey || (hiddenView ? 'hidden' : member ? 'pool' : 'catalog');
  const cardKey = JSON.stringify([effectiveBoard, route.id, model.id]);
  row.dataset.viewKey = cardKey;
  const isMiniExpanded = displayMode === 'mini' && expandedMiniCards.has(cardKey);
  const renderAsMini = displayMode === 'mini' && !isMiniExpanded;
  if (displayMode === 'mini') {
    if (isMiniExpanded) {
      row.classList.add('is-mini-expanded');
    }
    row.addEventListener('dblclick', event => {
      if (event.target.closest('button, input, select, a, summary')) return;
      if (expandedMiniCards.has(cardKey)) expandedMiniCards.delete(cardKey);
      else expandedMiniCards.add(cardKey);
      if (hiddenView) renderHidden();
      else if (member) renderPool();
      else renderCatalog();
    });
  }

  const q = snapshot?.quotas?.[route.id];
  const issue = modelIssueInfo(route, model, q, quotaErrors[route.id] || '');
  if (issue.isDisabled) row.classList.add('is-disabled');
  else if (issue.isError) row.classList.add('is-issue-error');
  else if (issue.isUnknown) row.classList.add('is-issue-unknown');

  const key = JSON.stringify([route.id, model.id]);
  const selectSet = hiddenView ? selectedHiddenItems : member ? selectedPoolItems : selectedCatalogItems;
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.className = 'model-select';
  check.checked = selectSet.has(key);
  check.setAttribute('aria-label', `${model.id} · ${route.id} seç`);
  check.addEventListener('change', () => {
    if (check.checked) selectSet.add(key);
    else selectSet.delete(key);
    row.classList.toggle('is-selected', check.checked);
    if (hiddenView) renderHidden();
    else if (member) renderPool();
    else renderCatalog();
  });
  row.classList.toggle('is-selected', check.checked);

  const displayTitle = cleanModelDisplayName(model.id, model.alias);
  const info = element('div', null, 'model-info');
  const titleRow = element('div', null, 'model-title-row');
  const strongTitle = element('strong', displayTitle);
  strongTitle.title = model.id;
  titleRow.append(check, adapterIcon(route.adapter, model.id), strongTitle);

  let orderControls = null;
  if (!hiddenView && reorderList && reorderList.length > 1) {
    orderControls = element('div', null, 'order-controls');
    const handle = element('span', '⋮⋮', 'drag-handle');
    handle.setAttribute('aria-hidden', 'true');
    handle.title = 'Kartı sürükleyip bırakarak sırala';
    handle.addEventListener('pointerdown', () => { row.draggable = true; });
    handle.addEventListener('pointerup', () => { row.draggable = false; });

    const upBtn = button('↑', async () => { await moveEntryOrder(reorderList, index, index - 1, scopeGroup, sortSelectId); });
    upBtn.className = 'order-btn';
    upBtn.disabled = busy || index <= 0;
    upBtn.dataset.locked = String(index <= 0);
    upBtn.setAttribute('aria-label', `${model.id} modelini yukarı taşı`);
    upBtn.title = 'Yukarı taşı (özel sıra)';

    const downBtn = button('↓', async () => { await moveEntryOrder(reorderList, index, index + 1, scopeGroup, sortSelectId); });
    downBtn.className = 'order-btn';
    downBtn.disabled = busy || index >= reorderList.length - 1;
    downBtn.dataset.locked = String(index >= reorderList.length - 1);
    downBtn.setAttribute('aria-label', `${model.id} modelini aşağı taşı`);
    downBtn.title = 'Aşağı taşı (özel sıra)';

    orderControls.append(handle, upBtn, downBtn);
    titleRow.append(orderControls);

    row.addEventListener('dragstart', event => {
      if (!row.draggable) { event.preventDefault(); return; }
      dragPayload = { boardKey, index, routeId: route.id, modelId: model.id };
      row.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', `${route.id}/${model.id}`);
      }
    });
    row.addEventListener('dragover', event => {
      if (!dragPayload || dragPayload.boardKey !== boardKey || dragPayload.index === index) return;
      event.preventDefault();
      row.classList.add('drag-over');
    });
    row.addEventListener('dragleave', () => { row.classList.remove('drag-over'); });
    row.addEventListener('drop', event => {
      event.preventDefault();
      row.classList.remove('drag-over');
      if (!dragPayload || dragPayload.boardKey !== boardKey || dragPayload.index === index) return;
      const fromIndex = dragPayload.index;
      dragPayload = null;
      void action(() => moveEntryOrder(reorderList, fromIndex, index, scopeGroup, sortSelectId));
    });
    row.addEventListener('dragend', () => {
      row.draggable = false;
      row.classList.remove('is-dragging');
      document.querySelectorAll('.model-card.drag-over').forEach(el => el.classList.remove('drag-over'));
      dragPayload = null;
    });
  }

  const email = routeEmail(route.id);
  const subLabel = cleanRouteLabel(route, email);

  if (renderAsMini) {
    row.classList.add('is-mini');
    row.title = `Ayrıntılı görünüm için çift tıklayın · ${model.id} · ${adapterLabels[route.adapter] || route.adapter} · ${subLabel}`;
    const miniTop = element('div', null, 'mini-row-top');
    const modelName = element('strong', displayTitle, 'mini-model-name');
    modelName.title = model.id;
    const toolWrap = element('span', null, 'mini-tool-wrap');
    toolWrap.append(
      adapterIcon(route.adapter, model.id),
      element('span', adapterLabels[route.adapter] || route.adapter, 'mini-tool-tag'),
    );
    miniTop.append(check, modelName, toolWrap, ...catalogStateBadges(route, model));
    if (orderControls) miniTop.append(orderControls);

    const miniBottom = element('div', null, 'mini-row-bottom');
    const mailSpan = element('span', subLabel, 'mini-email');
    mailSpan.title = subLabel;
    if (email || route.label) mailSpan.dataset.noI18n = '';
    const quotaWrap = compactQuotaPills(q, model.id, quotaErrors[route.id] || '', issue, model.billing ?? route.billing);
    const miniActions = element('div', null, 'mini-actions');

    const link = plainButton('', async () => { if (link.dataset.taskId) await openTask(link.dataset.taskId); });
    link.className = 'model-call mini-call-dot';
    link.hidden = true;
    const task = snapshot?.tasks.find(task => task.routeId === route.id && task.modelId === model.id);
    applyModelTestBadge(link, row, task, probingModels.has(probeKey(route.id, model.id)));

    const testMini = plainButton('Test', () => probeModelCard(route, model, row, testMini, link));
    testMini.className = 'mini-btn mini-test-btn';
    testMini.disabled = probingModels.has(probeKey(route.id, model.id));
    testMini.title = 'Sadece bu modeli test et (diğer kontroller kilitlenmez)';
    testMini.setAttribute('aria-label', `${model.id} modelini test et`);

    miniActions.append(link, testMini);
    miniBottom.append(mailSpan, quotaWrap, miniActions);
    row.append(miniTop, miniBottom);
    return row;
  }

  const accountStack = element('div', null, 'model-account-stack');
  const emailRow = element('div', null, 'model-account-row');
  const accountLabel = element('span', subLabel, email || route.label ? 'model-email-badge' : 'badge subtle');
  accountLabel.title = subLabel;
  if (email || route.label) accountLabel.dataset.noI18n = '';
  emailRow.append(accountLabel);
  const accountRow = element('div', null, 'model-account-row');
  accountRow.append(
    element('span', `${adapterLabels[route.adapter] || route.adapter}${route.api ? ' · API' : ''}`, 'model-provider-tag'),
    element('span', billingLabels[model.billing || route.billing] || route.billing, 'badge subtle'),
    element('span', capabilityLabel(route, model), 'badge subtle capability-badge'),
  );
  accountStack.append(emailRow, accountRow);

  const statusRow = element('div', null, 'model-status-row');
  if (issue.isError) {
    statusRow.append(element('span', `! ${issue.badge}`, 'badge error'));
  } else if (issue.isUnknown) {
    statusRow.append(element('span', `? ${issue.badge}`, 'badge warn'));
  } else if (issue.isDisabled) {
    statusRow.append(element('span', `○ ${issue.badge}`, 'badge subtle'));
  }
  if (hiddenView && reasonKey) {
    statusRow.append(element('span', hiddenReasonLabels[reasonKey] || reasonKey, 'badge subtle'));
  }
  statusRow.append(...catalogStateBadges(route, model));

  info.title = `${isMiniExpanded ? 'Mini görünüme dönmek için çift tıklayın · ' : ''}${model.id} · ${adapterLabels[route.adapter] || route.adapter} · ${subLabel}`;
  info.append(titleRow, accountStack);
  if (statusRow.children.length) info.append(statusRow);

  if (model.enabled === false || !route.enabled) {
    const state = element('div', null, 'model-connection');
    const enable = button('Etkinleştir', async () => {
      if (!activeBillings.has(baseConfig.routes.find(item => item.id === route.id)?.billing)) {
        routeSettings(route);
        notice('Önce bağlantının ödeme / plan türünü doğrulayın.');
        return;
      }
      model.enabled = true;
      route.enabled = true;
      await saveModel(route.id, model.id, true, `${model.id} etkinleştirildi.`);
    });
    enable.setAttribute('aria-label', `${model.id} · ${route.id} modelini etkinleştir`);
    enable.title = 'Bu modeli ve bağlı olduğu bağlantıyı etkinleştir';
    state.append(element('small', route.enabled ? 'Model kapalı' : 'Bağlantı kapalı', 'version-unknown'), enable);
    info.append(state);
  }

  info.append(loginNotice(route, true));
  if (!/\d/.test(model.id)) info.append(element('small', 'Sağlayıcı sürüm bildirmedi', 'version-unknown'));

  const footer = element('div', null, 'model-footer');
  if (hiddenView) {
    const groups = memberships(model);
    footer.append(element('small', groups.length ? `Havuz: ${groups.map(item => groupLabel(item.group)).join(' · ')}` : 'Gizlenen model', 'model-memberships'));
    const actions = element('div', null, 'model-actions');
    const restoreBtn = button('Geri yükle', async () => {
      await restoreHiddenTargets([{ routeId: route.id, modelId: model.id }], `${model.id} (${route.id}) geri yüklendi.`);
    });
    restoreBtn.classList.add('primary');
    actions.append(restoreBtn);
    footer.append(actions);
  } else if (member && isAllGroup(member.group)) {
    const groups = memberships(model);
    footer.append(element('small', groups.map(item => groupLabel(item.group)).join(' · '), 'model-memberships'));
    const actions = element('div', null, 'model-actions');
    const addAnother = plainButton('Ekle', () => openPoolPicker(route, model));
    addAnother.classList.add('add-model');
    addAnother.title = 'Başka bir havuz kategorisine de ekle';
    const removeAll = confirmedButton('Havuzdan çıkar', {
      title: 'Havuzdan çıkar',
      message: `"${model.id}" modelini tüm havuzlardan çıkarmak istiyor musunuz?`,
      detail: `${adapterLabels[route.adapter] || route.adapter} · ${subLabel}`,
      confirmLabel: 'Havuzdan çıkar',
      danger: true,
    }, async () => {
      model.memberships = [];
      await saveModel(route.id, model.id, false, `${model.id} tüm havuzlardan çıkarıldı.`);
    });
    actions.append(removeAll, addAnother);
    footer.append(actions);
  } else if (member) {
    const memberGroup = member.group;
    const effort = settingField('Varsayılan efor', member.effort || '', value => void action(async () => {
      model.memberships = memberships(model);
      const item = model.memberships.find(item => item.group === memberGroup);
      if (!item) return;
      if (value) item.effort = value;
      else delete item.effort;
      await saveModel(route.id, model.id);
    }), ['', ...model.efforts], false);
    effort.querySelector('select').setAttribute('aria-label', `${model.id} · ${route.id} efor`);
    const remove = confirmedButton('Çıkar', {
      title: 'Havuzdan çıkar',
      message: `"${model.id}" modelini "${groupLabel(selectedGroup)}" havuzundan çıkarmak istiyor musunuz?`,
      detail: `${adapterLabels[route.adapter] || route.adapter} · ${subLabel}`,
      confirmLabel: 'Çıkar',
      danger: true,
    }, async () => {
      model.memberships = memberships(model).filter(item => item.group !== selectedGroup);
      await saveModel(route.id, model.id);
    });
    remove.setAttribute('aria-label', `${model.id} · ${route.id} modelini ${groupLabel(selectedGroup)} havuzundan çıkar`);
    footer.append(effort, remove);
  } else {
    const groups = memberships(model);
    footer.append(element('small', groups.length ? groups.map(item => groupLabel(item.group)).join(' · ') : 'Henüz bir havuzda değil', 'model-memberships'));
    const actions = element('div', null, 'model-actions');
    const hide = plainButton('Gizle', () => openFilters(route, model));
    hide.setAttribute('aria-label', `${model.id} için filtre ekle`);
    const add = plainButton('Ekle', () => openPoolPicker(route, model));
    add.classList.add('add-model');
    add.dataset.modelId = model.id;
    add.dataset.routeId = route.id;
    add.setAttribute('aria-label', `${model.id} modelini havuza ekle`);
    actions.append(hide, add);
    footer.append(actions);
  }

  const controls = element('div', null, 'model-test-controls');
  const link = plainButton('', async () => { if (link.dataset.taskId) await openTask(link.dataset.taskId); });
  link.className = 'model-call';
  link.hidden = true;

  const test = plainButton('Test et', () => probeModelCard(route, model, row, test, link));
  test.disabled = probingModels.has(probeKey(route.id, model.id));
  test.setAttribute('aria-label', `${model.id} · ${route.id} modelini test et`);
  test.title = 'Sadece bu modeli test eder; diğer kontroller kilitlenmez.';

  const toggleEnabled = button(model.enabled === false ? 'Etkinleştir' : 'Devre dışı bırak', async () => {
    if (model.enabled === false) {
      if (!activeBillings.has(baseConfig.routes.find(item => item.id === route.id)?.billing)) {
        routeSettings(route);
        notice('Önce bağlantının ödeme / plan türünü doğrulayın.');
        return;
      }
      model.enabled = true;
      route.enabled = true;
      await saveModel(route.id, model.id, true, `${model.id} etkinleştirildi.`);
    } else {
      model.enabled = false;
      await saveModel(route.id, model.id, false, `${model.id} devre dışı bırakıldı.`);
    }
  });
  toggleEnabled.setAttribute('aria-label', `${model.id} · ${route.id} modelini ${model.enabled === false ? 'etkinleştir' : 'devre dışı bırak'}`);

  controls.append(test, toggleEnabled, link);

  row.append(info, quotaCell(route, model), footer, controls);
  const task = snapshot?.tasks.find(task => task.routeId === route.id && task.modelId === model.id);
  applyModelTestBadge(link, row, task, probingModels.has(probeKey(route.id, model.id)));
  return row;
}

function openFilters(route, model) {
  if (!settings?.config) return;
  const filters = settings.config.modelFilters ||= [];
  $('filter-actions').replaceChildren();
  if (route && model) {
    $('filter-heading').textContent = model.id;
    const issue = modelIssueInfo(route, model, snapshot?.quotas?.[route.id], quotaErrors[route.id] || '');
    const reason = (issue.state === 'auth_error' || issue.state === 'subscription_error') ? 'auth_issue' : issue.isUnknown ? 'unknown_quota' : 'manual';
    const rules = [
      ['Bu bağlantıda gizle', { match: 'model', value: model.id, routeId: route.id, reason }],
      ['Bu modeli her yerde gizle', { match: 'model', value: modelIdentity(model.id), reason }],
      [`${familyLabel(modelFamily(model.id))} ailesini gizle`, { match: 'family', value: modelFamily(model.id), reason }],
    ];
    for (const [label, rule] of rules) {
      $('filter-actions').append(button(label, async () => {
        if (!filters.some(item => item.match === rule.match && item.routeId === rule.routeId && item.value === rule.value)) {
          filters.push(rule);
          await savePreference('modelFilters');
        }
        renderPool();
        openFilters();
      }));
    }
  } else {
    $('filter-heading').textContent = 'Gizlenen modeller';
  }
  $('filter-list').replaceChildren(...filters.map((rule, index) => {
    const r = rule.routeId ? settings.config.routes.find(item => item.id === rule.routeId) : null;
    const routeText = r ? `${adapterLabels[r.adapter] || r.adapter} · ${cleanRouteLabel(r, routeEmail(r.id))}` : (rule.routeId || 'Tüm bağlantılar');
    const row = element('div', null, 'filter-row');
    row.append(
      element('span', `${rule.match === 'family' ? `${familyLabel(rule.value)} ailesi` : rule.value} · ${routeText}`),
      button('Göster', async () => {
        filters.splice(index, 1);
        await savePreference('modelFilters');
        renderPool();
        openFilters();
      }),
    );
    return row;
  }));
  if (!filters.length) {
    $('filter-list').append(element('p', 'Gizlenen model yok. Model kartındaki Gizle düğmesiyle filtre ekleyin.', 'hint'));
  }
  if (!$('model-filter-dialog').open) $('model-filter-dialog').showModal();
  else $('close-filters').focus();
}

$('open-filters').addEventListener('click', () => openFilters());
$('close-filters').addEventListener('click', () => $('model-filter-dialog').close());
$('model-filter-dialog').addEventListener('close', () => $('open-filters').focus());

function renderCategoryEditor() {
  if (!settings?.config) return;
  settings.config.categories ||= structuredClone(categoriesOf(settings.config));
  const cats = categoriesOf(settings.config);
  const memberCounts = Object.fromEntries(cats.map(cat => [cat.id, 0]));
  for (const route of settings.config.routes || []) {
    for (const model of route.models || []) {
      for (const m of memberships(model)) {
        if (m.group in memberCounts) memberCounts[m.group] += 1;
      }
    }
  }
  const stamp = JSON.stringify({ cats, memberCounts });
  if (stamp === categoryEditorStamp) return;
  categoryEditorStamp = stamp;

  if ($('category-presets')) {
    $('category-presets').replaceChildren(
      element('small', 'Hızlı ekle:'),
      ...categoryPresetDefs.map(preset => {
        const exists = cats.some(c => c.name.toLocaleLowerCase('tr') === preset.name.toLocaleLowerCase('tr'));
        const btn = button(`+ ${preset.name}`, async () => {
          settings.config.categories ||= structuredClone(categoriesOf(settings.config));
          if (settings.config.categories.some(c => c.name.toLocaleLowerCase('tr') === preset.name.toLocaleLowerCase('tr'))) return;
          settings.config.categories.push({ id: `category-${preset.id}-${crypto.randomUUID().slice(0, 6)}`, name: preset.name });
          await savePreference('categories');
          notice(`${preset.name} kategorisi eklendi.`);
        });
        btn.disabled = busy || exists;
        btn.dataset.locked = String(exists);
        return btn;
      }),
    );
  }

  $('category-list').replaceChildren(...cats.map((category, idx) => {
    const row = element('div', null, 'actions category-row');
    const countBadge = element('span', `${memberCounts[category.id] || 0} model`, 'badge subtle');
    const name = document.createElement('input');
    name.value = category.name;
    name.maxLength = 100;
    name.setAttribute('aria-label', `${category.id} kategori adı`);

    const up = button('↑', async () => {
      const list = settings.config.categories;
      [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
      await savePreference('categories');
    });
    up.disabled = busy || idx === 0;
    up.dataset.locked = String(idx === 0);
    up.setAttribute('aria-label', `${category.name} kategorisini yukarı taşı`);

    const down = button('↓', async () => {
      const list = settings.config.categories;
      [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
      await savePreference('categories');
    });
    down.disabled = busy || idx === cats.length - 1;
    down.dataset.locked = String(idx === cats.length - 1);
    down.setAttribute('aria-label', `${category.name} kategorisini aşağı taşı`);

    row.append(
      name,
      countBadge,
      up,
      down,
      button('Adı kaydet', async () => {
        if (!name.value.trim()) throw new Error('Kategori adı gerekli.');
        category.name = name.value.trim();
        await savePreference('categories');
      }),
      button('Kategoriyi kaldır', async () => {
        const before = structuredClone(baseConfig), draft = structuredClone(settings.config);
        removeCategory(draft, category.id);
        const config = structuredClone(before);
        removeCategory(config, category.id);
        const saved = await call('save', { ...settings, config });
        settings = { ...saved, config: mergeScanDraft(saved.config, before, draft) };
        baseConfig = structuredClone(saved.config);
        poolDirty = JSON.stringify(settings.config) !== JSON.stringify(saved.config);
        renderPool();
        await refresh();
        notice('Kategori kaldırıldı; modeller katalogda korunur.');
      }),
    );
    return row;
  }));
}

$('open-category-dialog')?.addEventListener('click', () => {
  if (!settings?.config) return;
  renderCategoryEditor();
  if (!$('category-dialog').open) $('category-dialog').showModal();
  $('category-name')?.focus();
});
$('close-category-dialog')?.addEventListener('click', () => $('category-dialog').close());
$('category-dialog')?.addEventListener('close', () => $('open-category-dialog')?.focus());
$('add-category').addEventListener('click', () => void action(async () => {
  if (!settings?.config) return;
  const name = $('category-name').value.trim();
  if (!name) throw new Error('Kategori adı gerekli.');
  settings.config.categories ||= structuredClone(categoriesOf(settings.config));
  settings.config.categories.push({ id: 'category-' + crypto.randomUUID(), name });
  await savePreference('categories');
  $('category-name').value = '';
  notice('Kategori eklendi.');
}));

async function savePreference(key) {
  dirty();
  const before = structuredClone(baseConfig), draft = structuredClone(settings.config);
  const config = preferenceSaveConfig(before, draft, key);
  const saved = await call('save', { ...settings, config });
  settings = { ...saved, config: mergeScanDraft(saved.config, before, draft) };
  poolDirty = JSON.stringify(settings.config) !== JSON.stringify(saved.config);
  updateSave();
  renderPool();
  if (!$('settings').hidden) renderSettings();
  await refresh();
}

function routeSettings(route) {
  selectedSettingsTool = route.adapter;
  selectedSettingsRoute.set(route.adapter, route.id);
  rememberView();
  switchPage('settings');
}

function loginNotice(route, compact = false) {
  const q = snapshot?.quotas?.[route.id], box = element('div', null, `login-notice${compact ? ' model-connection' : ''}`);
  const native = !route.api && !['custom', 'lmstudio', 'ollama', 'omniroute'].includes(route.adapter);
  const email = routeEmail(route.id);
  const qwenVerified = route.adapter === 'qwen' && q?.auth === 'verified';
  const activeSession = Boolean(q && (q.status === 'available' || q.status === 'rate_limited' || q.windows?.length > 0)) || Boolean(email && q?.status !== 'auth_required');
  const unverified = !activeSession && (!q || ['auth_required', 'error'].includes(q.status) || q.auth === 'unknown' || (q.status === 'unknown' && q.auth !== 'verified'));
  const nativeAccountProfile = native && route.runtime !== 'wsl' && accountAdapters.has(route.adapter);
  const triggerLogin = () => nativeAccountProfile ? switchAccount(route.id) : action(async () => { const result = await call('login', { routeId: route.id }); notice(result.message); });
  if (qwenVerified) {
    box.append(element('span', q.note || 'Qwen API anahtarı doğrulandı · kota yüzdesi sağlayıcıdan alınamıyor'));
    box.append(button('Hesabı değiştir', triggerLogin));
    const check = button(compact ? '↻' : 'Kontrol et', async () => { await refreshQuotas(route.id); await refresh(); renderPool(); });
    check.setAttribute('aria-label', `${route.id} bağlantısını ve kota durumunu kontrol et`);
    check.title = 'Bağlantıyı ve kota durumunu kontrol et';
    box.append(check);
    return box;
  }
  if (!unverified && !(route.adapter !== 'codex' && !route.api && !route.trustedSettings)) {
    if (!compact && native) {
      box.append(element('span', `Oturum açık${email ? `: ${email}` : ''}`, 'badge ok'));
      box.append(button('Hesabı değiştir / Yeniden giriş yap', triggerLogin));
      const check = button('Kotayı kontrol et', async () => { await refreshQuotas(route.id); await refresh(); renderPool(); if (!$('settings').hidden) renderSettings(); });
      box.append(check);
    }
    return box;
  }
  const configured = q?.auth === 'credentials_present' || Boolean(email);
  const statusLine = q?.status === 'auth_required' ? 'Giriş gerekli'
    : q?.status === 'available' && q?.note ? q.note
    : configured ? 'Kimlik bilgisi kayıtlı' : 'Oturum doğrulanmadı';
  box.append(element('span', statusLine));
  const actionGroup = element('span', null, 'model-connection-actions');
  if (native) actionGroup.append(button(configured ? 'Yeniden giriş yap' : 'Giriş yap', triggerLogin));
  if (route.api || (route.adapter !== 'codex' && !route.trustedSettings)) actionGroup.append(button('Ayarlar', async () => routeSettings(route)));
  const check = button(compact ? '↻' : 'Kontrol et', async () => { await refreshQuotas(route.id); await refresh(); renderPool(); if (!$('settings').hidden) renderSettings(); });
  check.setAttribute('aria-label', `${route.id} giriş durumunu kontrol et`);
  check.title = 'Giriş durumunu kontrol et';
  actionGroup.append(check);
  box.append(actionGroup);
  return box;
}

function openPoolPicker(route, model, batchTargets = null) {
  if (batchTargets && batchTargets.length) {
    pendingPoolBatch = batchTargets;
    pendingPoolModel = null;
    $('add-pool-model').textContent = `${batchTargets.length} seçili model`;
    const batchEfforts = [...new Set(batchTargets.flatMap(({ routeId, modelId }) => {
      const r = settings.config.routes.find(item => item.id === routeId);
      return r?.models.find(item => item.id === modelId)?.efforts || [];
    }))];
    const effortChoices = batchEfforts.length ? batchEfforts : ['low', 'medium', 'high'];
    $('add-pool-effort').replaceChildren(new Option('Mevcut eforu koru', 'preserve'), new Option('CLI varsayılanı', ''), ...effortChoices.map(effort => new Option(effortLabel(effort), effort)));
    $('add-pool-targets').replaceChildren(...poolGroups().map(group => plainButton(groupLabel(group), async () => {
      const effortVal = $('add-pool-effort').value;
      const targets = [...(pendingPoolBatch || [])];
      $('add-pool-dialog').close();
      if (!targets.length) return;
      const confirmed = await askConfirm({
        title: 'Havuza ekle',
        message: `${targets.length} modeli "${groupLabel(group)}" havuzuna eklemek istiyor musunuz?`,
        detail: confirmTargetsDetail(targets),
        confirmLabel: 'Havuza ekle',
      });
      if (!confirmed) return;
      await action(async () => {
        // Validate every target before mutating any in-memory model/route.
        const resolved = [];
        for (const { routeId, modelId } of targets) {
          const targetRoute = settings.config.routes.find(item => item.id === routeId);
          const targetModel = targetRoute?.models.find(item => item.id === modelId);
          if (!targetModel) continue;
          if (!activeBillings.has(targetRoute.billing)) throw new Error(`${targetRoute.id}: Bağlantı ayarlarından bu aracın plan türünü doğrulayın.`);
          resolved.push({ targetRoute, targetModel });
        }
        for (const { targetRoute, targetModel } of resolved) {
          const member = memberships(targetModel).find(item => item.group === group);
          const eff = effortVal === 'preserve' ? (member?.effort || '') : (targetModel.efforts?.includes(effortVal) ? effortVal : '');
          addMembership(targetModel, group, eff);
          targetModel.enabled = true;
          targetRoute.enabled = true;
        }
        selectedCatalogItems.clear();
        await saveModelsBatch(targets, true, `${resolved.length} model ${groupLabel(group)} havuzuna eklendi.`);
      });
    })));
    $('add-pool-dialog').showModal();
    return;
  }
  pendingPoolBatch = null;
  pendingPoolModel = { routeId: route.id, modelId: model.id };
  $('add-pool-model').textContent = model.id;
  $('add-pool-effort').replaceChildren(...(memberships(model).length ? [new Option('Mevcut eforu koru', 'preserve')] : []), new Option('CLI varsayılanı', ''), ...model.efforts.map(effort => new Option(effortLabel(effort), effort)));
  $('add-pool-targets').replaceChildren(...poolGroups().map(group => {
    const existing = memberships(model).find(member => member.group === group);
    return plainButton(`${groupLabel(group)}${existing ? ' · ekli' : ''}`, async () => {
      const ref = pendingPoolModel ? { ...pendingPoolModel } : null;
      const effortVal = $('add-pool-effort').value;
      const targetRoute = settings.config.routes.find(item => item.id === ref?.routeId);
      const targetModel = targetRoute?.models.find(item => item.id === ref?.modelId);
      if (!targetModel) throw new Error('Model kataloğu değişti. Modeli yeniden seçin.');
      if (!activeBillings.has(targetRoute.billing)) throw new Error('Bağlantı ayarlarından bu aracın plan türünü doğrulayın.');
      $('add-pool-dialog').close();
      const confirmed = await askConfirm({
        title: 'Havuza ekle',
        message: `"${targetModel.id}" modelini "${groupLabel(group)}" havuzuna eklemek istiyor musunuz?`,
        detail: `${adapterLabels[targetRoute.adapter] || targetRoute.adapter} · ${cleanRouteLabel(targetRoute, routeEmail(targetRoute.id))}`,
        confirmLabel: 'Havuza ekle',
      });
      if (!confirmed) return;
      await action(async () => {
        const liveRoute = settings.config.routes.find(item => item.id === ref.routeId);
        const liveModel = liveRoute?.models.find(item => item.id === ref.modelId);
        if (!liveModel) throw new Error('Model kataloğu değişti. Modeli yeniden seçin.');
        const member = memberships(liveModel).find(item => item.group === group);
        const changed = addMembership(liveModel, group, effortVal === 'preserve' ? member?.effort || '' : effortVal);
        const enabled = liveModel.enabled && liveRoute.enabled;
        liveModel.enabled = true;
        liveRoute.enabled = true;
        if (changed || !enabled || poolDirty) await saveModel(liveRoute.id, liveModel.id, true);
        else renderPool();
        [...$('pool-models').querySelectorAll('.add-model')].find(node => node.dataset.modelId === liveModel.id && node.dataset.routeId === liveRoute.id)?.focus();
        notice(`${liveModel.id}, ${groupLabel(group)} havuzunda.${snapshot?.quotas?.[liveRoute.id]?.status === 'auth_required' ? ' Kullanmak için Giriş yap düğmesiyle oturum açın.' : ''}`);
      });
    });
  }));
  $('add-pool-dialog').showModal();
}

$('close-add-pool').addEventListener('click', () => $('add-pool-dialog').close());
$('add-pool-dialog').addEventListener('close', () => { pendingPoolModel = null; pendingPoolBatch = null; });

let pendingQuotaRouteId = null;
async function refreshQuotas(routeId, { background = false } = {}) {
  if (!snapshot || serviceStopped) return;
  if (quotasRefreshing) {
    if (routeId) pendingQuotaRouteId = routeId;
    return;
  }
  quotasRefreshing = true;
  if (!background) {
    $('refresh-quotas').textContent = 'Limitler sorgulanıyor…';
    renderPool();
  }
  let changed = !background;
  try {
    const result = await call('quotas', {
      ...(routeId ? { routeId } : {}),
      force: !background,
      includeDisabled: Boolean(routeId),
    });
    const updated = applyQuotaSnapshot(
      result.quotas || {},
      routeId ? { [routeId]: result.errors?.[routeId] || '' } : (result.errors || {}),
      { replaceErrors: !routeId },
    );
    if (background) changed = updated;
    else if (updated) changed = false; // applyQuotaSnapshot already rendered both Pool and Settings
  } catch (error) {
    if (!background) notice(error.message, true);
  } finally {
    quotasRefreshing = false;
    $('refresh-quotas').textContent = 'Kotaları yenile';
    if (changed) {
      syncQuotaViews(true);
    }
    if (pendingQuotaRouteId) {
      const nextRoute = pendingQuotaRouteId;
      pendingQuotaRouteId = null;
      void refreshQuotas(nextRoute);
    }
  }
}
$('refresh-quotas').addEventListener('click', () => { void refreshQuotas(); });

const taskModeLabel = task => task.mode === 'execute' ? 'İcra · dosya / araç' : task.mode === 'response' ? 'Yanıt · analiz' : task.kind === 'write' ? 'Yazma · eski protokol' : 'Yanıt / okuma';
const followUpDrafts = new Map();

function taskDetails(task) {
  const metadata = element('dl', null, 'call-metadata');
  metadata.append(element('dt', 'Çalışma modu'), element('dd', taskModeLabel(task)));
  const processStateLabels = { supervised: 'Canlı (denetimli alt süreç)', starting: 'Başlatılıyor', cancelling: 'Durduruluyor', none: 'Kapalı' };
  for (const [label, value] of [
    ['Durum', labels[task.state] || task.state],
    ['Süreç durumu', task.processState && (processStateLabels[task.processState] || task.processState)],
    ['Zaman aşımı', task.timeoutSeconds > 0 ? durationLabel(task.timeoutSeconds * 1000) : 'Sınırsız'],
    ['Son çıktıdan beri', Number.isFinite(task.timing?.silentMs) ? durationLabel(task.timing.silentMs) : null],
    ['Bekleme nedeni', ({ SESSION_BUSY: 'Önceki oturum turu kapanıyor', MEMORY_PRESSURE: 'Yeterli boş bellek bekleniyor', CAPACITY_LIMIT: 'Boş çalışma kapasitesi bekleniyor' })[task.queueReason]],
    ['Engelleyen görev', task.blockedBy],
    ['İstemci', task.clientLabel || 'Bilinmeyen istemci'],
    ['Gönderenin tanımı', task.submitterDescription],
    ['Görev kimliği', task.id],
    ['Oturum durumu', sessionLabel(task.sessionStatus)],
    ['Oturum kimliği', task.sessionId],
    ['Konuşma kimliği', task.conversationId],
    ['Bağlantı', task.routeId],
    ['Model', task.modelId],
    ['Havuz', groupLabel(task.group)],
    ['Efor', effortLabel(task.effort)],
    ['Pool aldı', task.timing?.receivedAt && new Date(task.timing.receivedAt).toLocaleString('tr-TR')],
    ['Kuyruğa girdi', new Date(task.created).toLocaleString('tr-TR')],
    ['CLI başlatma', task.timing?.runningAt && new Date(task.timing.runningAt).toLocaleString('tr-TR')],
    ['İlk CLI çıktısı', task.timing?.firstOutputAt && new Date(task.timing.firstOutputAt).toLocaleString('tr-TR')],
    ['İlk işlem olayı', task.timing?.firstEventAt && new Date(task.timing.firstEventAt).toLocaleString('tr-TR')],
    ['Son CLI çıktısı', task.timing?.lastOutputAt && new Date(task.timing.lastOutputAt).toLocaleString('tr-TR')],
    ['Bitiş', task.completedAt && new Date(task.completedAt).toLocaleString('tr-TR')],
    ['Çalışma klasörü', task.workspace],
    ['CLI’ın bildirdiği model', task.reportedModel],
  ]) {
    if (value) metadata.append(element('dt', label), element('dd', value));
  }
  const errors = {
    SUBSCRIPTION_REQUIRED: 'Bu CLI için gerekli etkin abonelik/plan doğrulanamadı.',
    AUTH_REQUIRED: 'CLI oturumu veya sağlayıcı anahtarı doğrulanamadı. Giriş durumunu kontrol edin.',
    PROVIDER_RESTRICTION: 'Sağlayıcı bu CLI erişim yolunu kabul etmiyor. Ücretli başka bir yola otomatik geçilmedi.',
    QUOTA_EXHAUSTED: 'Sağlayıcı kota veya bakiye sınırı bildirdi.',
    MODEL_UNAVAILABLE: 'Seçilen model bu sağlayıcıda kullanılamıyor. Kataloğu yenileyin.',
    PERMISSION_REQUIRED: 'CLI çalışma alanı veya izin onayı gerekiyor.',
    SETTINGS_NOT_TRUSTED: 'Yerel CLI ayarları henüz doğrulanmadı. Bağlantı ayarlarını kontrol edin.',
    CLI_FAILED: 'CLI çağrısı başarısız oldu; sağlayıcı veya CLI kurulumunu kontrol edin.',
  };
  const result = task.historyExpired
    ? 'Bu çağrının ayrıntıları saklama süresi dolduğu için temizlendi.'
    : task.result || errors[task.error] || task.error || (task.queueReason === 'WORKSPACE_REVIEW_REQUIRED' ? 'İşçi başlamadı: önceki yazma görevinin dosya incelemesi bekleniyor.' : activeStates.has(task.state) ? 'Çağrı devam ediyor; sonuç burada güncellenecek.' : 'Bu çağrı sonuç metni bildirmedi.');
  const summary = element('details', null, 'call-events');
  summary.append(element('summary', 'Görev bilgileri ve saatler'), metadata);
  const nodes = [summary, element('h3', 'İstek'), element('div', task.prompt || 'İstek metni bulunmuyor.', 'call-text'), element('h3', 'Yanıt'), element('div', result, `call-text${task.error ? ' call-error' : ''}`)];
  const accountRecoveryErrors = new Set(['AUTH_REQUIRED', 'VERIFICATION_REQUIRED', 'QUOTA_EXHAUSTED', 'RATE_LIMITED', 'SUBSCRIPTION_REQUIRED', 'MODEL_UNAVAILABLE', 'SETTINGS_NOT_TRUSTED', 'PERMISSION_REQUIRED']);
  const linkedRoute = task.routeId ? settings?.config?.routes?.find(r => r.id === task.routeId) : null;
  if (linkedRoute && task.error && accountRecoveryErrors.has(task.error)) {
    const recovery = element('div', null, 'actions detail-recovery-actions');
    const goSettings = plainButton('Hesap ayarlarına git', () => {
      $('detail').close();
      routeSettings(linkedRoute);
    });
    goSettings.classList.add('primary');
    recovery.append(goSettings);
    if (task.error === 'AUTH_REQUIRED' && !linkedRoute.api && !['custom', 'lmstudio', 'ollama', 'omniroute'].includes(linkedRoute.adapter)) {
      recovery.append(button('Yeniden giriş yap', async () => {
        const res = await call('login', { routeId: linkedRoute.id });
        notice(res.message);
      }));
    }
    nodes.push(recovery);
  }
  const timing = timingCard(task);
  if (timing) nodes.unshift(timing);
  if (task.report) {
    nodes.splice(-2);
    const report = task.report;
    nodes.push(element('h3', 'İcra raporu'), element('p', `${({ completed: 'Tamamlandı', partial: 'Kısmen tamamlandı', blocked: 'Engellendi' })[report.status] || report.status} · ${report.summary}`, 'call-text'));
    for (const [title, rows] of [
      ['Kontroller', report.checks.map(row => `${row.command} — ${({ passed: 'Başarılı', failed: 'Başarısız', not_run: 'Çalıştırılmadı' })[row.outcome]}`)],
      ['Araştırma kaynakları', report.research.map(row => `${row.source} — ${row.finding}`)],
      ['Engeller / kalan işler', report.blockers],
    ]) {
      nodes.push(element('h4', title));
      const list = element('ul', null, 'call-text');
      list.append(...(rows.length ? rows : ['Bildirilmedi.']).map(row => element('li', row)));
      nodes.push(list);
    }
    const preview = element('div');
    const files = element('ul', null, 'call-text');
    for (const file of report.files) {
      const item = element('li');
      item.append(button(file.path, async () => {
        const artifact = await call('task_file', { taskId: task.id, file: file.path });
        preview.replaceChildren(element('h4', artifact.name), element('pre', artifact.binary ? `İkili çıktı · ${artifact.size} bayt` : artifact.content, 'call-text'));
        if (artifact.truncated) preview.append(element('p', 'Büyük dosyanın ilk 512 KiB bölümü gösteriliyor.'));
      }), document.createTextNode(` — ${file.change}`));
      files.append(item);
    }
    if (report.files.length) nodes.push(element('h4', 'Değişen dosyalar'), files, preview);
  }
  if (task.progressUnknown) nodes.push(element('p', 'CLI süreci açık. Yeni çıktı olmadığı için ilerleme doğrulanamadı.'));
  if (!activeStates.has(task.state) && task.outcomeVerified === false) nodes.push(element('p', 'CLI sonucu doğrulanamadı.'));
  if (task.sessionStatus === 'changed') nodes.push(element('p', 'CLI farklı bir oturum bildirdi. Geçmişi kontrol edip yeni sohbet açın.', 'call-error'));
  if (task.workspace && task.profile !== 'director' && !['changed', 'unavailable'].includes(task.sessionStatus) && (task.sessionId || activeStates.has(task.state))) {
    const draft = followUpDrafts.get(task.id) || { clientLabel: '', submitterDescription: '', prompt: '', idempotencyKey: crypto.randomUUID() };
    const box = element('div', null, 'call-text');
    box.append(element('h3', 'Aynı oturuma mesaj'), element('p', 'Yalnızca yeni mesajı yazın. Pool konuşma geçmişini tekrar eklemez.'));
    for (const [field, label, tag] of [['clientLabel', 'Gönderen', 'input'], ['submitterDescription', 'Gönderenin tanımı', 'input'], ['prompt', 'Takip mesajı', 'textarea']]) {
      const control = element(tag);
      control.value = draft[field];
      control.addEventListener('input', () => { draft[field] = control.value; followUpDrafts.set(task.id, draft); });
      const frame = element('label', label);
      frame.append(control);
      box.append(frame);
    }
    box.append(button('Gönder', async () => {
      followUpDrafts.set(task.id, draft);
      const next = await call('follow_up', { taskId: task.id, ...draft });
      followUpDrafts.delete(task.id);
      await refresh();
      await openTask(next.id);
    }));
    nodes.push(box);
  }
  if (task.notifications?.length) nodes.push(element('h3', 'Bildirimler'), ...task.notifications.map(note => element('div', note, 'call-text')));
  if (task.errorDetail) nodes.push(element('h3', 'Araç hatası'), element('div', task.errorDetail, 'call-text call-error'));
  if (task.error === 'PERMISSION_REQUIRED') nodes.push(element('p', 'CLI araç izni reddedildi. Araç/komut ayrıntısı için yerel CLI izinlerini inceleyin; havuz izinleri değiştirmedi ve görevi yeniden çalıştırmadı.', 'call-error'));
  if (task.error === 'INVALID_REPORT') nodes.push(element('p', 'İcra raporu beklenen biçimde değil. Dosyaları ve yukarıdaki özgün çıktıyı inceleyin; görev yeniden çalıştırılmadı.', 'call-error'));
  if (task.error === 'WORK_INCOMPLETE') nodes.push(element('p', 'Alt ajan işi eksik veya engellenmiş bildirdi. Rapordaki kalan işleri inceleyin.', 'call-error'));
  if (task.events?.length) {
    const events = element('details', null, 'call-events');
    events.append(element('summary', 'İşlem adımları'));
    const types = { received: 'Pool aldı', first_output: 'İlk CLI çıktısı', activity: 'Son CLI çıktısı', session: 'Oturum', progress: 'İlerleme', error_detail: 'Hata' };
    for (const event of [...task.events].sort((a, b) => Date.parse(a.time) - Date.parse(b.time))) {
      const title = event.kind === 'state' ? labels[event.detail] || event.detail : types[event.kind] || event.kind;
      const detail = ['state', 'received', 'first_output', 'activity'].includes(event.kind) ? '' : event.detail;
      events.append(element('p', [new Date(event.time).toLocaleTimeString('tr-TR'), title, detail].filter(Boolean).join(' · ')));
    }
    nodes.push(events);
  }
  return nodes;
}

async function openTask(id, force = true, opener = null) {
  const summary = snapshot?.tasks.find(task => task.id === id);
  const stamp = `${id}:${summary?.updated}:${summary?.queueReason || ''}:${summary?.timing?.elapsedMs ?? ''}`;
  const editing = () => $('detail-content').contains(document.activeElement) && document.activeElement.matches('input, textarea, button');
  if (!force && (stamp === selectedTaskStamp || editing())) return;
  const task = await call('task', { taskId: id });
  if (!force && (id !== selectedTask || !$('detail').open || editing())) return;
  selectedTask = id;
  selectedTaskStamp = stamp;
  if (force) showDetail(task, opener);
  else {
    const content = $('detail-content');
    const top = $('detail').scrollTop;
    const summaries = [...content.querySelectorAll('summary')];
    const focused = summaries.indexOf(document.activeElement);
    const opened = [...content.querySelectorAll('details')].map(node => node.open);
    content.replaceChildren(...taskDetails(task));
    content.querySelectorAll('details').forEach((node, i) => { node.open = !!opened[i]; });
    if (focused >= 0) content.querySelectorAll('summary')[focused]?.focus({ preventScroll: true });
    $('detail').scrollTop = top;
  }
}

let recentLimit = 50;
let olderCalls = [];
let historyAnchor = null;
let historyEnd = false;
let lastCallsSignature = '';
const openCallSessions = new Map();

function callStateTone(state) {
  return state === 'succeeded' ? 'ok'
    : ['running', 'starting', 'cancelling'].includes(state) ? 'info'
    : state === 'needs_review' ? 'warn'
    : ['failed', 'timed_out'].includes(state) ? 'error'
    : 'subtle';
}

function buildCallRow(task, { turnNumber = 0, totalTurns = 1 } = {}) {
  const row = element('article', null, `call-row${activeStates.has(task.state) ? ' is-active' : ''}${totalTurns > 1 ? ' is-session-turn' : ''}`);
  const title = element('div', null, 'task-title');
  if (totalTurns > 1) title.append(element('span', `Tur ${turnNumber}`, 'badge subtle session-turn-badge'));
  title.append(element('strong', task.modelId), element('span', labels[task.state] || task.state, `badge ${callStateTone(task.state)}`));
  if (task.timing) title.append(element('span', timingSummary(task), 'call-duration'));
  const info = element('div');
  const convShort = (task.conversationId || '').slice(0, 8);
  const metaParts = [
    taskModeLabel(task),
    task.clientLabel || 'Bilinmeyen istemci',
    task.routeId,
    task.group ? `Havuz: ${groupLabel(task.group)}` : null,
    task.effort ? `Efor: ${effortLabel(task.effort)}` : null,
    totalTurns === 1 && convShort ? `Oturum: ${convShort}` : null,
  ].filter(Boolean);
  info.append(
    title,
    element('small', metaParts.join(' · ')),
    element('small', new Date(task.created).toLocaleString('tr-TR')),
  );
  const lastActivity = Date.parse(task.lastActivity || task.updated || task.created);
  const idleMs = Number.isFinite(lastActivity) ? Date.now() - lastActivity : 0;
  if (['running', 'starting'].includes(task.state) && idleMs >= 5 * 60_000) {
    const minutes = Math.floor(idleMs / 60_000);
    const idleLimit = task.idleTimeoutSeconds ?? 0;
    info.append(element('small', `${minutes} dakikadır CLI çıktısı yok · ${idleLimit === 0 ? 'sessiz çalışma olabilir; otomatik iptal kapalı.' : `sessizlik sınırı ${Math.ceil(idleLimit / 60)} dakika.`}`, 'call-error'));
  }
  const actions = element('div', null, 'actions');
  const inspect = button('Ayrıntılar', async () => { await openTask(task.id, true, inspect); });
  inspect.id = `result-${task.id}`;
  actions.append(inspect);
  if (['queued', 'starting', 'running'].includes(task.state)) {
    const cancel = button('Durdur', async () => { await call('cancel', { taskId: task.id }); await refresh(); });
    cancel.id = `cancel-${task.id}`;
    actions.append(cancel);
  }
  if (task.state === 'needs_review') {
    const resolveBtn = button('İncelemeyi kapat', async () => { await call('resolve', { taskId: task.id, outcome: 'approved' }); await refresh(); notice('İnceleme kapatıldı.'); });
    const deleteReviewBtn = button('Kapat ve sil', async () => { await call('delete_task', { taskId: task.id, resolveFirst: true }); await refresh(); notice('Çağrı silindi.'); });
    deleteReviewBtn.classList.add('danger');
    actions.append(resolveBtn, deleteReviewBtn);
  } else if (!activeStates.has(task.state)) {
    const delBtn = button('Sil', async () => {
      if (!await askConfirm({ title: 'Çağrıyı sil', message: `${task.modelId} çağrısı ve kayıtlı yanıtı silinsin mi?`, confirmLabel: 'Sil', danger: true })) return;
      const deleted = await call('delete_task', { taskId: task.id });
      if (!deleted.removed) throw new Error('Çağrı hâlâ kullanımda. Silinemedi.');
      olderCalls = olderCalls.filter(t => t.id !== task.id);
      if (selectedTask === task.id) { $('detail').close(); $('detail').hidden = true; selectedTask = null; }
      await refresh();
      notice('Çağrı silindi.');
    });
    delBtn.classList.add('danger');
    actions.append(delBtn);
  }
  row.append(info, actions);
  return row;
}

function buildCallGroupNode(group) {
  if (group.turns.length === 1) return buildCallRow(group.turns[0]);
  const details = element('details', null, `session-group${group.hasActive ? ' is-active' : ''}`);
  details.dataset.conversationId = group.conversationId;
  details.open = openCallSessions.has(group.conversationId) ? openCallSessions.get(group.conversationId) : group.hasActive;
  details.addEventListener('toggle', () => { openCallSessions.set(group.conversationId, details.open); });

  const latest = group.latestTask;
  const summary = element('summary', null, 'session-group-summary');
  const headLeft = element('div', null, 'session-group-head');
  const titleRow = element('div', null, 'task-title');
  titleRow.append(
    element('span', null, 'session-chevron'),
    element('strong', latest.modelId),
    element('span', `Oturum ${group.shortId}`, 'badge subtle session-id-badge'),
    element('span', `${group.turnCount} tur`, 'badge subtle'),
  );
  if (group.hasActive) titleRow.append(element('span', `${group.activeCount} etkin`, 'badge info'));
  titleRow.append(element('span', labels[group.aggregateState] || group.aggregateState, `badge ${callStateTone(group.aggregateState)}`));
  if (latest.timing) titleRow.append(element('span', timingSummary(latest), 'call-duration'));

  const metaParts = [
    latest.clientLabel || 'Bilinmeyen istemci',
    latest.routeId,
    latest.group ? `Havuz: ${groupLabel(latest.group)}` : null,
    latest.effort ? `Efor: ${effortLabel(latest.effort)}` : null,
    new Date(group.latestCreatedMs || latest.created).toLocaleString('tr-TR'),
  ].filter(Boolean);
  headLeft.append(titleRow, element('small', metaParts.join(' · '), 'session-group-meta'));
  summary.append(headLeft);

  const turnsWrap = element('div', null, 'session-group-turns');
  group.turns.forEach((turn, idx) => {
    turnsWrap.append(buildCallRow(turn, { turnNumber: idx + 1, totalTurns: group.turns.length }));
  });
  details.append(summary, turnsWrap);
  return details;
}

function renderCalls(force = false) {
  if ($('calls-panel')?.hidden) return;
  const focusedId = document.activeElement?.id;
  const head = snapshot?.tasks || [];
  const anchor = head.map(t => t.id).join('|');
  if (anchor !== historyAnchor) {
    historyAnchor = anchor;
    olderCalls = [];
    historyEnd = head.length < 160;
  }
  const allTasks = [...head, ...olderCalls];
  const callSearch = ($('calls-search')?.value || '').trim().toLocaleLowerCase('tr');
  const stateFilter = $('calls-state-filter')?.value || 'all';
  const signature = `${callSearch}\0${stateFilter}\0${allTasks.map(t => `${t.id}:${t.conversationId || ''}:${t.state}:${t.updated}:${t.error || ''}:${t.queueReason || ''}:${t.timing?.elapsedMs ?? ''}`).join('|')}`;
  if (!force && signature === lastCallsSignature) return;
  lastCallsSignature = signature;

  if ($('calls-kpi')) {
    const kpiCounts = [
      ['Yüklenen', allTasks.length, 'subtle'],
      ['Etkin', allTasks.filter(t => activeStates.has(t.state)).length, 'info'],
      ['Tamamlanan', allTasks.filter(t => t.state === 'succeeded').length, 'ok'],
      ['Başarısız', allTasks.filter(t => ['failed', 'timed_out'].includes(t.state)).length, 'error'],
      ['Durdurulan', allTasks.filter(t => t.state === 'cancelled').length, 'subtle'],
      ['İnceleme', allTasks.filter(t => t.state === 'needs_review').length, 'warn'],
    ];
    $('calls-kpi').replaceChildren(...kpiCounts.map(([label, count, tone]) => element('span', `${label}: ${count}`, `badge ${tone}`)));
  }

  const tasks = allTasks.filter(task => {
    if (stateFilter === 'active' && !activeStates.has(task.state)) return false;
    if (stateFilter === 'succeeded' && task.state !== 'succeeded') return false;
    if (stateFilter === 'failed' && !['failed', 'timed_out'].includes(task.state)) return false;
    if (stateFilter === 'cancelled' && task.state !== 'cancelled') return false;
    if (stateFilter === 'needs_review' && task.state !== 'needs_review') return false;
    if (!callSearch) return true;
    const hay = `${task.modelId} ${task.clientLabel || ''} ${task.routeId} ${groupLabel(task.group)} ${task.conversationId || ''} ${task.sessionId || ''} ${task.prompt || ''}`.toLocaleLowerCase('tr');
    return hay.includes(callSearch);
  });

  const groups = groupTasksByConversation(tasks);
  const activeGroups = groups.filter(group => group.hasActive);
  const finishedGroups = groups.filter(group => !group.hasActive);
  const recentGroups = [];
  let recentTaskCount = 0;
  for (const group of finishedGroups) {
    if (recentGroups.length > 0 && recentTaskCount + group.turnCount > recentLimit) break;
    recentGroups.push(group);
    recentTaskCount += group.turnCount;
  }
  const totalFinishedTasks = finishedGroups.reduce((sum, g) => sum + g.turnCount, 0);
  const activeTaskCount = activeGroups.reduce((sum, g) => sum + g.turnCount, 0);
  $('more-calls').dataset.loadPage = String(recentGroups.length >= finishedGroups.length);
  $('more-calls').hidden = recentGroups.length >= finishedGroups.length && historyEnd;
  $('more-calls').textContent = recentGroups.length < finishedGroups.length
    ? `Daha fazla göster (${totalFinishedTasks - recentTaskCount} kaldı)`
    : 'Daha eski kayıtları yükle';
  $('active-call-count').textContent = activeTaskCount;
  $('recent-call-count').textContent = recentTaskCount;

  for (const [id, list, empty] of [['active-calls', activeGroups, 'Şu anda çalışan çağrı yok.'], ['recent-calls', recentGroups, 'Henüz tamamlanan çağrı yok.']]) {
    $(id).replaceChildren(...(list.length ? list.map(group => buildCallGroupNode(group)) : [element('p', empty, 'empty')]));
  }
  if (focusedId?.startsWith('result-') || focusedId?.startsWith('cancel-')) $(focusedId)?.focus({ preventScroll: true });
}

$('more-calls').addEventListener('click', () => void action(async () => {
  if ($('more-calls').dataset.loadPage === 'true' && !historyEnd) {
    const page = await call('history_page', { offset: snapshot.tasks.length + olderCalls.length });
    const known = new Set([...snapshot.tasks, ...olderCalls].map(task => task.id));
    olderCalls.push(...page.tasks.filter(task => !known.has(task.id)));
    historyEnd = !page.hasMore;
  }
  recentLimit += 50;
  renderCalls(true);
}));
$('calls-search')?.addEventListener('input', () => renderCalls());
$('calls-state-filter')?.addEventListener('change', () => renderCalls());

function updateCardActivity() {
  document.querySelectorAll('.model-card').forEach(card => {
    const task = snapshot?.tasks.find(task => task.routeId === card.dataset.routeId && task.modelId === card.dataset.modelId);
    const link = card.querySelector('.model-call');
    applyModelTestBadge(link, card, task, probingModels.has(probeKey(card.dataset.routeId, card.dataset.modelId)));
  });
}

$('clear-history').addEventListener('click', () => void (async () => {
  const choice = $('clear-history-category');
  const confirmed = await askConfirm({
    title: 'Çağrı geçmişini temizle',
    message: `${choice.selectedOptions[0].textContent} tüm geçmişten silinsin mi? Ekran filtresi bu işlemi sınırlamaz.`,
    confirmLabel: 'Temizle',
    danger: true,
  });
  if (!confirmed) return;
  await action(async () => {
    const result = await call('clear_history', { category: choice.value });
    historyAnchor = null;
    if ($('detail').open) $('detail').close();
    $('detail').hidden = true;
    selectedTask = null;
    selectedTaskStamp = '';
    await refresh();
    notice(`${result.removed} çağrı temizlendi.`);
  });
})());
$('clear-all-history')?.addEventListener('click', () => void (async () => {
  const confirmed = await askConfirm({
    title: 'Tüm çağrı geçmişini temizle',
    message: 'İnceleme bekleyenler dahil tüm tamamlanmış çağrı geçmişi silinsin mi?',
    confirmLabel: 'Tümünü temizle',
    danger: true,
  });
  if (!confirmed) return;
  await action(async () => {
    const result = await call('clear_history', { includeReview: true });
    historyAnchor = null;
    if ($('detail').open) $('detail').close();
    $('detail').hidden = true;
    selectedTask = null;
    selectedTaskStamp = '';
    await refresh();
    notice(`${result.removed} çağrı (inceleme bekleyenler dahil) temizlendi.`);
  });
})());

window.addEventListener('beforeunload', event => {
  if (poolDirty) { event.preventDefault(); event.returnValue = ''; }
});

function fillOriginPlaceholders() {
  const origin = location.origin;
  for (const node of document.querySelectorAll('[data-origin]')) node.textContent = origin;
}

installDomTranslator(document.body);
bindLangControls();

void refresh().then(() => {
  fillOriginPlaceholders();
  startPolling();
  if (snapshot) {
    void checkForUpdates();
  }
});
let lastResumeRefreshAt = 0;
function refreshOnResume() {
  const now = Date.now();
  if (now - lastResumeRefreshAt < 1500) return;
  lastResumeRefreshAt = now;
  if (!document.hidden && !busy && !serviceStopped && !sessionExpired) void refresh();
}
document.addEventListener('visibilitychange', refreshOnResume);
window.addEventListener('focus', refreshOnResume);
window.addEventListener('online', refreshOnResume);
