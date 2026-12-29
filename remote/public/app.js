import { effortShortLabel, sortEfforts, TERMINAL_STATES, modelIssueInfo, formatAccountQuotaGroups, formatObservedAgo, timingCard, timingSummary, durationLabel, lastChatTurn, chatSelection, sessionLabel, groupTasksByConversation, quotaLevel, quotaDisplayPercent } from '/pool-state.js';
import { installDomTranslator, bindLangControls, getLang, translateText } from '/i18n.js';
import { ChatDrafts } from '/chat-drafts.js';

export function remoteSendBlock({ availability, poolHealth, poolsLoaded, pools, selection }) {
  if (availability === 'loading') return 'loading';
  if (availability !== 'ready' || !poolHealth) return 'unreachable';
  if (poolHealth.status === 'stopped') return 'stopped';
  if (poolHealth.status !== 'ok') return 'unreachable';
  if (!poolsLoaded) return 'unavailable';
  const selected = selection.group ? pools.filter(pool => pool.id === selection.group) : pools;
  if (selection.group && !selected.length) return 'unavailable';
  const models = selected.flatMap(pool => pool.modelsLoaded === false ? [] : (pool.models || []));
  if (selection.modelId) {
    const match = models.some(model => model.modelId === selection.modelId &&
      (!selection.routeId || model.routeId === selection.routeId));
    if (match) return '';
  } else if (models.length) return '';
  if (selected.some(pool => pool.modelsLoaded === false || !Array.isArray(pool.models))) return 'unavailable';
  return selection.modelId ? 'missing' : 'empty';
}

if (typeof document !== 'undefined') (() => {
  'use strict';

  const THEME_KEY = 'remote-color-scheme';
  const SELECTION_KEY = 'remote-selection';
  const COLLAPSED_POOLS_KEY = 'remote-collapsed-pools';
  const ACTIVE_VIEW_KEY = 'remote-active-view';
  const POOL_SUBTAB_KEY = 'remote-pool-subtab';
  const POOLS_TOOL_KEY = 'remote-pools-tool-filter';
  const ACTIVE_CHAT_KEY = 'remote-active-chat-id';
  const VALID_VIEWS = new Set(['chat', 'chats', 'calls', 'pools', 'settings']);

  const STATE_LABELS = {
    queued: ['Sırada', 'badge-warn'],
    starting: ['Başlıyor', 'badge-live'],
    running: ['Çalışıyor', 'badge-live'],
    cancelling: ['İptal ediliyor', 'badge-warn'],
    succeeded: ['Tamamlandı', 'badge-ok'],
    failed: ['Hata', 'badge-danger'],
    timed_out: ['Zaman aşımı', 'badge-danger'],
    cancelled: ['İptal edildi', 'badge-warn'],
    needs_review: ['İnceleme gerekli', 'badge-warn'],
  };

  const EVENT_KIND_LABELS = {
    state: 'Durum', received: 'Pool aldı', first_output: 'İlk CLI çıktısı', activity: 'Son CLI çıktısı', session: 'Oturum',
    progress: 'İlerleme',
    tool: 'Araç',
    command: 'Komut',
    error_detail: 'Hata detayı',
    warning: 'Uyarı',
    info: 'Bilgi',
  };

  const drafts = new ChatDrafts();
  let navigation = 0;
  const state = {
    view: 'chat',
    remoteVersion: '',
    device: null,
    availability: 'loading',
    poolHealth: null,
    poolsLoaded: false,
    poolOperation: '',
    canManagePool: false,
    pools: [],
    models: [],
    quotas: [],
    connections: [],
    tasks: [],
    chats: [],
    activeChatId: null,
    activeChat: null,
    sharedFolders: [],
    favoriteFolders: [],
    recentFolders: [],
    workspaceRoots: [],
    canPickNativeFolder: false,
    devices: [],
    tailscaleIp: null,
    port: 43128,
    hostMode: '127.0.0.1',
    selection: {
      group: '',
      routeId: '',
      modelId: '',
      modelName: '',
      effort: '',
      efforts: [],
      includeContext: true,
    },
    collapsedPools: new Set(),
    openCallSessions: new Map(),
    poolSubtab: 'pools', // 'pools' | 'catalog' | 'quotas'
    poolsSearch: '',
    poolsToolFilter: 'all',
    pickerQuery: '',
    folderBrowser: { current: '', parent: '', entries: [], restricted: false, canBrowseAll: false },
    folderDialogPurpose: 'workspace', // 'workspace' | 'shared'
    get pendingAttachments() { return drafts.forChat(this.activeChatId).attachments; },
    activeDoc: { name: '', content: '' },
    sending: false,
    pendingSends: new Map(),
    streams: new Map(), // taskId -> EventSource
    streamTimers: new Map(), // taskId -> timeout id for reconnect
    streamRetries: new Map(), // taskId -> consecutive reconnect count
    syncingChat: false,
    recognition: null,
    recording: false,
    toastTimer: null,
  };

  const $ = id => document.getElementById(id);

  function svgMiniIcon(kind) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'svg-ic');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', kind === 'folder'
      ? 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z'
      : 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z');
    svg.appendChild(path);
    return svg;
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = String(v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child == null || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function toast(message, isError = false) {
    const box = $('toast');
    box.textContent = message;
    box.classList.toggle('error', Boolean(isError));
    box.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { box.hidden = true; }, isError ? 4800 : 2600);
  }

  async function api(url, opts = {}) {
    const headers = {};
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers,
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || `İstek hatası (${res.status})`);
      err.code = data?.error?.code || 'HTTP_ERROR';
      throw err;
    }
    return data;
  }

  function formatBytes(n) {
    const size = Number(n || 0);
    if (size < 1024) return `${size} B`;
    return `${(size / 1024).toFixed(1)} KB`;
  }

  function folderName(p) {
    if (!p || typeof p !== 'string' || p === '[object Object]') return 'Projesiz';
    const trimmed = p.trim();
    if (/^[a-zA-Z]:[\\/]?$/.test(trimmed)) return `${trimmed[0].toUpperCase()}:\\`;
    const clean = trimmed.replace(/[\\/]+$/, '');
    const parts = clean.split(/[\\/]/).filter(Boolean);
    return parts.length ? parts[parts.length - 1] : clean;
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  }

  // Real identity only (owner label or login e-mail); internal profile names and route IDs never show.
  function subscriptionText(item) {
    if (!item) return '';
    if (item.accountLabel) return item.accountLabel;
    if (item.email) return item.email;
    return item.toolLabel ? `${item.toolLabel} — giriş yapılmamış hesap` : 'Giriş yapılmamış hesap';
  }

  function accountPill(item) {
    const name = subscriptionText(item);
    return name ? el('span', { className: 'sub-pill', 'data-no-i18n': Boolean(item.accountLabel || item.email), text: name, title: name }) : null;
  }


  const DISPLAY_WORDS = {
    gpt: 'GPT', glm: 'GLM', ernie: 'ERNIE', oss: 'OSS', ai: 'AI', cli: 'CLI', api: 'API',
    deepseek: 'DeepSeek', minimax: 'MiniMax', mimo: 'MiMo', qwen: 'Qwen', qoder: 'Qoder',
    claude: 'Claude', gemini: 'Gemini', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable',
    argon: 'Argon', neon: 'Neon', hydrogen: 'Hydrogen', carbon: 'Carbon', flash: 'Flash', pro: 'Pro',
    sol: 'Sol', astra: 'Astra', luna: 'Luna', terra: 'Terra', flex: 'Flex', fast: 'Fast',
    ultrafast: 'Ultrafast', mini: 'Mini', nano: 'Nano', thinking: 'Thinking',
    orchestrator: 'Orchestrator', muse: 'Muse', ember: 'Ember', preview: 'Preview',
    codex: 'Codex', kimi: 'Kimi', free: 'Free', lite: 'Lite', turbo: 'Turbo',
  };

  function formatWord(token) {
    if (!token) return '';
    const lower = token.toLowerCase();
    if (DISPLAY_WORDS[lower]) return DISPLAY_WORDS[lower];
    if (/^v\d+(?:\.\d+)*$/i.test(token)) return `V${token.slice(1)}`;
    if (/^[a-z]\d+[a-z]?$/i.test(token)) return token.toUpperCase();
    if (/^\d/.test(token)) return token;
    return token[0].toUpperCase() + token.slice(1);
  }

  function cleanDisplayName(rawName, modelId = '') {
    let text = String(rawName || '').trim() || String(modelId || '').trim();
    if (!text) return '';
    if (/^zcode\s+varsayılan/i.test(text)) return text;
    for (let i = 0; i < 4; i++) {
      const next = text.replace(/\s*\((?:low|medium|high|xhigh|max|ultra|minimal|default|free|ücretsiz)\)\s*$/i, '').trim();
      if (next === text) break;
      text = next;
    }
    text = text.replace(/\s*\((Thinking|Argon|Neon|Hydrogen|Carbon|Preview|Fast|Pro|Flash)\)\s*/gi, (_, inner) => ` ${formatWord(inner)} `).trim();
    if (text.includes('/') && !text.includes(' ')) text = text.split('/').at(-1) || text;
    text = text.replace(/:free$/i, '').trim();
    const isSlug = !text.includes(' ') && /[-_]/.test(text);
    const startsLower = /^[a-z]/.test(text);
    if (isSlug || startsLower) {
      const normalized = text
        .replace(/(^|[-_\s])(gpt|glm|mimo|minimax|qwen|ernie)-(\d+(?:\.\d+)?)(?=$|[-_\s])/gi, '$1$2\u0001$3')
        .replace(/(^|[-_\s])(\d)-(\d)(?=$|[-_\s])/g, '$1$2.$3')
        .replace(/[-_]+/g, ' ')
        .replace(/\u0001/g, '-');
      text = normalized.split(/\s+/).filter(Boolean).map(part => (
        part.includes('-') ? part.split('-').map(formatWord).join('-') : formatWord(part)
      )).join(' ');
    } else {
      text = text.split(/\s+/).map(part => {
        if (part.includes('-')) return part.split('-').map(formatWord).join('-');
        const lower = part.toLowerCase();
        if (DISPLAY_WORDS[lower]) return DISPLAY_WORDS[lower];
        return /^[a-z]/.test(part) ? formatWord(part) : part;
      }).join(' ');
    }
    return text.replace(/\s+/g, ' ').trim();
  }

  function makeTrashIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2']) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  let confirmPending = null;
  function askConfirm({ title = 'Onay', message = '', confirmLabel = 'Kaldır', danger = true } = {}) {
    const dlg = $('confirm-dialog');
    if (!dlg || typeof dlg.showModal !== 'function') {
      return Promise.resolve(window.confirm(message || title));
    }
    if (confirmPending) {
      confirmPending(false);
      confirmPending = null;
    }
    $('confirm-dialog-title').textContent = title;
    $('confirm-dialog-message').textContent = message;
    const okBtn = $('confirm-ok-btn');
    const cancelBtn = $('confirm-cancel-btn');
    const xBtn = $('confirm-dialog-x');
    okBtn.textContent = confirmLabel;
    okBtn.className = `btn ${danger ? 'btn-danger' : 'btn-primary'} btn-sm`;
    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        confirmPending = null;
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        xBtn.removeEventListener('click', onCancel);
        dlg.removeEventListener('close', onClose);
        if (dlg.open) dlg.close();
        resolve(value);
      };
      const onOk = () => finish(true);
      const onCancel = () => finish(false);
      const onClose = () => finish(false);
      confirmPending = finish;
      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      xBtn.addEventListener('click', onCancel);
      dlg.addEventListener('close', onClose);
      dlg.showModal();
      if (danger) cancelBtn.focus();
    });
  }

  // --- Clean Error & Event Formatters ---
  const ERROR_CODE_LABELS = {
    TIMEOUT: 'Görev zaman aşımına ulaştı.',
    IDLE_TIMEOUT: 'Ajan uzun süre çıktı üretmediği için durduruldu.',
    PERMISSION_REQUIRED: 'CLI bu işlem için yerel izin engeline takıldı.',
    AUTH_REQUIRED: 'Bu bağlantının CLI oturumu süresi dolmuş veya çıkış yapılmış. Yeniden giriş yapın.',
    QUOTA_EXHAUSTED: 'Bu hesabın/modelin kullanım kotası tükendi.',
    NETWORK_UNAVAILABLE: 'Sağlayıcı sunucusuna ağ bağlantısı kurulamadı.',
    PROVIDER_OVERLOADED: 'Sağlayıcı sunucusu geçici olarak aşırı yüklü.',
    INTERRUPTED: 'Görev servis yeniden başlatıldığı için kesildi.',
    OUTPUT_LIMIT: 'CLI çıktı boyut sınırını aştı.',
    INVALID_RESULT: 'Model geçerli bir nihai yanıt döndürmedi.',
    CLI_FAILED: 'CLI aracı beklenmedik bir hata ile sonlandı.',
  };

  function summarizeRawEventTail(text, errorCode = '') {
    if (!/"(?:step_update|tool_info|conversation_id|tool_name)"/.test(text)) return '';
    const idxMatches = [...text.matchAll(/"step_index"\s*:\s*(\d+)/g)];
    const toolMatches = [...text.matchAll(/"(?:tool_name|name)"\s*:\s*"([^"]+)"/g)];
    const cmdMatches = [...text.matchAll(/"(?:CommandLine|command)"\s*:\s*"((?:\\.|[^"\\]){1,140})"/g)];
    const pathMatches = [...text.matchAll(/"(?:Path|path|file_path|TargetFile)"\s*:\s*"((?:\\.|[^"\\]){1,140})"/g)];
    const lastIdx = idxMatches.at(-1)?.[1];
    const lastTool = toolMatches.at(-1)?.[1];
    const unescapeStr = value => {
      if (!value) return '';
      try { return JSON.parse(`"${value}"`); } catch { return value.replace(/\\\\/g, '\\').replace(/\\"/g, '"'); }
    };
    const lastCmd = unescapeStr(cmdMatches.at(-1)?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 96);
    const lastPathRaw = unescapeStr(pathMatches.at(-1)?.[1] || '');
    const lastPath = lastPathRaw ? lastPathRaw.replace(/\\/g, '/').split('/').filter(Boolean).slice(-2).join('/') : '';
    const stepParts = [
      lastIdx ? `#${lastIdx}` : '',
      lastTool || '',
      lastCmd ? `: ${lastCmd}` : (lastPath ? `: ${lastPath}` : ''),
    ].filter(Boolean).join(' ').replace(/\s+:/g, ':');
    const prefix = errorCode === 'TIMEOUT'
      ? 'Görev zaman aşımına ulaştı.'
      : (ERROR_CODE_LABELS[errorCode] || 'Görev yarıda kesildi.');
    return stepParts ? `${prefix} Son aktif adım: ${stepParts}` : prefix;
  }

  function cleanErrorMessage(raw, errorCode = '') {
    let text = String(raw || '').trim();
    if (!text) return ERROR_CODE_LABELS[errorCode] || '';
    if (ERROR_CODE_LABELS[text]) return ERROR_CODE_LABELS[text];
    const rawEventSummary = summarizeRawEventTail(text, errorCode);
    if (rawEventSummary) return rawEventSummary;
    for (let depth = 0; depth < 3; depth++) {
      if (!text.startsWith('{')) break;
      try {
        const parsed = JSON.parse(text);
        const candidate = parsed?.error?.message || parsed?.message || parsed?.detail;
        if (typeof candidate === 'string' && candidate.trim()) {
          text = candidate.trim();
          continue;
        }
      } catch { /* keep text */ }
      break;
    }
    return text;
  }

  function latestProgressStep(events) {
    if (!Array.isArray(events) || !events.length) return '';
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      if (!ev || typeof ev !== 'object') continue;
      if (ev.kind !== 'progress' && ev.type !== 'step') continue;
      const detail = String(ev.detail ?? ev.message ?? '').trim();
      if (!detail || detail === 'started' || detail.startsWith('model:')) continue;
      return detail;
    }
    return '';
  }

  function formatEventLine(ev) {
    if (typeof ev === 'string') return ev;
    if (!ev || typeof ev !== 'object') return '';
    const kindKey = ev.kind || ev.type || '';
    const label = EVENT_KIND_LABELS[kindKey] || kindKey || 'Adım';
    const rawDetail = ev.detail ?? ev.message ?? ev.summary ?? '';
    const detail = cleanErrorMessage(typeof rawDetail === 'string' ? rawDetail : JSON.stringify(rawDetail));
    const time = ev.time ? new Date(ev.time).toLocaleTimeString('tr-TR') : '';
    const value = kindKey === 'state' ? STATE_LABELS[detail]?.[0] || detail
      : ['activity', 'received', 'first_output'].includes(kindKey) ? '' : detail;
    return [time, label, value].filter(Boolean).join(' · ');
  }

  // --- Theme Management (dark-mode-toggle) ---
  function readSavedTheme() {
    try {
      const v = localStorage.getItem(THEME_KEY);
      if (v === 'dark' || v === 'light' || v === 'light dark') return v;
    } catch { /* ignore */ }
    return 'dark';
  }

  function applyTheme(value, persist = true) {
    const valid = (value === 'dark' || value === 'light' || value === 'light dark') ? value : 'dark';
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = valid;
    const isLight = valid === 'light' || (valid === 'light dark' && window.matchMedia('(prefers-color-scheme: light)').matches);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = isLight ? '#f6f7f9' : '#0b0d12';
    if (persist) {
      try { localStorage.setItem(THEME_KEY, valid); } catch { /* ignore */ }
    }
    document.querySelectorAll('[data-theme]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === valid);
      btn.setAttribute('aria-pressed', String(btn.dataset.theme === valid));
    });
  }

  window.addEventListener('storage', event => {
    if (event.key === THEME_KEY) applyTheme(event.newValue || 'dark', false);
  });

  // --- Light-Dismiss Dialog Fallback (Safari) ---
  function initDialogLightDismiss() {
    document.querySelectorAll('[data-close-dialog]').forEach(btn => {
      btn.addEventListener('click', () => {
        const dlg = $(btn.dataset.closeDialog);
        if (dlg && dlg.open) dlg.close();
      });
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      document.querySelectorAll('dialog[closedby="any"]').forEach(dialog => {
        dialog.addEventListener('click', event => {
          if (event.target !== dialog) return;
          const rect = dialog.getBoundingClientRect();
          const inside = (
            event.clientX >= rect.left &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom
          );
          if (!inside) dialog.close();
        });
      });
    }
  }

  // --- Persistence (Selection + Collapsed Pool Categories) ---
  function loadPreferences() {
    try {
      const saved = JSON.parse(localStorage.getItem(SELECTION_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        const eff = typeof saved.effort === 'string' && saved.effort !== 'default' ? saved.effort : '';
        Object.assign(state.selection, {
          group: typeof saved.group === 'string' ? saved.group : '',
          routeId: typeof saved.routeId === 'string' ? saved.routeId : '',
          modelId: typeof saved.modelId === 'string' ? saved.modelId : '',
          modelName: typeof saved.modelName === 'string' ? saved.modelName : '',
          effort: eff,
          includeContext: saved.includeContext !== false,
        });
      }
    } catch { /* ignore */ }
    try {
      const collapsed = JSON.parse(localStorage.getItem(COLLAPSED_POOLS_KEY) || '[]');
      if (Array.isArray(collapsed)) state.collapsedPools = new Set(collapsed.filter(x => typeof x === 'string'));
    } catch { /* ignore */ }
    try {
      const savedView = localStorage.getItem(ACTIVE_VIEW_KEY);
      if (savedView && VALID_VIEWS.has(savedView)) state.view = savedView;
      const savedSubtab = localStorage.getItem(POOL_SUBTAB_KEY);
      if (savedSubtab === 'pools' || savedSubtab === 'catalog' || savedSubtab === 'quotas') state.poolSubtab = savedSubtab;
      const savedTool = localStorage.getItem(POOLS_TOOL_KEY);
      if (savedTool) state.poolsToolFilter = savedTool;
      const savedChatId = localStorage.getItem(ACTIVE_CHAT_KEY);
      if (savedChatId) state.activeChatId = savedChatId;
    } catch { /* ignore */ }
  }

  let newChatDefaults;
  function restoreChatSelection(chat) {
    newChatDefaults ??= { ...state.selection };
    state.selection = chatSelection(chat, newChatDefaults);
  }

  function saveSelection() {
    if (lastChatTurn(state.activeChat)) return;
    newChatDefaults = { ...state.selection };
    try { localStorage.setItem(SELECTION_KEY, JSON.stringify(state.selection)); } catch { /* ignore */ }
  }

  function togglePoolCollapsed(poolId) {
    if (state.collapsedPools.has(poolId)) state.collapsedPools.delete(poolId);
    else state.collapsedPools.add(poolId);
    try { localStorage.setItem(COLLAPSED_POOLS_KEY, JSON.stringify([...state.collapsedPools])); } catch { /* ignore */ }
  }

  const BILLING_LABELS = {
    subscription: 'Abonelik',
    token_plan: 'Token planı',
    free_credits: 'Ücretsiz kredi',
    free: 'Ücretsiz',
    paid_api: 'Ücretli API',
    unknown: 'Doğrulanmadı',
  };

  function formatResetShort(resetsAt) {
    if (resetsAt == null || resetsAt === '') return '';
    const ms = typeof resetsAt === 'number' && resetsAt < 1e12 ? resetsAt * 1000 : Date.parse(resetsAt);
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toLocaleString(getLang(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function renderInlineQuotaTags(model) {
    const wrap = el('span', { className: 'model-quotas-inline' });
    const qStatus = model?.quotaStatus || model?.quota?.status || '';
    if (qStatus === 'auth_required') {
      wrap.appendChild(el('span', { className: 'q-tag danger', text: '🔒 Giriş gerekli' }));
      return wrap;
    }
    const wins = Array.isArray(model?.quotaWindows) && model.quotaWindows.length
      ? model.quotaWindows.slice(0, 2)
      : (model?.quota?.remainingPercent != null && Number.isFinite(model.quota.remainingPercent)
          ? [{ label: '', remainingPercent: model.quota.remainingPercent, resetsAt: model?.quota?.resetsAt ?? null }]
          : []);
    if (!wins.length) {
      if (qStatus === 'rate_limited') {
        wrap.appendChild(el('span', { className: 'q-tag danger' }, el('strong', { text: 'Kota doldu' })));
      } else if (model?.billing === 'free') {
        wrap.appendChild(el('span', { className: 'q-tag' }, el('strong', { text: 'Ücretsiz' })));
      } else if (model?.billing === 'free_credits') {
        wrap.appendChild(el('span', { className: 'q-tag' }, el('strong', { text: 'Kredi' })));
      }
      return wrap;
    }
    for (const w of wins) {
      const pct = quotaDisplayPercent(w.remainingPercent);
      const cls = { low: 'q-tag danger', mid: 'q-tag warn', ok: 'q-tag' }[quotaLevel(w.remainingPercent)];
      const resetShort = formatResetShort(w.resetsAt);
      const title = `${w.label ? `${w.label} ` : ''}%${pct} kalan${resetShort ? ` · Yenilenme: ${resetShort}` : ''}`;
      wrap.appendChild(el('span', { className: cls, title }, [
        w.label ? `${w.label} ` : '',
        el('strong', { text: `%${pct}` }),
      ]));
    }
    return wrap;
  }

  function findModelObj(routeId, modelId) {
    if (!modelId) return null;
    for (const p of state.pools) {
      const m = (p.models || []).find(x => x.modelId === modelId && (!routeId || x.routeId === routeId));
      if (m) return m;
    }
    return state.models.find(x => x.modelId === modelId && (!routeId || x.routeId === routeId)) || null;
  }

  function findRouteMeta(routeId) {
    if (!routeId) return null;
    const q = (state.quotas || []).find(x => x.routeId === routeId);
    const c = (state.connections || []).find(x => x.id === routeId);
    if (!q && !c) return null;
    return {
      toolLabel: q?.toolLabel || c?.adapter || q?.adapter || '',
      email: q?.email || c?.email || '',
      accountLabel: q?.accountLabel || c?.accountLabel || '',
      account: c?.account || q?.account || '',
      billing: c?.billing || q?.billing || '',
    };
  }

  function resizePrompt() {
    if (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')) return;
    const input = $('prompt-input');
    input.style.height = 'auto';
    input.style.height = `${Math.min(180, Math.max(36, input.scrollHeight))}px`;
  }

  function updateSendButton() {
    const btn = $('send-btn');
    const input = $('prompt-input');
    if (!btn || !input) return;
    const hasContent = input.value.trim().length > 0 || state.pendingAttachments.length > 0;
    btn.disabled = state.sending || drafts.forChat(state.activeChatId).reading > 0 || !hasContent || Boolean(remoteSendBlock(state));
    btn.classList.toggle('sending', state.sending);
    btn.setAttribute('aria-busy', String(state.sending));
  }

  // --- Universal Clipboard Helper (works on HTTPS, localhost, AND HTTP Tailscale mobile) ---
  async function copyText(text) {
    const value = String(text ?? '');
    if (!value) throw new Error('Kopyalanacak metin yok.');
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return;
      } catch { /* fall through to textarea fallback */ }
    }
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('Tarayıcı panoya kopyalamaya izin vermedi.');
  }

  // --- Document Viewer & Downloader ---
  function downloadTextFile(filename, content) {
    const blob = new Blob([String(content || '')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'cikti.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openDocumentViewer(name, content) {
    state.activeDoc = { name: name || 'dokuman.md', content: String(content || '') };
    $('doc-dialog-title').textContent = state.activeDoc.name;
    const body = $('doc-dialog-body');
    const isMd = /\.(?:md|markdown)$/i.test(state.activeDoc.name);
    body.replaceChildren(isMd
      ? renderMarkdown(state.activeDoc.content)
      : el('pre', { className: 'code-block', text: state.activeDoc.content }));
    const dlg = $('doc-dialog');
    if (!dlg.open) dlg.showModal();
  }

  async function openWorkspaceFile(workspace, filePath) {
    if (!workspace || !filePath) return;
    try {
      const res = await api(`/r/file?workspace=${encodeURIComponent(workspace)}&file=${encodeURIComponent(filePath)}`);
      openDocumentViewer(res.name || filePath, res.content || '');
      if (res.truncated) toast('Büyük dosyanın ilk 512 KiB bölümü gösteriliyor.');
    } catch (err) { toast(err.message, true); }
  }

  // --- Document Attachments in Composer ---
  function renderAttachmentsStrip() {
    const strip = $('attachments-strip');
    strip.replaceChildren();
    strip.hidden = !state.pendingAttachments.length;
    state.pendingAttachments.forEach((att, idx) => {
      strip.appendChild(el('div', { className: 'att-chip' }, [
        el('button', {
          type: 'button',
          className: 'att-chip-name',
          style: 'border:0;background:transparent;padding:0;text-align:left',
          title: `${att.name} (${formatBytes(att.size)}) — Önizle`,
          text: `📄 ${att.name} (${formatBytes(att.size)})`,
          onClick: () => openDocumentViewer(att.name, att.content),
        }),
        el('button', {
          type: 'button',
          className: 'att-chip-rm',
          'aria-label': 'Dokümanı kaldır',
          text: '✕',
          onClick: () => {
            state.pendingAttachments.splice(idx, 1);
            renderAttachmentsStrip();
            updateSendButton();
          },
        }),
      ]));
    });
    updateSendButton();
  }

  function renderDraft() {
    const input = $('prompt-input');
    input.value = drafts.forChat(state.activeChatId).text;
    renderAttachmentsStrip();
    resizePrompt();
  }

  async function addFilesAsAttachments(fileList) {
    const draft = drafts.forChat(state.activeChatId);
    draft.reading++;
    updateSendButton();
    try {
      for (const file of Array.from(fileList || [])) {
        try {
          const text = await file.text();
          if (text.includes('\u0000')) {
            toast(`"${file.name}" metin tabanlı bir doküman değil.`, true);
            continue;
          }
          draft.attachments.push({ name: file.name, size: file.size, content: text });
        } catch {
          toast(`"${file.name}" okunamadı.`, true);
        }
      }
    } finally {
      draft.reading--;
      if (drafts.forChat(state.activeChatId) === draft) renderAttachmentsStrip();
    }
  }

  // --- Safe Markdown DOM Renderer (zero innerHTML) ---
  function renderInline(text) {
    const frag = document.createDocumentFragment();
    const parts = String(text || '').split(/(`[^`]+`)/g);
    for (const part of parts) {
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        frag.appendChild(el('code', { className: 'md-inline-code', text: part.slice(1, -1) }));
      } else if (part) {
        frag.appendChild(document.createTextNode(part));
      }
    }
    return frag;
  }

  function renderMarkdown(text) {
    const root = el('div', { className: 'md-content', 'data-no-i18n': true });
    const raw = String(text || '');
    if (!raw.trim()) return root;

    const segments = raw.split(/(```[\s\S]*?```)/g);
    for (const seg of segments) {
      if (!seg) continue;
      if (seg.startsWith('```') && seg.endsWith('```') && seg.length >= 6) {
        const inner = seg.slice(3, -3);
        const firstNl = inner.indexOf('\n');
        const lang = firstNl >= 0 ? inner.slice(0, firstNl).trim() : '';
        const code = firstNl >= 0 ? inner.slice(firstNl + 1) : inner;
        const ext = lang && /^[a-z0-9]+$/i.test(lang) ? lang : 'txt';
        const copyBtn = el('button', {
          type: 'button',
          className: 'code-copy-btn',
          text: 'Kopyala',
          onClick: async () => {
            try {
              await copyText(code);
              copyBtn.textContent = 'Kopyalandı';
              setTimeout(() => { copyBtn.textContent = 'Kopyala'; }, 1500);
            } catch { toast('Kopyalanamadı', true); }
          },
        });
        const dlBtn = el('button', {
          type: 'button',
          className: 'code-copy-btn',
          text: '⬇ İndir',
          onClick: () => downloadTextFile(`cikti.${ext}`, code),
        });
        root.appendChild(el('div', { className: 'code-card' }, [
          el('div', { className: 'code-card-head' }, [
            el('span', { text: lang || 'kod' }),
            el('span', { className: 'inline-btn-group' }, [copyBtn, dlBtn]),
          ]),
          el('pre', {}, el('code', { text: code })),
        ]));
        continue;
      }

      const lines = seg.split('\n');
      let listEl = null;
      let paraLines = [];

      const flushPara = () => {
        if (!paraLines.length) return;
        const p = el('p');
        p.appendChild(renderInline(paraLines.join('\n')));
        root.appendChild(p);
        paraLines = [];
      };
      const flushList = () => { listEl = null; };

      for (const line of lines) {
        const heading = /^(#{1,4})\s+(.*)$/.exec(line);
        const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
        if (!line.trim()) {
          flushPara();
          flushList();
        } else if (heading) {
          flushPara();
          flushList();
          const h = el(heading[1].length <= 2 ? 'h3' : 'h4');
          h.appendChild(renderInline(heading[2]));
          root.appendChild(h);
        } else if (bullet) {
          flushPara();
          if (!listEl) {
            listEl = el('ul');
            root.appendChild(listEl);
          }
          const li = el('li');
          li.appendChild(renderInline(bullet[1]));
          listEl.appendChild(li);
        } else {
          flushList();
          paraLines.push(line);
        }
      }
      flushPara();
    }
    return root;
  }

  // --- View Switching & Mobile Back-Gesture History Management ---
  function pushHistoryGuard(tag) {
    try { history.pushState({ capRemote: true, tag }, ''); } catch { /* ignore */ }
  }

  function switchView(view, { fromPopstate = false } = {}) {
    const nextView = VALID_VIEWS.has(view) ? view : 'chat';
    const prev = state.view;
    state.view = nextView;
    try { localStorage.setItem(ACTIVE_VIEW_KEY, nextView); } catch { /* ignore */ }
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${nextView}`));
    document.querySelectorAll('[data-view]').forEach(btn => {
      const isActive = btn.dataset.view === nextView;
      btn.classList.toggle('active', isActive);
      if (isActive) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    const settingsBtn = $('topbar-settings-btn');
    if (settingsBtn) {
      const isSettings = nextView === 'settings';
      settingsBtn.classList.toggle('active', isSettings);
      settingsBtn.setAttribute('aria-pressed', String(isSettings));
    }
    const isChat = nextView === 'chat';
    $('topbar-back-btn').hidden = isChat;
    $('topbar-brand-icon').hidden = !isChat;
    if (nextView === 'chats') renderChatGroups($('mobile-chat-list'), true);
    if (nextView === 'calls') renderCallsView();
    if (nextView === 'pools') renderPoolsView();
    if (nextView === 'settings') renderSettingsView();
    if (nextView === 'calls' || nextView === 'pools' || nextView === 'settings') void refreshState(false);
    if (!fromPopstate && nextView !== prev) pushHistoryGuard(`view:${nextView}`);
  }

  function initMobileBackNavigation() {
    try {
      history.replaceState({ capRemote: true, tag: 'root' }, '');
      history.pushState({ capRemote: true, tag: 'view:chat' }, '');
    } catch { /* ignore */ }
    window.addEventListener('popstate', () => {
      // 1. If any dialog is open, Back closes the dialog cleanly instead of leaving the app.
      const openDialogs = [...document.querySelectorAll('dialog[open]')];
      if (openDialogs.length) {
        openDialogs[openDialogs.length - 1].close();
        pushHistoryGuard(`view:${state.view}`);
        return;
      }
      // 2. If on another view (Sohbetler / Çağrılar / Havuzlar / Ayarlar), Back returns to Chat.
      if (state.view !== 'chat') {
        switchView('chat', { fromPopstate: true });
        pushHistoryGuard('view:chat');
        return;
      }
      // 3. On mobile layouts (< 860px) inside Chat, switch to Chats once without trapping desktop Back.
      if (window.innerWidth < 860) {
        switchView('chats', { fromPopstate: true });
      }
    });
  }

  // --- Rendering Topbar, Composer Inline Model & Workspace Strip ---
  function renderTopbarAndStatus() {
    const running = state.availability === 'ready' && state.poolHealth?.status === 'ok';
    const active = running ? Number(state.poolHealth.active || 0) : 0;
    const block = remoteSendBlock(state);
    const availabilityNote = {
      loading: 'Havuz modelleri yükleniyor…',
      unreachable: 'Servise ulaşılamıyor.',
      unavailable: 'Havuz modelleri yüklenemedi.',
      stopped: 'Servis kapalı',
      missing: 'Seçili model bu havuzda yok.',
      empty: 'Havuzda model yok.',
    }[block];
    $('pool-dot').className = `status-dot ${running ? 'ok' : block === 'loading' ? 'warn' : 'danger'}`;
    $('pool-chip-label').textContent = running ? (active > 0 ? `Pool (${active})` : 'Pool') :
      block === 'stopped' ? 'Kapalı' : 'Bağlantı';
    $('sidebar-pool-status').textContent = running
      ? `v${state.poolHealth.version || '?'} · ${state.poolHealth.models || 0} model`
      : availabilityNote;
    $('pool-offline-banner').hidden = block !== 'stopped';
    $('composer-availability').hidden = !block || block === 'stopped';
    const note = $('composer-availability-note');
    if (note.dataset.source !== block) {
      note.dataset.source = block;
      note.textContent = availabilityNote || '';
    }
    $('composer-open-pools-btn').hidden = !['missing', 'empty', 'unavailable'].includes(block);
    for (const prompt of document.querySelectorAll('.quick-prompt-chip')) prompt.hidden = Boolean(block);
    renderPoolControls();
    const httpsBanner = $('https-upgrade-banner');
    if (httpsBanner) {
      let dismissed = false;
      try { dismissed = sessionStorage.getItem('remote-https-dismissed') === '1'; } catch { /* ignore */ }
      httpsBanner.hidden = dismissed || !shouldOfferHttpsUpgrade();
    }

    const navBadge = $('nav-active-badge');
    navBadge.hidden = active <= 0;
    navBadge.textContent = String(active);
    $('bnav-active-badge').hidden = active <= 0;

    const ws = state.activeChat?.workspace || '';
    $('topbar-chat-title').toggleAttribute('data-no-i18n', Boolean(state.activeChat?.messages?.length || (state.activeChat?.title && state.activeChat.title !== 'Yeni sohbet')));
    $('topbar-chat-title').textContent = state.activeChat?.title || 'Yeni sohbet';
    $('topbar-chat-sub').textContent = ws ? folderName(ws) : 'Projesiz sohbet';

    // Inline Antigravity-style Model Button inside Composer Bottom-Left
    // Priority on small/mobile screens: Model Name + Effort ("Gemini 4 Argon — High") ALWAYS visible;
    // provider and quota show cleanly on wider screens and inside the picker dialog.
    const sel = state.selection;
    const poolObj = state.pools.find(p => p.id === sel.group);
    const poolLabel = poolObj?.label || sel.group;
    let title = 'Otomatik Model';
    let effortText = '';
    let providerText = poolLabel ? `· ${poolLabel}` : '';
    let quotaText = '';
    let dotClass = block ? 'mini-dot warn' : 'mini-dot ok';

    if (sel.modelId) {
      const found = findModelObj(sel.routeId, sel.modelId);
      title = cleanDisplayName(found?.name || sel.modelName || sel.modelId, sel.modelId);
      const effLabel = effortShortLabel(sel.effort);
      if (effLabel) effortText = `— ${effLabel}`;
      providerText = found?.toolLabel ? `· ${found.toolLabel}` : '';
      if (found?.quotaWindows?.length) {
        quotaText = `· ${found.quotaWindows.slice(0, 2).map(w => `${w.label} %${quotaDisplayPercent(w.remainingPercent)}`).join(' ')}`;
      } else if (found?.quota?.remainingPercent != null) {
        quotaText = `· %${quotaDisplayPercent(found.quota.remainingPercent)}`;
      }
      const minPct = found?.quota?.remainingPercent;
      if (!block && minPct != null) dotClass = { low: 'mini-dot danger', mid: 'mini-dot warn', ok: 'mini-dot ok' }[quotaLevel(minPct)];
    }
    $('model-pill-dot').className = dotClass;
    $('model-pill-name').toggleAttribute('data-no-i18n', Boolean(sel.modelId));
    $('model-pill-name').textContent = title;
    const effEl = $('model-pill-effort');
    if (effEl) {
      effEl.textContent = effortText;
      effEl.hidden = !effortText;
    }
    const provEl = $('model-pill-provider');
    if (provEl) {
      provEl.textContent = providerText;
      provEl.hidden = !providerText;
    }
    const metaEl = $('model-pill-meta');
    if (metaEl) {
      metaEl.textContent = quotaText;
      metaEl.hidden = !quotaText;
    }
    const pillBtn = $('model-pill-btn');
    if (pillBtn) pillBtn.title = [sel.modelId ? title : translateText(title), effortText].filter(Boolean).join(' ');

    const ctxBtn = $('context-toggle-btn');
    ctxBtn.classList.toggle('active', sel.includeContext);
    ctxBtn.setAttribute('aria-pressed', String(sel.includeContext));
    const turn = lastChatTurn(state.activeChat);
    const unavailable = ['changed', 'unavailable'].includes(turn?.sessionStatus);
    const waiting = turn && !TERMINAL_STATES.has(turn.state);
    const sameNativeSession = Boolean(state.activeChat?.nativeSession?.sessionId && !unavailable && !waiting &&
      (!turn?.resumedSession || turn.sessionStatus === 'confirmed'));
    $('context-toggle-label').textContent = !sel.includeContext ? 'Bağlam: Kapalı'
      : unavailable ? sessionLabel(turn.sessionStatus)
      : waiting ? 'Bağlam: Sırada'
      : sameNativeSession ? 'Bağlam: Aynı Oturum'
      : turn ? 'Bağlam: Takip' : 'Bağlam: Yeni sohbet';
    ctxBtn.title = !sel.includeContext ? 'Önceki sohbet bağlamı gönderilmez'
      : unavailable ? 'Oturum kullanılamıyor. Yeni sohbet açın.'
      : turn ? 'Yalnızca yeni mesaj ve yeni ekler iletilir. Önceki tur açıksa mesaj sırada bekler.'
      : 'İlk mesaj yeni bir CLI oturumu başlatır.';
    updateSendButton();
  }

  function renderWorkspaceStrip() {
    const ws = state.activeChat?.workspace || '';
    const pill = $('folder-picker-btn');
    pill.classList.toggle('has-project', Boolean(ws));
    const icon = $('current-folder-icon');
    if (icon) icon.dataset.mode = ws ? 'folder' : 'chat';
    $('current-folder-label').textContent = ws ? folderName(ws) : 'Projesiz (Sohbet)';
    pill.title = ws || 'Proje klasörü seçin (seçilmezse sohbet modunda çalışır)';
  }

  // --- Grouped Chats by Project Folder ---
  function renderChatGroups(container, isMobileView = false) {
    if (!container) return;
    container.replaceChildren();

    const groups = new Map();
    groups.set('', []);
    for (const dir of [...state.sharedFolders, ...state.favoriteFolders]) {
      if (typeof dir === 'string' && dir && dir !== '[object Object]' && !groups.has(dir)) groups.set(dir, []);
    }
    for (const chat of state.chats) {
      const key = (typeof chat.workspace === 'string' && chat.workspace !== '[object Object]') ? chat.workspace : '';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(chat);
    }

    for (const [folderPath, chats] of groups.entries()) {
      const groupWrap = el('div', { className: isMobileView ? 'panel-card chat-folder-group' : 'chat-folder-group' });
      const head = el('div', { className: 'chat-folder-head' }, [
        el('div', { className: 'chat-folder-name', title: folderPath || 'Proje klasörü olmadan sohbetler' }, [
          svgMiniIcon(folderPath ? 'folder' : 'chat'),
          el('span', { 'data-no-i18n': Boolean(folderPath), text: folderPath ? folderName(folderPath) : 'Projesiz Sohbetler' }),
        ]),
        el('button', {
          type: 'button',
          className: 'folder-add-chat-btn',
          title: folderPath ? `${folderName(folderPath)} içinde yeni sohbet` : 'Yeni projesiz sohbet',
          'aria-label': folderPath ? `${folderName(folderPath)} içinde yeni sohbet` : 'Yeni projesiz sohbet',
          text: '+',
          onClick: () => {
            switchView('chat');
            void createNewChat(folderPath);
          },
        }),
      ]);
      groupWrap.appendChild(head);

      if (!chats.length) {
        groupWrap.appendChild(el('div', { className: 'chat-item-meta chat-empty-meta', text: 'Henüz sohbet yok' }));
      } else {
        const list = el('ul', { className: 'chat-folder-list', role: 'list' });
        for (const chat of chats) {
          list.appendChild(el('li', { className: `chat-item${chat.id === state.activeChatId ? ' active' : ''}` }, [
            el('button', {
              type: 'button',
              className: 'chat-item-main',
              'aria-current': chat.id === state.activeChatId ? 'true' : null,
              onClick: () => {
                switchView('chat');
                void openChat(chat.id);
              },
            }, [
              el('div', { className: 'chat-item-title', 'data-no-i18n': Boolean(chat.messageCount || (chat.title && chat.title !== 'Yeni sohbet')), text: chat.title || 'Yeni sohbet' }),
              el('div', { className: 'chat-item-meta', text: `${chat.messageCount || 0} mesaj · ${formatTime(chat.updatedAt)}` }),
            ]),
            el('button', {
              type: 'button',
              className: 'chat-del-btn',
              'aria-label': `${chat.title || 'Bu sohbet'} sohbetini kaldır`,
              title: 'Sohbeti kaldır',
              onClick: async e => {
                e.stopPropagation();
                const confirmed = await askConfirm({
                  title: 'Sohbeti kaldır',
                  message: `"${chat.title || 'Bu sohbet'}" sohbetini kaldırmak istiyor musunuz? Bu işlem geri alınamaz.`,
                  confirmLabel: 'Kaldır',
                  danger: true,
                });
                if (!confirmed) return;
                try {
                  await api(`/r/chats/${encodeURIComponent(chat.id)}`, { method: 'DELETE' });
                  drafts.discard(chat.id);
                  state.pendingSends.delete(chat.id);
                  if (state.activeChatId === chat.id) {
                    navigation++;
                    closeAllStreams();
                    state.activeChatId = null;
                    renderDraft();
                    state.activeChat = null;
                    restoreChatSelection(null);
                    try { localStorage.removeItem(ACTIVE_CHAT_KEY); } catch { /* ignore */ }
                    renderTopbarAndStatus();
                    renderWorkspaceStrip();
                    renderMessages(false);
                  }
                  await refreshState(false);
                  toast('Sohbet kaldırıldı.');
                } catch (err) { toast(err.message, true); }
              },
            }, [makeTrashIcon()]),
          ]));
        }
        groupWrap.appendChild(list);
      }
      container.appendChild(groupWrap);
    }
  }

  function renderChatList() {
    renderChatGroups($('chat-list'), false);
    if (state.view === 'chats') renderChatGroups($('mobile-chat-list'), true);
  }

  // --- Messages Rendering (with Tool + Subscription + Document Preview/Download) ---
  function describeQueueReason(queueReason, workspace) {
    const folder = workspace ? folderName(workspace) : 'bu klasör';
    if (queueReason === 'WORKSPACE_REVIEW_REQUIRED') {
      return `⏳ "${folder}" önceki bir dosya düzenleme çağrısı nedeniyle inceleme kilidinde. Kilidi kaldırdığınızda bekleyen çağrılar başlar.`;
    }
    if (queueReason === 'WORKSPACE_BUSY') {
      return `⏳ "${folder}" içinde şu anda başka bir dosya düzenleme çağrısı çalışıyor; dosya çakışmasını önlemek için sıraya alındı. Farklı klasörler veya salt okuma/sohbet çağrıları paralel çalışır.`;
    }
    return '⏳ Çağrı başlatılmak üzere sırada bekliyor…';
  }

  async function resolveReviewLock(taskId, reloadChat = false) {
    try {
      await api(`/r/tasks/${encodeURIComponent(taskId)}/resolve`, { method: 'POST', body: {} });
      toast('İnceleme kilidi kaldırıldı, bekleyen çağrılar başlatılıyor.');
      if (reloadChat && state.activeChatId) await openChat(state.activeChatId);
      await refreshState(false);
    } catch (err) { toast(err.message, true); }
  }

  function renderAssistantBubble(msg, prevUserMsg = null) {
    const [stateLabel, stateCls] = STATE_LABELS[msg.state] || [msg.state || 'Bekliyor', 'badge'];
    const isActive = msg.taskId && !TERMINAL_STATES.has(msg.state);
    const liveMeta = findRouteMeta(msg.routeId);
    const toolName = msg.toolLabel || liveMeta?.toolLabel || '';
    const subName = subscriptionText({ accountLabel: liveMeta?.accountLabel || msg.accountLabel, email: msg.email || liveMeta?.email, toolLabel: toolName });
    const canRetry = !isActive && msg.kind !== 'write' && ['timed_out', 'failed', 'cancelled'].includes(msg.state) && prevUserMsg && (prevUserMsg.text || prevUserMsg.attachments?.length);

    const statusBadge = el('span', { className: `badge ${stateCls}` }, [
      isActive ? el('span', { className: 'pulse-dot' }) : null,
      stateLabel,
    ]);

    const isRawReportJson = (text, report) => {
      if (!report || !text) return false;
      const trimmed = String(text).trim();
      if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
      try {
        const parsed = JSON.parse(trimmed);
        return Boolean(parsed && typeof parsed === 'object' && 'status' in parsed && 'summary' in parsed);
      } catch { return false; }
    };

    const headRight = el('div', { className: 'topbar-right' }, [
      statusBadge,
      msg.state === 'needs_review' && msg.taskId ? el('button', {
        type: 'button',
        className: 'btn btn-primary btn-sm',
        text: '✓ İncelemeyi Kapat',
        onClick: () => void resolveReviewLock(msg.taskId, true),
      }) : null,
      canRetry ? el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        text: '↻ Tekrar Dene',
        onClick: () => void submitPromptPayload(prevUserMsg.text || '', prevUserMsg.attachments || []),
      }) : null,
      isActive ? el('button', {
        type: 'button',
        className: 'btn btn-danger btn-sm',
        text: msg.state === 'queued' ? 'Sıradan çıkar' : 'Durdur',
        onClick: async () => {
          try {
            await api(`/r/tasks/${encodeURIComponent(msg.taskId)}/cancel`, { method: 'POST', body: {} });
            toast('İptal isteği gönderildi.');
          } catch (err) { toast(err.message, true); }
        },
      }) : null,
      msg.taskId ? el('button', {
        type: 'button',
        className: 'btn btn-ghost btn-sm',
        text: 'Detay',
        onClick: () => void openTaskInspector(msg.taskId),
      }) : null,
    ]);

    const cleanModelLabel = cleanDisplayName(msg.reportedModel || msg.modelId || 'Otomatik', msg.modelId);
    const effLabel = effortShortLabel(msg.effort);
    const modelText = effLabel ? `${cleanModelLabel} — ${effLabel}` : cleanModelLabel;

    const bodyNodes = [
      el('div', { className: 'msg-head' }, [
        el('div', { className: 'msg-model-stack' }, [
          el('span', { className: 'msg-model-tag', text: modelText }),
          toolName ? el('span', { className: 'tool-pill', text: toolName }) : null,
          subName ? el('span', { className: 'sub-pill', title: subName, text: subName }) : null,
          msg.resumedSession || msg.sessionStatus === 'changed'
            ? el('span', { className: 'badge', text: sessionLabel(msg.sessionStatus) || 'Takip mesajı' }) : null,
        ]),
        headRight,
      ]),
    ];
    if (msg.timing) bodyNodes.push(el('span', { className: 'call-duration', text: timingSummary(msg) }));
    if (msg.queueReason === 'SESSION_BUSY') bodyNodes.push(el('p', { className: 'muted', text: 'Önceki tur kapanınca bu oturuma gönderilecek.' }));
    if (msg.queueReason === 'MEMORY_PRESSURE' || msg.queueReason === 'CAPACITY_LIMIT') bodyNodes.push(el('p', { className: 'muted', text: 'Boş çalışma kapasitesi bekleniyor.' }));
    if (msg.progressUnknown) bodyNodes.push(el('p', { className: 'muted', text: 'Son CLI çıktısı eski. Süreç açık, ilerleme doğrulanamadı.' }));

    if (msg.error) {
      const friendlyErr = msg.error === 'WORK_INCOMPLETE' && msg.report?.blockers?.length
        ? `Görev tamamlanmadı: ${msg.report.blockers.join(' · ')}`
        : cleanErrorMessage(msg.errorDetail || msg.error, msg.error);
      bodyNodes.push(el('div', { className: 'error-box', text: friendlyErr }));
    }

    const rawOutput = msg.result || msg.text || '';
    const hideRawJson = isRawReportJson(rawOutput, msg.report);
    const displayText = hideRawJson ? (msg.report?.summary || '') : rawOutput;
    const msgWorkspace = msg.workspace || state.activeChat?.workspace || '';

    if (msg.state === 'queued') {
      const qChildren = [el('div', { text: describeQueueReason(msg.queueReason, msgWorkspace) })];
      if (msg.queueReason === 'WORKSPACE_REVIEW_REQUIRED' && msg.blockedBy) {
        qChildren.push(el('div', { className: 'btn-row', style: 'margin-top:0' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-primary btn-sm',
            text: '🔓 Proje Kilidini Aç',
            onClick: () => void resolveReviewLock(msg.blockedBy, true),
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            text: 'Engelleyen Çağrıyı Gör',
            onClick: () => void openTaskInspector(msg.blockedBy),
          }),
        ]));
      }
      bodyNodes.push(el('div', { className: 'queue-box' }, qChildren));
    } else if (displayText) {
      bodyNodes.push(renderMarkdown(displayText));
    } else if (isActive) {
      const stepLine = latestProgressStep(msg.events);
      bodyNodes.push(el('p', {
        className: 'muted',
        text: stepLine ? `⚡ ${stepLine}` : 'Ajan çalışıyor, adımlar canlı olarak izleniyor…',
      }));
    }

    if (msg.report && (msg.report.files?.length || msg.report.checks?.length || (!hideRawJson && msg.report.summary && msg.report.summary !== displayText))) {
      const reportChildren = [];
      if (!hideRawJson && msg.report.summary && msg.report.summary !== displayText) {
        reportChildren.push(el('div', { 'data-no-i18n': true, text: msg.report.summary }));
      }
      if (Array.isArray(msg.report.checks) && msg.report.checks.length) {
        reportChildren.push(el('div', { className: 'report-files' }, msg.report.checks.slice(0, 12).map(ch =>
          el('span', { className: 'file-pill', text: `${ch.outcome === 'passed' ? '✓' : ch.outcome === 'failed' ? '✕' : '○'} ${ch.command}` }),
        )));
      }
      if (Array.isArray(msg.report.files) && msg.report.files.length) {
        reportChildren.push(el('div', { className: 'report-files' }, msg.report.files.slice(0, 20).map(f => {
          const fPath = typeof f === 'string' ? f : (f.path || '');
          const label = `${f.status ? `${f.status} ` : ''}📄 ${fPath}`;
          return msgWorkspace && fPath
            ? el('button', {
                type: 'button',
                className: 'file-pill-btn',
                title: 'Dosyayı önizle / indir',
                text: label,
                onClick: () => void openWorkspaceFile(msgWorkspace, fPath),
              })
            : el('span', { className: 'file-pill', text: label });
        })));
      }
      if (reportChildren.length) bodyNodes.push(el('div', { className: 'report-box' }, reportChildren));
    }

    if (Array.isArray(msg.events) && msg.events.length) {
      const formatted = msg.events.slice(-12).map(formatEventLine).filter(Boolean);
      if (formatted.length) {
        bodyNodes.push(el('details', { className: 'events-details', ...(isActive ? { open: true } : {}) }, [
          el('summary', { text: `Adımlar & olaylar (${msg.events.length})` }),
          el('ul', { className: 'events-list' }, formatted.map(line => el('li', { text: line }))),
        ]));
      }
    }

    if (displayText) {
      bodyNodes.push(el('div', { className: 'msg-doc-actions' }, [
        el('button', {
          type: 'button',
          className: 'mini-action-btn',
          text: '📋 Kopyala',
          onClick: async () => {
            try { await copyText(displayText); toast('Yanıt kopyalandı.'); }
            catch { toast('Kopyalanamadı.', true); }
          },
        }),
        el('button', {
          type: 'button',
          className: 'mini-action-btn',
          text: '👁️ Doküman Gör',
          onClick: () => openDocumentViewer(`${(msg.reportedModel || msg.modelId || 'yanit').replace(/[^a-z0-9._-]/gi, '_')}.md`, displayText),
        }),
        el('button', {
          type: 'button',
          className: 'mini-action-btn',
          text: '⬇ .md İndir',
          onClick: () => downloadTextFile(`${(msg.reportedModel || msg.modelId || 'yanit').replace(/[^a-z0-9._-]/gi, '_')}.md`, displayText),
        }),
      ]));
    }

    return el('article', { className: 'msg msg-assistant' }, [
      el('div', { className: 'msg-bubble' }, bodyNodes),
      el('div', { className: 'msg-meta', text: [toolName, subName, formatTime(msg.createdAt || msg.at)].filter(Boolean).join(' · ') }),
    ]);
  }

  function renderMessages(scrollToBottom = false) {
    const messages = state.activeChat?.messages || [];
    $('empty-chat-state').hidden = messages.length > 0;
    const list = $('messages-list');
    list.replaceChildren();

    let lastUserMsg = null;
    for (const msg of messages) {
      if (msg.role === 'user') {
        lastUserMsg = msg;
        const bubbleChildren = [];
        if (msg.text) bubbleChildren.push(el('div', { 'data-no-i18n': true, text: msg.text }));
        if (Array.isArray(msg.attachments) && msg.attachments.length) {
          bubbleChildren.push(el('div', { className: 'report-files', style: 'margin-top:6px' }, msg.attachments.map(att =>
            el('button', {
              type: 'button',
              className: 'file-pill-btn',
              text: `📄 ${att.name} (${formatBytes(att.size)})`,
              onClick: () => openDocumentViewer(att.name, att.content || '(Önizleme yok)'),
            }),
          )));
        }
        list.appendChild(el('article', { className: 'msg msg-user' }, [
          el('div', { className: 'msg-bubble' }, bubbleChildren),
          el('div', { className: 'msg-meta', text: [
            msg.workspace ? `📁 ${folderName(msg.workspace)}` : '💬 Sohbet',
            msg.includeContext === false ? 'Sıfır bağlam' : '',
            formatTime(msg.createdAt || msg.at),
          ].filter(Boolean).join(' · ') }),
        ]));
      } else {
        list.appendChild(renderAssistantBubble(msg, lastUserMsg));
      }
    }

    if (scrollToBottom) {
      const feed = $('messages-feed');
      feed.scrollTop = feed.scrollHeight;
    }
  }

  // --- Calls View (Grouped by Conversation Session, with Clear History + Delete + Pills) ---
  function buildRemoteCallBody(task, { turnNumber = 0, totalTurns = 1 } = {}) {
    const [label, cls] = STATE_LABELS[task.state] || [task.state || '?', 'badge'];
    const active = !TERMINAL_STATES.has(task.state);
    const subName = subscriptionText(task);
    const convShort = (task.conversationId || '').slice(0, 8);
    return [
      el('div', { className: 'card-row' }, [
        el('div', { className: 'call-item-main' }, [
          el('div', { className: 'msg-model-stack' }, [
            totalTurns > 1 ? el('span', { className: 'badge session-turn-badge', text: `Tur ${turnNumber}` }) : null,
            el('strong', { text: cleanDisplayName(task.reportedModel || task.modelId || task.routeId || 'Görev', task.modelId) }),
            task.toolLabel ? el('span', { className: 'tool-pill', text: task.toolLabel }) : null,
            subName ? el('span', { className: 'sub-pill', text: subName }) : null,
            totalTurns === 1 && convShort ? el('span', { className: 'badge session-id-badge', text: `Oturum ${convShort}` }) : null,
          ]),
          el('p', { className: 'muted', text: `${task.workspace ? folderName(task.workspace) : 'Sohbet'}${task.clientLabel ? ` · ${task.clientLabel}` : ''}` }),
        ]),
        el('span', { className: `badge ${cls}` }, [active ? el('span', { className: 'pulse-dot' }) : null, label]),
      ]),
      task.timing ? el('span', { className: 'call-duration', text: timingSummary(task) }) : null,
      task.state === 'queued' ? el('div', { className: 'queue-box' }, [
        el('div', { text: describeQueueReason(task.queueReason, task.workspace) }),
      ]) : null,
      active && latestProgressStep(task.events) ? el('p', { className: 'muted mt-sm', text: latestProgressStep(task.events) }) : null,
      task.result ? el('p', { className: 'muted mt-sm', text: String(task.result).slice(0, 180) }) : null,
      task.error ? el('div', { className: 'error-box mt-sm', text: cleanErrorMessage(task.errorDetail || task.error, task.error) }) : null,
      el('div', { className: 'btn-row' }, [
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'İncele', onClick: () => void openTaskInspector(task.id) }),
        task.state === 'needs_review' ? el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          text: '✓ İncelemeyi Kapat',
          onClick: () => void resolveReviewLock(task.id, false),
        }) : null,
        task.state === 'queued' && task.queueReason === 'WORKSPACE_REVIEW_REQUIRED' && task.blockedBy ? el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          text: '🔓 Engelleyen Kilidi Aç',
          onClick: () => void resolveReviewLock(task.blockedBy, false),
        }) : null,
        active ? el('button', {
          type: 'button',
          className: 'btn btn-danger btn-sm',
          text: 'İptal Et',
          onClick: async () => {
            try {
              await api(`/r/tasks/${encodeURIComponent(task.id)}/cancel`, { method: 'POST', body: {} });
              toast('Görev iptal ediliyor.');
              await refreshState(false);
            } catch (err) { toast(err.message, true); }
          },
        }) : el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          text: 'Sil',
          onClick: async () => {
            try {
              await api(`/r/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' });
              toast('Çağrı kaydı silindi.');
              await refreshState(false);
            } catch (err) { toast(err.message, true); }
          },
        }),
      ]),
    ];
  }

  function renderCallsView() {
    const container = $('calls-list');
    container.replaceChildren();
    if (!state.tasks.length) {
      const online = state.poolHealth?.status === 'ok';
      container.appendChild(el('div', { className: 'empty-card' }, [
        el('div', { className: 'empty-card-title', text: online ? 'Henüz çağrı kaydı yok' : 'CLI Agent Pool servisi kapalı' }),
        el('p', { className: 'empty-card-desc', text: online ? 'Sohbet ekranından bir mesaj gönderdiğinizde veya dış istemciler görev başlattığında çağrılar burada listelenir.' : 'Çağrıları görüntülemek ve yeni görev göndermek için arka plan servisini başlatın.' }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-sm mt-sm',
          text: online ? 'Sohbete git' : 'Servisi Başlat',
          onClick: () => {
            if (online) switchView('chat');
            else void controlPool('start');
          },
        }),
      ]));
      return;
    }
    const groups = groupTasksByConversation(state.tasks);
    for (const group of groups) {
      if (group.turns.length === 1) {
        container.appendChild(el('div', { className: 'panel-card' }, buildRemoteCallBody(group.turns[0])));
        continue;
      }
      const latest = group.latestTask;
      const [label, cls] = STATE_LABELS[group.aggregateState] || [group.aggregateState || '?', 'badge'];
      const subName = subscriptionText(latest);
      const details = document.createElement('details');
      details.className = `panel-card session-group${group.hasActive ? ' is-active' : ''}`;
      details.dataset.conversationId = group.conversationId;
      details.open = state.openCallSessions.has(group.conversationId)
        ? state.openCallSessions.get(group.conversationId)
        : group.hasActive;
      details.addEventListener('toggle', () => {
        state.openCallSessions.set(group.conversationId, details.open);
      });
      details.appendChild(el('summary', { className: 'session-group-summary' }, [
        el('div', { className: 'call-item-main' }, [
          el('div', { className: 'msg-model-stack' }, [
            el('span', { className: 'session-chevron', 'aria-hidden': 'true' }),
            el('strong', { text: cleanDisplayName(latest.reportedModel || latest.modelId || latest.routeId || 'Görev', latest.modelId) }),
            el('span', { className: 'badge session-id-badge', text: `Oturum ${group.shortId}` }),
            el('span', { className: 'badge', text: `${group.turnCount} tur` }),
            latest.toolLabel ? el('span', { className: 'tool-pill', text: latest.toolLabel }) : null,
            subName ? el('span', { className: 'sub-pill', text: subName }) : null,
          ]),
          el('p', { className: 'muted', text: `${latest.workspace ? folderName(latest.workspace) : 'Sohbet'}${latest.clientLabel ? ` · ${latest.clientLabel}` : ''}` }),
        ]),
        el('span', { className: `badge ${cls}` }, [group.hasActive ? el('span', { className: 'pulse-dot' }) : null, label]),
      ]));
      const turnsList = el('div', { className: 'session-group-turns' });
      group.turns.forEach((turn, idx) => {
        turnsList.appendChild(el('div', { className: 'session-turn-card' }, buildRemoteCallBody(turn, { turnNumber: idx + 1, totalTurns: group.turns.length })));
      });
      details.appendChild(turnsList);
      container.appendChild(details);
    }
  }

  // --- Shared Quotas Card Builder (Used in BOTH #quotas-dialog overlay AND #view-pools) ---
  const quotaViews = new WeakMap();
  function renderQuotaCardsInto(container, filters = {}) {
    const fingerprint = JSON.stringify([state.quotas, filters]);
    if (quotaViews.get(container) === fingerprint) return;
    quotaViews.set(container, fingerprint);
    preservePoolInteraction(container, () => buildQuotaCards(container, filters));
  }

  function buildQuotaCards(container, { toolFilter = 'all', search = '' } = {}) {
    container.replaceChildren();
    if (!state.quotas.length) {
      container.appendChild(el('p', { className: 'muted', text: 'Kota kaydı yok veya CLI Agent Pool servisi kapalı.' }));
      return;
    }
    const query = String(search || '').trim().toLowerCase();
    const filtered = state.quotas.filter(q => {
      const toolName = q.toolLabel || q.adapter || 'Diğer';
      if (toolFilter && toolFilter !== 'all' && toolName !== toolFilter) return false;
      if (!query) return true;
      return [toolName, q.accountLabel, q.email, q.routeId, q.billing, BILLING_LABELS[q.billing]].some(s => String(s || '').toLowerCase().includes(query));
    });
    if (!filtered.length) {
      container.appendChild(el('p', { className: 'muted', text: 'Filtreye uyan hesap/kota kaydı yok.' }));
      return;
    }
    const byTool = new Map();
    for (const q of filtered) {
      const toolName = q.toolLabel || q.adapter || 'Diğer';
      if (!byTool.has(toolName)) byTool.set(toolName, []);
      byTool.get(toolName).push(q);
    }
    const sortedTools = [...byTool.entries()].sort(([a], [b]) => a.localeCompare(b, 'tr'));

    for (const [toolName, accounts] of sortedTools) {
      accounts.sort((a, b) => subscriptionText(a).localeCompare(subscriptionText(b), 'tr', { sensitivity: 'base' }));
      const groupEl = document.createElement('details');
      groupEl.className = 'quota-tool-group';
      groupEl.open = true;
      groupEl.dataset.refreshKey = JSON.stringify(['quota', toolName]);

      const summary = el('summary', { className: 'quota-tool-summary', 'data-refresh-key': JSON.stringify(['quota-summary', toolName]) }, [
        el('span', { className: 'quota-tool-title' }, [
          el('span', { className: 'quota-tool-chevron', text: '' }),
          el('strong', { text: toolName }),
        ]),
        el('span', { className: 'badge', text: `${accounts.length} hesap` }),
      ]);
      groupEl.appendChild(summary);

      const cardsWrap = el('div', { className: 'quota-tool-accounts' });
      for (const q of accounts) {
        const modelScoped = q.scope === 'model';
        const issue = modelScoped ? modelIssueInfo(null, null, q) : null;
        const isAuthReq = q.status === 'auth_required';
        const needsVerification = q.status === 'verification_required';
        const accountName = subscriptionText(q);
        const quotaExhausted = modelScoped ? issue.state === 'quota_exhausted' : q.status === 'rate_limited';
        const statusText = needsVerification ? 'Google hesap doğrulaması gerekli' : isAuthReq ? 'Giriş gerekli'
          : quotaExhausted ? 'Kota doldu'
            : issue?.state === 'quota_partial' ? 'Kısmi'
            : q.status === 'available' ? 'Etkin' : 'Kota ?';
        const badgeCls = needsVerification || isAuthReq || quotaExhausted ? 'badge badge-danger'
          : issue?.state === 'quota_partial' || q.status === 'unknown' ? 'badge badge-warn'
          : 'badge badge-ok';
        const groups = formatAccountQuotaGroups(q);
        const quotaBlock = groups.length
          ? el('div', { className: 'quota-win-groups' }, groups.map(grp =>
              el('div', { className: 'quota-win-block' }, [
                modelScoped ? el('div', { className: 'quota-group-label', text: grp.label }) : null,
                ...grp.periods.map(p => {
                  const lvlCls = ({ low: 'danger', mid: 'warn', ok: 'ok' })[quotaLevel(p.remaining)];
                  const resetShort = formatResetShort(p.resetsAt);
                  return el('div', { className: 'quota-line-row' }, [
                    el('span', { className: 'quota-line-period', text: p.label }),
                    el('strong', { className: `quota-line-pct ${lvlCls}`, text: `%${p.remaining}` }),
                    el('span', { className: 'quota-line-reset', text: resetShort || '—' }),
                  ]);
                }),
              ]),
            ))
          : el('div', { className: 'quota-line-row quota-unmeasured muted' }, [
              el('span', { className: 'quota-plan', text: BILLING_LABELS[q.billing] || q.billing || 'Plan' }),
              el('span', { className: 'quota-unmeasured-note', text: needsVerification
                ? 'Doğrulamayı bilgisayardaki CLI Agent Pool panelinde Doğrula düğmesiyle tamamlayın.'
                : isAuthReq ? 'Oturum gerekli' : quotaExhausted ? 'Kota doldu' : 'Ölçüm yok' }),
            ]);

        cardsWrap.appendChild(el('div', { className: 'quota-card' }, [
          el('div', { className: 'card-row quota-card-head' }, [
            el('strong', { className: 'quota-account-name', 'data-no-i18n': Boolean(q.accountLabel || q.email), text: accountName, title: accountName }),
            el('div', { className: 'quota-card-head-right' }, [
              q.observedAt ? el('span', { className: 'quota-observed', text: formatObservedAgo(q.observedAt), title: `Son gözlem: ${new Date(q.observedAt).toLocaleString('tr-TR')}` }) : null,
              groups.length ? el('span', { className: badgeCls, text: statusText }) : null,
              isAuthReq ? el('button', {
                type: 'button',
                className: 'mini-action-btn',
                'data-refresh-key': JSON.stringify(['login', q.routeId]),
                text: '🔑 Giriş',
                onClick: async () => {
                  try {
                    const res = await api(`/r/routes/${encodeURIComponent(q.routeId)}/login`, { method: 'POST', body: {} });
                    toast(res.message || 'Giriş penceresi bilgisayarda açıldı.');
                  } catch (err) { toast(err.message, true); }
                },
              }) : null,
              el('button', {
                type: 'button',
                className: 'mini-action-btn',
                'data-refresh-key': JSON.stringify(['refresh-quota', q.routeId]),
                title: `${accountName} kotasını yenile`,
                'aria-label': `${accountName} kotasını yenile`,
                text: '↻',
                onClick: async () => {
                  toast(`${accountName} kotası yenileniyor…`);
                  try {
                    await api(`/r/routes/${encodeURIComponent(q.routeId)}/refresh-auth`, { method: 'POST', body: {} });
                    await refreshState(false);
                    toast(`${accountName} güncellendi.`);
                  } catch (err) { toast(err.message, true); }
                },
              }),
            ]),
          ]),
          quotaBlock,
        ]));
      }
      groupEl.appendChild(cardsWrap);
      container.appendChild(groupEl);
    }
  }

  function openQuotasOverlay() {
    renderQuotaCardsInto($('quotas-dialog-body'));
    const dlg = $('quotas-dialog');
    if (!dlg.open) dlg.showModal();
  }

  // --- Full CLI Agent Pool Management Inside #view-pools (Havuzlarım | Model Kataloğu | Kotalar) ---
  async function mutatePoolMembership(routeId, modelId, group, action) {
    try {
      await api('/r/pool/membership', { method: 'POST', body: { routeId, modelId, group, action } });
      toast(action === 'add' ? `Model "${group}" havuzuna eklendi.` : `Model "${group}" havuzundan çıkarıldı.`);
      await refreshState(false);
    } catch (err) { toast(err.message, true); }
  }

  function preservePoolInteraction(root, draw) {
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.refreshKey : '';
    const details = new Map([...root.querySelectorAll('details[data-refresh-key]')].map(node => [node.dataset.refreshKey, node.open]));
    const scrollTop = root.scrollTop;
    draw();
    for (const detail of root.querySelectorAll('details[data-refresh-key]')) {
      if (details.has(detail.dataset.refreshKey)) detail.open = details.get(detail.dataset.refreshKey);
    }
    if (focused && document.activeElement === document.body) {
      const next = [...root.querySelectorAll('[data-refresh-key]')].find(node => node.dataset.refreshKey === focused);
      (next || $('pools-search-input'))?.focus({ preventScroll: true });
    }
    root.scrollTop = scrollTop;
  }

  let poolViewFingerprint;
  function renderPoolsView() {
    const { modelId, routeId, group } = state.selection;
    const fingerprint = JSON.stringify([state.poolSubtab, state.poolsSearch, state.poolsToolFilter, state.pools, state.models,
      state.quotas, [...state.collapsedPools], modelId, routeId, group]);
    if (poolViewFingerprint === fingerprint) return;
    poolViewFingerprint = fingerprint;
    preservePoolInteraction($('view-pools'), buildPoolsView);
  }

  function buildPoolsView() {
    document.querySelectorAll('[data-pool-subtab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.poolSubtab === state.poolSubtab);
      btn.setAttribute('aria-pressed', String(btn.dataset.poolSubtab === state.poolSubtab));
    });

    // Tool filter chips (works across Havuzlarım, Katalog, AND Kotalar)
    const toolBar = $('pools-tool-chips');
    toolBar.replaceChildren();
    const tools = [...new Set([
      ...state.models.map(m => m.toolLabel || m.adapter),
      ...state.quotas.map(q => q.toolLabel || q.adapter),
    ].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    if (tools.length) {
      if (state.poolsToolFilter !== 'all' && !tools.includes(state.poolsToolFilter)) {
        state.poolsToolFilter = 'all';
        try { localStorage.setItem(POOLS_TOOL_KEY, 'all'); } catch { /* ignore */ }
      }
      toolBar.hidden = false;
      for (const t of ['all', ...tools]) {
        toolBar.appendChild(el('button', {
          type: 'button',
          className: `chip-btn${state.poolsToolFilter === t ? ' active' : ''}`,
          'data-refresh-key': JSON.stringify(['tool-filter', t]),
          'aria-pressed': String(state.poolsToolFilter === t),
          text: t === 'all' ? 'Tümü' : t,
          onClick: () => {
            state.poolsToolFilter = t;
            try { localStorage.setItem(POOLS_TOOL_KEY, t); } catch { /* ignore */ }
            renderPoolsView();
          },
        }));
      }
    } else {
      if (state.poolsToolFilter !== 'all') {
        state.poolsToolFilter = 'all';
        try { localStorage.setItem(POOLS_TOOL_KEY, 'all'); } catch { /* ignore */ }
      }
      toolBar.hidden = true;
    }

    const qStrip = $('quotas-summary');
    const grid = $('pools-grid');
    grid.replaceChildren();

    if (state.poolSubtab === 'quotas') {
      qStrip.hidden = false;
      renderQuotaCardsInto(qStrip, { toolFilter: state.poolsToolFilter, search: state.poolsSearch });
      return;
    }
    qStrip.hidden = true;

    const q = state.poolsSearch.trim().toLowerCase();
    const matchesFilter = m => {
      if (state.poolsToolFilter !== 'all' && (m.toolLabel || m.adapter) !== state.poolsToolFilter) return false;
      if (!q) return true;
      return [m.name, m.modelId, m.routeId, m.toolLabel, m.accountLabel, m.email, m.billing].some(s => String(s || '').toLowerCase().includes(q));
    };

    if (state.poolSubtab === 'pools') {
      if (!state.pools.length) {
        grid.appendChild(el('div', { className: 'panel-card' }, el('p', { className: 'muted', text: 'Havuz bulunamadı veya servis kapalı.' })));
        return;
      }
      for (const pool of state.pools) {
        const models = (pool.models || []).filter(matchesFilter);
        if (q && !models.length) continue;
        const isCollapsed = !q && state.collapsedPools.has(pool.id);

        const card = el('div', { className: 'panel-card' }, [
          el('div', { className: 'card-row' }, [
            el('button', {
              type: 'button',
              className: 'picker-cat-toggle',
              'data-refresh-key': JSON.stringify(['pool', pool.id]),
              'aria-expanded': String(!isCollapsed),
              onClick: () => { togglePoolCollapsed(pool.id); renderPoolsView(); },
            }, [
              el('span', { className: 'picker-cat-chevron', text: isCollapsed ? '▸' : '▾' }),
              el('span', { 'data-no-i18n': true, text: `${pool.label || pool.id} (${models.length})` }),
            ]),
            el('button', {
              type: 'button',
              className: `btn ${!state.selection.modelId && state.selection.group === pool.id ? 'btn-primary' : 'btn-secondary'} btn-sm`,
              'data-refresh-key': JSON.stringify(['select-pool', pool.id]),
              text: !state.selection.modelId && state.selection.group === pool.id ? '✓ Seçili Havuz' : 'Havuzu Seç',
              onClick: () => {
                if (!choosePoolAuto(pool.id)) return;
                switchView('chat');
                toast(`${pool.label || pool.id} havuzu seçildi.`);
              },
            }),
          ]),
        ]);

        if (!isCollapsed) {
          const listWrap = el('div', { className: 'picker-list mt-sm' });
          if (!models.length) {
            listWrap.appendChild(el('p', { className: 'muted', text: 'Bu havuzda eşleşen model yok.' }));
          } else {
            for (const m of models) {
              const selected = state.selection.modelId === m.modelId && state.selection.routeId === m.routeId;
              const displayName = cleanDisplayName(m.name || m.modelId, m.modelId);
              const sortedEff = sortEfforts(m.efforts);
              listWrap.appendChild(el('div', { className: `pool-mgmt-row${selected ? ' selected' : ''}` }, [
                el('div', { className: 'model-row-text model-row-grow' }, [
                  el('div', { className: 'msg-model-stack' }, [
                    el('strong', { className: 'model-row-name', 'data-no-i18n': true, text: displayName }),
                    m.toolLabel ? el('span', { className: 'tool-pill', text: m.toolLabel }) : null,
                    accountPill(m),
                  ]),
                  sortedEff.length ? el('div', { className: 'model-row-sub', text: `efor: ${sortedEff.map(effortShortLabel).join(' · ')}` }) : null,
                ]),
                el('div', { className: 'pool-mgmt-actions' }, [
                  renderInlineQuotaTags(m),
                  el('button', {
                    type: 'button',
                    className: 'mini-action-btn',
                    'data-refresh-key': JSON.stringify(['select-model', pool.id, m.routeId, m.modelId]),
                    text: selected ? '✓ Seçili' : 'Seç',
                    onClick: () => {
                      if (!chooseModel({ ...m, name: displayName, efforts: sortedEff, group: pool.id })) return;
                      switchView('chat');
                      toast(`${displayName} seçildi.`);
                    },
                  }),
                  el('button', {
                    type: 'button',
                    className: 'mini-action-btn danger-link',
                    'data-refresh-key': JSON.stringify(['remove-model', pool.id, m.routeId, m.modelId]),
                    text: 'Çıkar',
                    onClick: () => void mutatePoolMembership(m.routeId, m.modelId, pool.id, 'remove'),
                  }),
                ]),
              ]));
            }
          }
          card.appendChild(listWrap);
        }
        grid.appendChild(card);
      }
      return;
    }

    // Catalog sub-tab: browse ALL models and add to any pool category
    const catModels = state.models.filter(matchesFilter);
    if (!catModels.length) {
      const hasSearch = Boolean(state.poolsSearch || state.poolsToolFilter);
      grid.appendChild(el('div', { className: 'empty-card' }, [
        el('div', { className: 'empty-card-title', text: 'Katalogda eşleşen model bulunamadı' }),
        el('p', { className: 'empty-card-desc', text: hasSearch ? 'Arama veya araç filtresini temizleyerek tüm modelleri listeleyebilirsiniz.' : 'CLI Agent Pool ayarlarından modelleri tarayıp içeri aktardıktan sonra burada görünür.' }),
        hasSearch ? el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm mt-sm',
          text: 'Filtreyi temizle',
          onClick: () => {
            state.poolsSearch = '';
            state.poolsToolFilter = '';
            if ($('pools-search-input')) $('pools-search-input').value = '';
            renderPoolsView();
          },
        }) : null,
      ]));
      return;
    }
    const catCard = el('div', { className: 'panel-card' }, [
      el('div', { className: 'card-row' }, [
        el('h3', { text: `Model Kataloğu (${catModels.length})` }),
      ]),
    ]);
    const listWrap = el('div', { className: 'picker-list mt-sm' });
    for (const m of catModels) {
      const selected = state.selection.modelId === m.modelId && state.selection.routeId === m.routeId;
      const memberGroups = new Set(Array.isArray(m.categories) ? m.categories : (m.category ? [m.category] : []));
      const addablePools = state.pools.filter(p => !memberGroups.has(p.id));
      const addSelect = addablePools.length
        ? el('select', {
            className: 'pool-add-select',
            'data-refresh-key': JSON.stringify(['add-to-pool', m.routeId, m.modelId]),
            'aria-label': `${m.name || m.modelId} havuza ekle`,
            onChange: e => {
              const targetGroup = e.target.value;
              e.target.value = '';
              if (targetGroup) void mutatePoolMembership(m.routeId, m.modelId, targetGroup, 'add');
            },
          }, [
            el('option', { value: '', text: '+ Havuza ekle' }),
            ...addablePools.map(p => el('option', { value: p.id, 'data-no-i18n': true, text: p.label || p.id })),
          ])
        : null;

      const displayName = cleanDisplayName(m.name || m.modelId, m.modelId);
      const sortedEff = sortEfforts(m.efforts);
      listWrap.appendChild(el('div', { className: `pool-mgmt-row${selected ? ' selected' : ''}` }, [
        el('div', { className: 'model-row-text model-row-grow' }, [
          el('div', { className: 'msg-model-stack' }, [
            el('strong', { className: 'model-row-name', 'data-no-i18n': true, text: displayName }),
            m.toolLabel ? el('span', { className: 'tool-pill', text: m.toolLabel }) : null,
            accountPill(m),
            ...[...memberGroups].map(g => el('span', { className: 'badge', text: state.pools.find(p => p.id === g)?.label || g })),
          ]),
          sortedEff.length ? el('div', { className: 'model-row-sub', text: `efor: ${sortedEff.map(effortShortLabel).join(' · ')}` }) : null,
        ]),
        el('div', { className: 'pool-mgmt-actions' }, [
          renderInlineQuotaTags(m),
          addSelect,
          memberGroups.size > 0
            ? el('button', {
                type: 'button',
                className: 'mini-action-btn',
                'data-refresh-key': JSON.stringify(['catalog-model', m.routeId, m.modelId]),
                text: selected ? '✓ Seçili' : 'Seç',
                onClick: () => {
                  if (!chooseModel({ ...m, name: displayName, efforts: sortedEff, group: [...memberGroups][0] || '' })) return;
                  switchView('chat');
                  toast(`${displayName} seçildi.`);
                },
              })
            : null,
        ]),
      ]));
    }
    catCard.appendChild(listWrap);
    grid.appendChild(catCard);
  }

  function renderPoolControls() {
    const ready = state.availability === 'ready';
    const running = ready && state.poolHealth?.status === 'ok';
    const stopped = ready && state.poolHealth?.status === 'stopped';
    const busy = Boolean(state.poolOperation);
    const labels = { start: 'Başlıyor', restart: 'Servis yeniden başlatılıyor…', stop: 'Servis durduruluyor…' };
    const badge = $('settings-pool-badge');
    badge.className = `badge ${busy || state.availability === 'loading' ? 'badge-warn' : running ? 'badge-ok' : 'badge-danger'}`;
    badge.textContent = state.availability === 'loading' ? 'Bağlantı kontrol ediliyor…'
      : busy ? labels[state.poolOperation] : running ? 'Çalışıyor' : stopped ? 'Kapalı' : 'Servise ulaşılamıyor.';
    $('settings-pool-detail').textContent = running
      ? `Sürüm v${state.poolHealth.version || '?'} · ${state.poolHealth.connections || 0} bağlantı · ${state.poolHealth.models || 0} model · ${state.poolHealth.active || 0} aktif görev`
      : stopped ? 'CLI Agent Pool arka plan servisi şu anda durdurulmuş.'
      : state.availability === 'loading' ? 'Durum yükleniyor…' : 'Servise ulaşılamıyor.';
    $('pool-service-actions').setAttribute('aria-busy', String(busy));
    for (const [id, available] of [['pool-start-btn', stopped], ['banner-start-pool-btn', stopped],
      ['pool-restart-btn', running], ['pool-stop-btn', running]]) {
      const button = $(id);
      button.hidden = !available || !state.canManagePool;
      button.disabled = button.hidden || busy;
    }
    $('banner-start-pool-help').hidden = !state.canManagePool;
  }

  // --- Settings View ---
  function renderSettingsView() {
    const sharedList = $('shared-folders-list');
    sharedList.replaceChildren();
    if (!state.sharedFolders.length) {
      sharedList.appendChild(el('p', { className: 'muted', text: 'Henüz paylaşılan kök eklenmemiş (tüm sürücüler ve klasörler gezilebilir).' }));
    } else {
      for (const dir of state.sharedFolders) {
        sharedList.appendChild(el('div', { className: 'device-row' }, [
          el('button', {
            type: 'button',
            className: 'chat-item-main',
            style: 'min-width:0;text-align:left',
            title: 'İçindeki klasörleri gez ve proje seç',
            onClick: () => {
              state.folderDialogPurpose = 'workspace';
              $('folder-dialog').showModal();
              void loadFolderBrowser(dir, true);
            },
          }, [
            el('strong', { text: `📁 ${folderName(dir)}` }),
            el('div', { className: 'muted mono', text: dir }),
          ]),
          el('div', { className: 'inline-btn-group' }, [
            el('button', {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              text: 'Aç',
              title: 'Alt klasörleri gez',
              onClick: () => {
                state.folderDialogPurpose = 'workspace';
                $('folder-dialog').showModal();
                void loadFolderBrowser(dir, true);
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-danger btn-sm',
              text: 'Kaldır',
              onClick: async () => {
                try {
                  const res = await api('/r/folders/shared', { method: 'POST', body: { action: 'remove', path: dir } });
                  state.sharedFolders = res.sharedFolders || [];
                  if (Array.isArray(res.favoriteFolders)) state.favoriteFolders = res.favoriteFolders;
                  renderSettingsView();
                  renderWorkspaceStrip();
                  renderChatList();
                  toast('Klasör paylaşımdan kaldırıldı.');
                } catch (err) { toast(err.message, true); }
              },
            }),
          ]),
        ]));
      }
    }

    const devList = $('devices-list');
    devList.replaceChildren();
    if (!(state.devices || []).length) {
      devList.appendChild(el('p', { className: 'muted', text: 'Henüz başka eşleştirilmiş cihaz yok. Yukarıdan QR oluşturup telefonunuzu bağlayabilirsiniz.' }));
    }
    for (const dev of state.devices || []) {
      const isCurrent = state.device && dev.id === state.device.id;
      devList.appendChild(el('div', { className: 'device-row' }, [
        el('div', {}, [
          el('strong', { text: `${dev.label}${isCurrent ? ' (Bu cihaz)' : ''}` }),
          el('div', { className: 'muted', text: `Son kullanım: ${formatTime(dev.lastSeenAt || dev.createdAt) || '-'}` }),
        ]),
        el('button', {
          type: 'button',
          className: 'btn btn-danger btn-sm',
          text: 'İptal Et',
          onClick: async () => {
            const ok = await askConfirm({
              title: 'Cihaz erişimini iptal et',
              message: `"${dev.label}" cihazının erişimi iptal edilsin mi?`,
              confirmLabel: 'İptal Et',
              danger: true,
            });
            if (!ok) return;
            try {
              await api('/r/devices/revoke', { method: 'POST', body: { deviceId: dev.id } });
              toast('Cihaz oturumu iptal edildi.');
              await refreshState(false);
            } catch (err) { toast(err.message, true); }
          },
        }),
      ]));
    }

    $('tailscale-status-text').textContent = state.tailscaleHttpsUrl
      ? `🔒 Tailscale HTTPS aktif: ${state.tailscaleHttpsUrl} (Telefon mikrofonu ve PWA tam destekli).`
      : state.tailscaleIp
        ? `Tailscale IP algılandı: ${state.tailscaleIp} (Port: ${state.port}). Mikrofon için sağdaki "HTTPS Aç" düğmesine basın.`
        : 'Bu makinede aktif bir Tailscale IP (100.64.0.0/10) algılanmadı. Telefondan bağlanmak için bilgisayara ve telefona Tailscale kurun.';
    const httpsBtn = $('enable-https-btn');
    if (httpsBtn) httpsBtn.hidden = !state.tailscaleIp || Boolean(state.tailscaleHttpsUrl);
    const switchHttpsBtn = $('switch-https-btn');
    if (switchHttpsBtn) switchHttpsBtn.hidden = !shouldOfferHttpsUpgrade();

    const acl = { acls: [{ action: 'accept', src: ['tag:phone'], dst: [`tag:dev-pc:${state.port}`] }] };
    $('tailscale-acl-code').textContent = JSON.stringify(acl, null, 2);
  }

  // --- Antigravity-Style Model Picker (Selected Summary + Collapsible Categories + Inline Quotas) ---
  function choosePoolAuto(groupId) {
    if (lastChatTurn(state.activeChat)) {
      toast('Havuzu değiştirmek için yeni sohbet açın.');
      return false;
    }
    state.selection.group = groupId || '';
    state.selection.routeId = '';
    state.selection.modelId = '';
    state.selection.modelName = '';
    state.selection.effort = '';
    state.selection.efforts = [];
    saveSelection();
    renderTopbarAndStatus();
    return true;
  }

  function chooseModel(model) {
    const turn = lastChatTurn(state.activeChat);
    if (turn && (turn.routeId !== model.routeId || turn.modelId !== model.modelId ||
        (turn.group && turn.group !== model.group))) {
      toast('Modeli veya havuzu değiştirmek için yeni sohbet açın.');
      return false;
    }
    const cleanEfforts = sortEfforts(model.efforts);
    const candidateEffort = (model.effort && model.effort !== 'default') ? model.effort : '';
    state.selection.group = model.group || model.category || (Array.isArray(model.categories) ? model.categories[0] || '' : '');
    state.selection.routeId = model.routeId || '';
    state.selection.modelId = model.modelId || '';
    state.selection.modelName = cleanDisplayName(model.name || model.modelId || '', model.modelId);
    state.selection.efforts = cleanEfforts;
    state.selection.effort = candidateEffort || (cleanEfforts.includes(state.selection.effort) ? state.selection.effort : '');
    saveSelection();
    renderTopbarAndStatus();
    return true;
  }

  function renderSelectedSummaryInPicker() {
    const box = $('picker-selected-summary');
    box.replaceChildren();
    const sel = state.selection;
    const poolLabel = state.pools.find(p => p.id === sel.group)?.label || sel.group || 'Otomatik';
    const found = findModelObj(sel.routeId, sel.modelId);
    const cleanName = found ? cleanDisplayName(found.name || found.modelId, found.modelId) : (sel.modelName ? cleanDisplayName(sel.modelName, sel.modelId) : 'Havuzdan otomatik');
    const effLabel = effortShortLabel(sel.effort);
    const left = el('div', { className: 'picker-selected-left' }, [
      el('strong', { text: '✓' }),
      el('span', { className: 'badge', 'data-no-i18n': Boolean(sel.group), text: poolLabel }),
      el('strong', { 'data-no-i18n': Boolean(found || sel.modelName), text: effLabel ? `${cleanName} — ${effLabel}` : cleanName }),
      found?.toolLabel ? el('span', { className: 'tool-pill', text: found.toolLabel }) : null,
      found ? accountPill(found) : null,
    ]);
    box.appendChild(left);
    if (found) box.appendChild(renderInlineQuotaTags(found));
  }

  function renderModelPicker(focusKey = null) {
    renderSelectedSummaryInPicker();
    const body = $('picker-groups-list');
    body.replaceChildren();
    const q = state.pickerQuery.trim().toLowerCase();
    const announcement = $('picker-search-status');
    const issue = state.availability === 'loading' ? 'Havuz modelleri yükleniyor…'
      : state.availability !== 'ready' || state.poolHealth?.status !== 'ok' ? 'Servise ulaşılamıyor.'
      : !state.poolsLoaded ? 'Havuz modelleri yüklenemedi.' : '';
    if (issue) {
      announcement.textContent = '';
      body.appendChild(el('p', { className: 'muted', text: issue }));
      return;
    }

    const matchesSearch = m => !q || [m.name, cleanDisplayName(m.name, m.modelId), m.modelId, m.routeId, m.toolLabel, m.accountLabel, m.email, m.billing].some(s => String(s || '').toLowerCase().includes(q));

    const buildModelRow = (m, poolId) => {
      const isSelected = state.selection.modelId === m.modelId && state.selection.routeId === m.routeId && state.selection.group === poolId;
      const efforts = sortEfforts(m.efforts);
      const displayName = cleanDisplayName(m.name || m.modelId, m.modelId);
      const modelKey = JSON.stringify([poolId, m.routeId, m.modelId]);
      const wrap = el('div', { className: 'model-row-wrap', 'data-picker-key': modelKey });

      wrap.appendChild(el('button', {
        type: 'button',
        className: `model-row${isSelected ? ' selected' : ''}`,
        'aria-pressed': String(isSelected),
        'aria-expanded': efforts.length ? String(isSelected) : null,
        onClick: () => {
          if (!chooseModel({ ...m, name: displayName, efforts, group: poolId || m.category || m.categories?.[0] || '' })) return;
          if (!efforts.length) $('model-dialog').close();
          else renderModelPicker(modelKey);
        },
      }, [
        el('div', { className: 'model-row-left' }, [
          el('span', { className: 'model-check', text: isSelected ? '✓' : '' }),
          el('div', { className: 'model-row-text' }, [
            el('div', { className: 'model-row-name', 'data-no-i18n': true, text: displayName }),
            el('div', { className: 'model-row-sub' }, [
              el('span', { 'data-no-i18n': Boolean(m.accountLabel || m.email), text: subscriptionText(m) }),
              BILLING_LABELS[m.billing] ? el('span', { text: ` · ${BILLING_LABELS[m.billing]}` }) : null,
            ]),
          ]),
        ]),
        renderInlineQuotaTags(m),
      ]));

      if (isSelected && efforts.length) {
        const effRow = el('div', { className: 'effort-inline-row' }, [
          el('span', { className: 'effort-inline-label', text: 'Efor:' }),
        ]);
        effRow.appendChild(el('button', {
          type: 'button',
          className: `effort-pill${!state.selection.effort ? ' active' : ''}`,
          'aria-pressed': String(!state.selection.effort),
          text: 'Varsayılan',
          onClick: () => {
            state.selection.effort = '';
            saveSelection();
            renderTopbarAndStatus();
            $('model-dialog').close();
          },
        }));
        for (const eff of efforts) {
          effRow.appendChild(el('button', {
            type: 'button',
            className: `effort-pill${state.selection.effort === eff ? ' active' : ''}`,
            'aria-pressed': String(state.selection.effort === eff),
            text: effortShortLabel(eff),
            onClick: () => {
              state.selection.effort = eff;
              saveSelection();
              renderTopbarAndStatus();
              $('model-dialog').close();
            },
          }));
        }
        wrap.appendChild(effRow);
      }
      return wrap;
    };

    // Collapsible categories (remembered in localStorage)
    let matchCount = 0;
    for (const pool of state.pools) {
      const filtered = (pool.models || []).filter(matchesSearch);
      matchCount += filtered.length;
      if (q && !filtered.length) continue;
      const isPoolAutoSelected = !state.selection.modelId && state.selection.group === pool.id;
      const containsSelectedModel = state.selection.group === pool.id && filtered.some(m => m.modelId === state.selection.modelId && m.routeId === state.selection.routeId);
      const isCollapsed = !q && state.collapsedPools.has(pool.id);

      const block = el('div', { className: 'picker-cat-block' }, [
        el('div', { className: 'picker-cat-head' }, [
          el('button', {
            type: 'button',
            className: 'picker-cat-toggle',
            'data-picker-key': JSON.stringify([pool.id]),
            'aria-expanded': String(!isCollapsed),
            onClick: () => {
              togglePoolCollapsed(pool.id);
              renderModelPicker(JSON.stringify([pool.id]));
            },
          }, [
            el('span', { className: 'picker-cat-chevron', text: isCollapsed ? '▸' : '▾' }),
            el('span', { 'data-no-i18n': true, text: `${pool.label || pool.id} (${filtered.length})` }),
            isCollapsed && containsSelectedModel ? el('span', { className: 'badge', text: '✓ Seçili' }) : null,
          ]),
          el('button', {
            type: 'button',
            className: `picker-cat-auto${isPoolAutoSelected ? ' selected' : ''}`,
            text: isPoolAutoSelected ? '✓ Otomatik' : 'Otomatik',
            onClick: () => {
              if (!choosePoolAuto(pool.id)) return;
              $('model-dialog').close();
            },
          }),
        ]),
      ]);

      if (!isCollapsed) {
        for (const m of filtered) {
          block.appendChild(buildModelRow(m, pool.id));
        }
        if (!filtered.length) block.appendChild(el('p', { className: 'muted', text: pool.modelsLoaded === false ? 'Havuz modelleri yüklenemedi.' : 'Havuzda model yok.' }));
      }
      body.appendChild(block);
    }

    announcement.textContent = q ? `${matchCount} model eşleşti.` : '';
    if (q && !matchCount) {
      body.appendChild(el('div', { className: 'picker-empty' }, [
        el('p', { className: 'muted', text: 'Eşleşen model yok.' }),
        el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'Aramayı temizle', onClick: () => {
          state.pickerQuery = '';
          const input = $('model-search-input');
          input.value = '';
          renderModelPicker();
          input.focus();
        } }),
      ]));
    } else if (!state.pools.length) {
      body.appendChild(el('p', { className: 'muted', text: 'Havuzda model yok.' }));
    }
    if (focusKey) {
      const target = [...body.querySelectorAll('[data-picker-key]')].find(node => node.dataset.pickerKey === focusKey);
      (target?.querySelector('.effort-pill.active') || target || $('model-search-input')).focus();
    }
  }

  // --- Folder Browser Dialog & Native Windows Picker ---
  async function loadFolderBrowser(targetPath = '', browseAll = false) {
    try {
      const qs = new URLSearchParams();
      if (targetPath) qs.set('path', targetPath);
      if (browseAll) qs.set('browseAll', '1');
      const data = await api(`/r/dirs?${qs.toString()}`);
      state.folderBrowser = data;
      renderFolderBrowser();
    } catch (err) {
      toast(err.message, true);
    }
  }

  function renderFolderBrowser() {
    const fb = state.folderBrowser;
    const isSharedMode = state.folderDialogPurpose === 'shared';
    $('folder-dialog-title').textContent = isSharedMode ? 'Paylaşılan Disk / Klasör Ekle' : 'Proje Klasörü Seç';
    $('folder-no-project-btn').hidden = isSharedMode;
    $('folder-dialog-native-pick-btn').hidden = !state.canPickNativeFolder;
    $('folder-browser-path').textContent = fb.current || 'Sürücüler & Kök klasörler';
    $('folder-up-btn').disabled = !fb.parent && !fb.current;
    $('folder-select-current-btn').disabled = !fb.current;
    $('folder-select-current-btn').textContent = fb.current
      ? (isSharedMode ? `✓ Tamam — Paylaşılanlara Ekle: ${folderName(fb.current)}` : `✓ Tamam — Bu Klasörü Seç: ${folderName(fb.current)}`)
      : (isSharedMode ? 'Önce bir disk veya klasörün içine girin' : 'Önce bir klasörün içine girin');
    const isFav = fb.current && state.favoriteFolders.includes(fb.current);
    $('folder-star-btn').textContent = isFav ? '★' : '☆';
    $('folder-star-btn').disabled = !fb.current;

    const quickDirs = [...new Set([...state.sharedFolders, ...state.favoriteFolders])]
      .filter(d => typeof d === 'string' && d && d !== '[object Object]');
    const favSec = $('folder-favorites-section');
    favSec.hidden = isSharedMode || !quickDirs.length;
    const favList = $('folder-favorites-list');
    favList.replaceChildren();
    for (const dir of quickDirs) {
      favList.appendChild(el('div', { className: 'picker-item' }, [
        el('button', {
          type: 'button',
          className: 'chat-item-main',
          title: 'İçine girmek için tıklayın',
          onClick: () => void loadFolderBrowser(dir, state.folderDialogPurpose === 'shared'),
        }, [
          el('div', { className: 'picker-item-title', text: `📁 ${folderName(dir)}` }),
          el('div', { className: 'picker-item-sub mono', text: dir }),
        ]),
        el('div', { className: 'inline-btn-group' }, [
          el('span', { className: 'chevron', 'aria-hidden': 'true', text: '›' }),
          el('button', {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            title: 'Bu klasörü listeden kaldır',
            'aria-label': `${folderName(dir)} klasörünü kaldır`,
            text: 'Kaldır',
            onClick: async () => {
              try {
                const res = await api('/r/folders/shared', { method: 'POST', body: { action: 'remove', path: dir } });
                state.sharedFolders = res.sharedFolders || [];
                if (Array.isArray(res.favoriteFolders)) state.favoriteFolders = res.favoriteFolders;
                renderFolderBrowser();
                renderSettingsView();
                renderChatList();
                toast('Klasör kaldırıldı.');
              } catch (err) { toast(err.message, true); }
            },
          }),
        ]),
      ]));
    }

    const list = $('folder-entries-list');
    list.replaceChildren();
    if (!fb.entries.length) {
      list.appendChild(el('p', { className: 'muted', text: 'Alt klasör yok — yukarıdaki Tamam düğmesiyle bu klasörü seçebilirsiniz.' }));
      return;
    }
    for (const entry of fb.entries) {
      list.appendChild(el('div', { className: 'picker-item' }, [
        el('button', {
          type: 'button',
          className: 'chat-item-main',
          title: 'İçine girmek için tıklayın',
          onClick: () => void loadFolderBrowser(entry.path, state.folderDialogPurpose === 'shared'),
        }, [
          el('div', { className: 'picker-item-title', text: `📁 ${entry.name}` }),
          el('div', { className: 'picker-item-sub mono', text: entry.path }),
        ]),
        el('span', { className: 'chevron', 'aria-hidden': 'true', text: '›' }),
      ]));
    }
  }

  async function addSharedFolder(dir, closeDialog = false) {
    const clean = typeof dir === 'string' ? dir.trim() : '';
    if (!clean) return;
    try {
      const res = await api('/r/folders/shared', { method: 'POST', body: { action: 'add', path: clean } });
      state.sharedFolders = res.sharedFolders || [];
      renderSettingsView();
      renderWorkspaceStrip();
      renderChatList();
      if (closeDialog && $('folder-dialog').open) $('folder-dialog').close();
      toast(`Paylaşılan kök eklendi: ${folderName(res.added || clean)}`);
    } catch (err) { toast(err.message, true); }
  }

  async function pickNativeFolder(forShared = false) {
    try {
      const res = await api('/r/folders/pick', { method: 'POST', body: { initialPath: state.activeChat?.workspace || '' } });
      const pickedPath = typeof res?.path === 'string' ? res.path.trim() : '';
      if (res.cancelled || !pickedPath) return;
      if (forShared) await addSharedFolder(pickedPath, true);
      else await selectWorkspace(pickedPath, true);
    } catch (err) { toast(err.message, true); }
  }

  async function selectWorkspace(dir, closeDialog = false) {
    const clean = (typeof dir === 'string' && dir.trim() !== '[object Object]') ? dir.trim() : '';
    if (lastChatTurn(state.activeChat) && clean !== (state.activeChat.workspace || '')) {
      toast('Projeyi değiştirmek için yeni sohbet açın.');
      return;
    }
    if (!state.activeChatId) {
      const created = await createNewChat(clean);
      if (!created) return;
    } else {
      try {
        const res = await api(`/r/chats/${encodeURIComponent(state.activeChatId)}`, {
          method: 'PATCH',
          body: { workspace: clean },
        });
        if (state.activeChatId !== res.chat.id) return;
        state.activeChat = res.chat;
      } catch (err) {
        toast(err.message, true);
        return;
      }
    }
    if (clean && !state.recentFolders.includes(clean)) {
      state.recentFolders = [clean, ...state.recentFolders].slice(0, 12);
    }
    const listed = state.chats.find(c => c.id === state.activeChatId);
    if (listed) listed.workspace = clean;
    renderTopbarAndStatus();
    renderWorkspaceStrip();
    renderChatList();
    if (closeDialog && $('folder-dialog').open) $('folder-dialog').close();
    toast(clean ? `Proje: ${folderName(clean)}` : 'Projesiz sohbet modu');
  }

  // --- Pairing Dialog (QR) ---
  let pairRequest = 0;
  let pairExpiryTimer;
  function clearPairCode() {
    clearTimeout(pairExpiryTimer);
    $('pair-qr-box').hidden = true;
    $('pair-qr-box').replaceChildren();
    $('pair-url-input').value = '';
    $('copy-pair-url-btn').disabled = true;
  }

  async function openPairingDialog() {
    const dlg = $('pair-dialog');
    const request = ++pairRequest;
    const liveStatus = $('pair-live-status');
    clearPairCode();
    liveStatus.textContent = 'QR oluşturuluyor…';
    if (!dlg.open) dlg.showModal();
    try {
      const res = await api('/r/pair', { method: 'POST', body: { label: 'Telefon', useTailscale: true } });
      if (request !== pairRequest || !dlg.open) return;
      const parser = new DOMParser();
      const svgDoc = parser.parseFromString(res.qrSvg, 'image/svg+xml');
      const svgEl = svgDoc.documentElement;
      if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg' || svgDoc.querySelector('parsererror')) {
        throw new Error('QR kodu ayrıştırılamadı.');
      }
      svgEl.setAttribute('aria-hidden', 'true');
      $('pair-qr-box').replaceChildren(document.importNode(svgEl, true));
      $('pair-qr-box').hidden = false;
      $('pair-url-input').value = res.url;
      $('copy-pair-url-btn').disabled = false;
      liveStatus.textContent = 'QR kodu hazır.';
      const expiresAt = typeof res.expiresAt === 'number' ? res.expiresAt : Date.parse(res.expiresAt);
      if (Number.isFinite(expiresAt)) pairExpiryTimer = setTimeout(() => {
        if (request !== pairRequest || !dlg.open) return;
        clearPairCode();
        liveStatus.textContent = 'QR kodunun süresi doldu. Yeni bir kod üretin.';
      }, Math.max(0, expiresAt - Date.now()));
      const netBadge = $('pair-net-badge');
      const guide = $('pair-guide-text');
      if (res.tailscaleHttpsUrl) {
        state.tailscaleHttpsUrl = res.tailscaleHttpsUrl;
        netBadge.className = 'badge badge-ok';
        netBadge.textContent = `🔒 Tailscale HTTPS aktif: ${res.tailscaleHttpsUrl.replace(/^https:\/\//, '')}`;
        guide.textContent = '1. Telefonda Tailscale açık olsun. 2. Kamerayla QR kodu okutup bağlantıya dokunun (güvenli HTTPS ile telefon mikrofonu ve pano tam çalışır; QR kodu yalnız okutma için 5 dk geçerlidir, eşleştikten sonra oturumunuz 1 yıl kalıcıdır). 3. "Ana ekrana ekle" ile uygulama gibi kullanın.';
      } else if (res.tailscaleIp) {
        netBadge.className = 'badge badge-ok';
        netBadge.textContent = `Tailscale aktif: ${res.tailscaleIp}`;
        guide.textContent = '1. Telefonda Tailscale açık olsun. 2. Kamerayla QR kodu okutup bağlantıya dokunun (QR kodu yalnız okutma için 5 dk geçerlidir; eşleştikten sonra oturumunuz 1 yıl kalıcıdır, ağdan düşmezsiniz). 3. "Ana ekrana ekle" ile uygulama gibi kullanın.';
      } else {
        netBadge.className = 'badge badge-warn';
        netBadge.textContent = 'Yalnız bu bilgisayar (127.0.0.1) — Tailscale algılanmadı';
        guide.textContent = 'Telefondan bağlanmak için bilgisayara ve telefona Tailscale kurun, sonra CLI Agent Remote penceresini yeniden açın; QR otomatik olarak güvenli Tailscale adresinizle üretilir.';
      }
    } catch {
      if (request === pairRequest && dlg.open) liveStatus.textContent = 'QR kodu oluşturulamadı.';
    }
  }

  // --- Task Inspector Dialog ---
  let inspectorRequest = 0;
  let inspectorTimer;
  let inspectorOpener = null;
  $('task-dialog').addEventListener('close', () => {
    inspectorRequest++;
    clearTimeout(inspectorTimer);
    const target = inspectorOpener;
    inspectorOpener = null;
    if (target && target.isConnected && !target.closest('[hidden]')) target.focus?.();
  });
  async function openTaskInspector(taskId, polling = false) {
    const request = ++inspectorRequest;
    clearTimeout(inspectorTimer);
    const dlg = $('task-dialog');
    const body = $('task-dialog-body');
    if (!polling && !dlg.open) {
      inspectorOpener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    }
    if (!polling) body.replaceChildren(el('p', { className: 'muted', text: 'Görev yükleniyor…' }));
    if (!dlg.open) dlg.showModal();
    try {
      const { task } = await api(`/r/tasks/${encodeURIComponent(taskId)}`);
      if (request !== inspectorRequest || !dlg.open) return;
      if (!TERMINAL_STATES.has(task.state)) inspectorTimer = setTimeout(() => void openTaskInspector(taskId, true), 2500);
      const [label, cls] = STATE_LABELS[task.state] || [task.state || '?', 'badge'];
      const meta = findRouteMeta(task.routeId);
      const eventLines = [...(task.events || [])].sort((a, b) => Date.parse(a.time) - Date.parse(b.time)).map(formatEventLine).filter(Boolean);
      const timeoutText = task.timeoutSeconds > 0 ? durationLabel(task.timeoutSeconds * 1000) : 'Sınırsız';
      const silentText = Number.isFinite(task.timing?.silentMs) ? ` · Son çıktıdan beri: ${durationLabel(task.timing.silentMs)}` : '';
      body.replaceChildren(...[
        el('div', { className: 'card-row' }, [
          el('div', { className: 'msg-model-stack' }, [
            el('strong', { text: task.reportedModel || task.modelId || task.routeId || 'Görev' }),
            meta?.toolLabel ? el('span', { className: 'tool-pill', text: meta.toolLabel }) : null,
            meta && subscriptionText({ ...meta, routeId: task.routeId }) ? el('span', { className: 'sub-pill', text: subscriptionText({ ...meta, routeId: task.routeId }) }) : null,
          ]),
          el('span', { className: `badge ${cls}`, text: label }),
        ]),
        timingCard(task),
        el('div', { className: 'muted', text: `Zaman aşımı: ${timeoutText}${silentText}` }),
        el('div', { className: 'muted mono', text: `ID: ${task.id}` }),
        task.workspace ? el('div', { className: 'muted mono', text: `Klasör: ${task.workspace}` }) : null,
        task.error ? el('div', { className: 'error-box', text: cleanErrorMessage(task.errorDetail || task.error, task.error) }) : null,
        task.result ? el('div', {}, [el('div', { className: 'sub-label', text: 'Yanıt' }), renderMarkdown(task.result)]) : null,
        eventLines.length ? el('div', {}, [
          el('div', { className: 'sub-label', text: `Adımlar & olaylar (${eventLines.length})` }),
          el('pre', { className: 'code-block', text: eventLines.join('\n') }),
        ]) : null,
      ].filter(Boolean));
    } catch (err) {
      if (request !== inspectorRequest || !dlg.open) return;
      body.replaceChildren(el('div', { className: 'error-box', text: err.message }),
        el('button', { type: 'button', className: 'btn btn-secondary', text: 'Yeniden yükle', onClick: () => void openTaskInspector(taskId) }));
    }
  }

  // --- Seamless 1-Tap HTTPS Session Handoff (Mobile Mic + PWA) ---
  function shouldOfferHttpsUpgrade() {
    if (window.isSecureContext) return false;
    const host = String(location.hostname || '').toLowerCase();
    if (host === '127.0.0.1' || host === 'localhost' || host === '::1') return false;
    return Boolean(state.tailscaleHttpsUrl || state.tailscaleIp);
  }

  async function switchToHttps() {
    toast('Güvenli HTTPS oturumu hazırlanıyor…');
    try {
      if (!state.tailscaleHttpsUrl && state.tailscaleIp) {
        const enabled = await api('/r/tailscale/https', { method: 'POST', body: {} });
        state.tailscaleHttpsUrl = enabled.tailscaleHttpsUrl || null;
      }
      const res = await api('/r/pair', {
        method: 'POST',
        body: { label: state.device?.label || 'Telefon', useTailscale: true },
      });
      if (res.url && res.url.startsWith('https://')) {
        window.location.href = res.url;
        return;
      }
      toast('Tailscale HTTPS adresi hazır değil. Ayarlar → "HTTPS Aç" düğmesini deneyin.', true);
    } catch (err) {
      toast(cleanErrorMessage(err.message), true);
    }
  }

  // --- Chats & Live SSE Streaming (with Auto-Reconnect & Background Sync) ---
  function clearStreamTimer(taskId) {
    const timer = state.streamTimers.get(taskId);
    if (timer) {
      clearTimeout(timer);
      state.streamTimers.delete(taskId);
    }
  }

  function closeAllStreams() {
    for (const es of state.streams.values()) es.close();
    state.streams.clear();
    for (const timer of state.streamTimers.values()) clearTimeout(timer);
    state.streamTimers.clear();
    state.streamRetries.clear();
  }

  async function syncActiveChat(chatId = state.activeChatId) {
    if (!chatId || state.syncingChat) return;
    if (state.activeChatId && chatId !== state.activeChatId) return;
    state.syncingChat = true;
    try {
      const { chat } = await api(`/r/chats/${encodeURIComponent(chatId)}`);
      if (state.activeChatId !== chatId) return;
      const feed = $('messages-feed');
      const nearBottom = !feed || (feed.scrollHeight - feed.scrollTop - feed.clientHeight) < 160;
      if (state.sending || (state.activeChat?.id === chat.id && state.activeChat.messages.length > chat.messages.length)) return;
      if (lastChatTurn(chat)?.taskId !== lastChatTurn(state.activeChat)?.taskId) restoreChatSelection(chat);
      state.activeChat = chat;
      renderTopbarAndStatus();
      renderWorkspaceStrip();
      renderMessages(nearBottom);
      for (const msg of chat.messages || []) {
        if (msg.role === 'assistant' && msg.taskId && !TERMINAL_STATES.has(msg.state)) {
          watchTask(chat.id, msg.taskId);
        }
      }
    } catch {
      // Transient offline / background wake error; next tick will retry
    } finally {
      state.syncingChat = false;
    }
  }

  function watchTask(chatId, taskId) {
    if (!taskId || state.streams.has(taskId)) return;
    clearStreamTimer(taskId);
    const es = new EventSource(`/r/stream?taskId=${encodeURIComponent(taskId)}&chatId=${encodeURIComponent(chatId)}`);
    state.streams.set(taskId, es);

    const applyUpdate = payload => {
      const task = payload?.task;
      if (!task || !state.activeChat || state.activeChat.id !== chatId) return;
      const msg = state.activeChat.messages.find(m => m.role === 'assistant' && m.taskId === taskId);
      if (msg) {
        msg.state = task.state;
        msg.queueReason = task.queueReason || null;
        msg.blockedBy = task.blockedBy || null;
        msg.result = task.result || '';
        msg.error = task.error || null;
        msg.errorDetail = task.errorDetail || '';
        msg.report = task.report || null;
        msg.reportedModel = task.reportedModel || msg.reportedModel;
        msg.progressUnknown = task.progressUnknown;
        msg.outcomeVerified = task.outcomeVerified;
        msg.lastActivity = task.lastActivity;
        msg.completedAt = task.completedAt;
        msg.timing = task.timing;
        msg.sessionStatus = task.sessionStatus || null;
        const latestAssistant = [...state.activeChat.messages].reverse().find(m => m.role === 'assistant');
        if (['changed', 'unavailable'].includes(task.sessionStatus)) {
          if (latestAssistant?.taskId === taskId) state.activeChat.nativeSession = null;
        } else if (task.sessionId) {
          msg.sessionId = task.sessionId;
          if (!latestAssistant || latestAssistant.taskId === taskId) {
            state.activeChat.nativeSession = {
              sessionId: task.sessionId,
              routeId: msg.routeId || '',
              modelId: msg.modelId || '',
              adapter: msg.adapter || '',
              group: msg.group || '',
              workspace: msg.workspace || '',
            };
          }
          renderTopbarAndStatus();
        }
        if (task.state === 'failed' && msg.resumedSession && /session.{0,32}(expired|not found|invalid|no longer exists)/i.test(task.errorDetail || '')) {
          if (state.activeChat.nativeSession?.sessionId === (task.sessionId || msg.resumedSessionId)) {
            state.activeChat.nativeSession = null;
            renderTopbarAndStatus();
          }
        }
        renderTopbarAndStatus();
        msg.events = (task.events || []).slice(-30);
        renderMessages(true);
      }
    };

    es.addEventListener('update', e => {
      state.streamRetries.set(taskId, 0);
      try { applyUpdate(JSON.parse(e.data)); } catch { /* ignore */ }
    });
    es.addEventListener('done', e => {
      try { applyUpdate(JSON.parse(e.data)); } catch { /* ignore */ }
      es.close();
      state.streams.delete(taskId);
      clearStreamTimer(taskId);
      state.streamRetries.delete(taskId);
      void refreshState(false);
    });
    es.addEventListener('stream_error', e => {
      es.close();
      state.streams.delete(taskId);
      clearStreamTimer(taskId);
      state.streamRetries.delete(taskId);
      try {
        const info = JSON.parse(e.data);
        if (info?.message) toast(info.message, true);
      } catch { /* ignore */ }
    });
    es.addEventListener('error', () => {
      es.close();
      state.streams.delete(taskId);
      if (!state.activeChat || state.activeChat.id !== chatId) return;
      const msg = state.activeChat.messages.find(m => m.role === 'assistant' && m.taskId === taskId);
      if (msg && TERMINAL_STATES.has(msg.state)) {
        state.streamRetries.delete(taskId);
        return;
      }
      const attempt = (state.streamRetries.get(taskId) || 0) + 1;
      state.streamRetries.set(taskId, attempt);
      void syncActiveChat(chatId);
      if (attempt <= 20) {
        const delayMs = Math.min(15_000, 1500 * Math.pow(2, Math.min(attempt - 1, 4)));
        const timer = setTimeout(() => {
          state.streamTimers.delete(taskId);
          if (!state.activeChat || state.activeChat.id !== chatId) return;
          const current = state.activeChat.messages.find(m => m.role === 'assistant' && m.taskId === taskId);
          if (current && !TERMINAL_STATES.has(current.state)) watchTask(chatId, taskId);
        }, delayMs);
        state.streamTimers.set(taskId, timer);
      }
    });
  }

  async function openChat(chatId) {
    const visit = ++navigation;
    closeAllStreams();
    state.activeChatId = chatId;
    renderDraft();
    try { localStorage.setItem(ACTIVE_CHAT_KEY, chatId); } catch { /* ignore */ }
    renderChatList();
    try {
      const { chat } = await api(`/r/chats/${encodeURIComponent(chatId)}`);
      if (navigation !== visit || state.activeChatId !== chatId) return;
      state.activeChat = chat;
      restoreChatSelection(chat);
      renderTopbarAndStatus();
      renderWorkspaceStrip();
      renderMessages(true);
      for (const msg of chat.messages || []) {
        if (msg.role === 'assistant' && msg.taskId && !TERMINAL_STATES.has(msg.state)) {
          watchTask(chat.id, msg.taskId);
        }
      }
    } catch (err) {
      if (state.activeChatId === chatId) toast(err.message, true);
    }
  }

  async function createNewChat(preferredWorkspace = undefined) {
    const visit = ++navigation;
    const adopt = state.activeChatId === null;
    const ws = preferredWorkspace !== undefined ? preferredWorkspace : (state.activeChat?.workspace || '');
    try {
      closeAllStreams();
      const { chat } = await api('/r/chats', { method: 'POST', body: { workspace: ws } });
      state.chats = [{ id: chat.id, title: chat.title, workspace: chat.workspace, updatedAt: chat.updatedAt, messageCount: 0 }, ...state.chats];
      if (visit !== navigation) return null;
      if (adopt) drafts.adopt(chat.id);
      state.activeChatId = chat.id;
      renderDraft();
      try { localStorage.setItem(ACTIVE_CHAT_KEY, chat.id); } catch { /* ignore */ }
      state.activeChat = chat;
      restoreChatSelection(chat);
      renderTopbarAndStatus();
      renderChatList();
      renderWorkspaceStrip();
      renderMessages(false);
      $('prompt-input').focus();
      return chat;
    } catch (err) {
      toast(err.message, true);
      return null;
    }
  }

  async function submitPromptPayload(rawText, rawAttachments = [], { clearComposer = false } = {}) {
    if (state.sending || drafts.forChat(state.activeChatId).reading) return false;
    const snapshot = clearComposer ? drafts.snapshot(state.activeChatId) : null;
    const text = String(rawText || '').trim();
    const attachments = Array.isArray(rawAttachments) ? [...rawAttachments] : [];
    if (!text && !attachments.length) return false;

    if (remoteSendBlock(state)) {
      toast('Gönderim için uygun model yok.', true);
      return false;
    }
    if (!state.activeChatId) {
      state.sending = true;
      updateSendButton();
      const created = await createNewChat('');
      state.sending = false;
      updateSendButton();
      if (!created || state.activeChatId !== created.id) return false;
    }
    if (remoteSendBlock(state)) return false;
    if (state.activeChat?.id !== state.activeChatId) {
      toast('Sohbet yüklenene kadar bekleyin.');
      return false;
    }
    if (['changed', 'unavailable'].includes(lastChatTurn(state.activeChat)?.sessionStatus)) {
      toast('Oturum kullanılamıyor. Yeni sohbet açın. Eski mesajlar otomatik aktarılmaz.', true);
      return false;
    }
    if (!state.selection.includeContext && state.activeChat?.messages?.some(m => m.role === 'assistant' && m.taskId)) {
      toast('Bu sohbete devam etmek için bağlamı açın veya yeni sohbet başlatın.', true);
      return false;
    }
    const workspace = state.activeChat?.workspace || '';
    const modelObj = findModelObj(state.selection.routeId, state.selection.modelId);
    const modelKinds = Array.isArray(modelObj?.kinds) ? modelObj.kinds : ['text', 'read', 'write'];
    const kind = !workspace
      ? 'text'
      : (modelKinds.includes('write') ? 'write' : modelKinds.includes('read') ? 'read' : 'text');
    const cleanEffort = state.selection.effort && state.selection.effort !== 'default' ? state.selection.effort : '';

    state.sending = true;
    updateSendButton();
    try {
      const chatId = state.activeChatId;
      const payload = {
          prompt: text,
          attachments,
          workspace,
          kind,
          ...(!workspace ? { mode: 'response' } : {}),
          includeContext: state.selection.includeContext,
          ...(state.selection.routeId && state.selection.modelId && modelObj?.billing === 'free' ? { freeOnly: true } : {}),
          ...(state.selection.group ? { group: state.selection.group } : {}),
          ...(state.selection.routeId ? { routeId: state.selection.routeId } : {}),
          ...(state.selection.modelId ? { modelId: state.selection.modelId } : {}),
          ...(cleanEffort ? { effort: cleanEffort } : {}),
      };
      const signature = JSON.stringify(payload);
      const pending = state.pendingSends.get(chatId);
      const idempotencyKey = pending?.signature === signature ? pending.key
        : [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');
      state.pendingSends.set(chatId, { signature, key: idempotencyKey });
      const res = await api(`/r/chats/${encodeURIComponent(chatId)}/send`, {
        method: 'POST', body: { ...payload, idempotencyKey },
      });
      state.pendingSends.delete(chatId);
      if (snapshot) {
        drafts.acknowledge(snapshot);
        if (state.activeChatId === chatId) renderDraft();
      }
      if (state.activeChatId === chatId) {
        state.activeChat = res.chat;
        restoreChatSelection(res.chat);
        renderTopbarAndStatus();
        renderMessages(true);
      }
      if (res.task?.id) watchTask(res.chat.id, res.task.id);
      void refreshState(false);
      return true;
    } catch (err) {
      toast(cleanErrorMessage(err.message), true);
      return false;
    } finally {
      state.sending = false;
      updateSendButton();
    }
  }

  async function sendPrompt(event) {
    event.preventDefault();
    const input = $('prompt-input');
    await submitPromptPayload(input.value, state.pendingAttachments, { clearComposer: true });
  }

  // --- Mobile-Fixed Voice Dictation (Android Chrome / iOS Safari / Tailscale HTTPS) ---
  async function toggleVoiceDictation() {
    const input = $('prompt-input');
    if (!window.isSecureContext) {
      if (state.tailscaleHttpsUrl) { await switchToHttps(); return; }
      if (state.tailscaleHttpsUrl || state.tailscaleIp) {
        const ok = await askConfirm({
          title: 'HTTPS bağlantısına geç',
          message: 'Mikrofon yalnızca güvenli HTTPS bağlantısında çalışır. Oturumunuz otomatik taşınarak HTTPS adresine geçilsin mi? (Yeni QR kod gerekmez.)',
          confirmLabel: 'HTTPS’ye Geç',
          danger: false,
        });
        if (ok) {
          void switchToHttps();
          return;
        }
      }
      input.focus();
      toast(
        state.tailscaleHttpsUrl
          ? `Mikrofon için güvenli HTTPS adresini açın: ${state.tailscaleHttpsUrl}`
          : 'HTTP bağlantıda tarayıcı mikrofonu kısıtlıdır. Ayarlar → "HTTPS Aç" ile güvenli bağlantıyı etkinleştirin.',
        true,
      );
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      input.focus();
      toast('Bu tarayıcı Web Speech desteklemiyor. Telefon klavyenizdeki mikrofon tuşuna dokunun.', true);
      return;
    }
    if (state.recording && state.recognition) {
      try { state.recognition.stop(); } catch { try { state.recognition.abort(); } catch { /* ignore */ } }
      return;
    }
    const isMobile = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
    const recordingDraft = drafts.forChat(state.activeChatId);
    const rec = new SpeechRec();
    rec.lang = 'tr-TR';
    rec.continuous = !isMobile;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const prefix = input.value ? `${input.value.trimEnd()} ` : '';

    rec.onstart = () => {
      state.recording = true;
      state.recognition = rec;
      $('mic-btn').classList.add('recording');
      $('mic-status').hidden = false;
    };
    rec.onresult = e => {
      if (drafts.forChat(state.activeChatId) !== recordingDraft) return;
      // Rebuild from e.results[0..length-1] with overlap suppression to prevent Android Chrome duplicate phrases.
      let sessionFinal = '';
      let sessionInterim = '';
      for (let i = 0; i < e.results.length; i++) {
        const piece = String(e.results[i][0]?.transcript || '').trim();
        if (!piece) continue;
        if (e.results[i].isFinal) {
          if (!sessionFinal || !sessionFinal.toLowerCase().endsWith(piece.toLowerCase())) {
            sessionFinal = sessionFinal ? `${sessionFinal} ${piece}` : piece;
          }
        } else {
          sessionInterim = sessionInterim ? `${sessionInterim} ${piece}` : piece;
        }
      }
      const combined = [sessionFinal, sessionInterim].filter(Boolean).join(' ');
      input.value = `${prefix}${combined}`.trimStart();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      updateSendButton();
    };
    rec.onerror = e => {
      if (e.error === 'aborted') return;
      if ((e.error === 'not-allowed' || e.error === 'service-not-allowed') && navigator.mediaDevices?.getUserMedia) {
        // Trigger explicit Android PWA / Chrome microphone permission prompt if not permanently blocked.
        navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
          stream.getTracks().forEach(t => t.stop());
          toast('Mikrofon izni verildi. Konuşmak için mikrofon düğmesine tekrar dokunun.');
        }).catch(() => {
          toast('Mikrofon izni kapalı. Tarayıcı site ayarlarından mikrofon iznini açın veya klavye mikrofonunu kullanın.', true);
        });
        return;
      }
      const msg = e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'Mikrofon izni kapalı. Tarayıcı site ayarlarından mikrofonu açın veya telefon klavye mikrofonunu kullanın.'
        : e.error === 'audio-capture'
          ? 'Mikrofon cihazına erişilemedi. Başka bir uygulama mikrofonu kullanıyor olabilir.'
          : e.error === 'network'
            ? 'Ses tanıma servisine ağ erişimi sağlanamadı. Telefon klavye mikrofonunu kullanabilirsiniz.'
            : e.error === 'no-speech' ? 'Ses algılanmadı.' : `Ses hatası: ${e.error}`;
      toast(msg, true);
    };
    rec.onend = () => {
      state.recording = false;
      if (state.recognition === rec) state.recognition = null;
      $('mic-btn').classList.remove('recording');
      $('mic-status').hidden = true;
      updateSendButton();
    };
    try {
      rec.start();
    } catch (err) {
      state.recording = false;
      state.recognition = null;
      $('mic-btn').classList.remove('recording');
      $('mic-status').hidden = true;
      toast(err.message || 'Mikrofon başlatılamadı.', true);
    }
  }

  // --- Main State Refresh ---
  let stateRequest = 0;
  let initialChatPending = false;
  let loadedRemoteVersion = '';
  async function refreshState(openInitialChat = false) {
    const request = ++stateRequest;
    initialChatPending ||= openInitialChat;
    try {
      const data = await api('/r/state');
      if (request !== stateRequest) return;
      if (data.remoteVersion) {
        if (!loadedRemoteVersion) loadedRemoteVersion = data.remoteVersion;
        else if (data.remoteVersion !== loadedRemoteVersion && !state.sending && !state.recording && !drafts.busy() && !$('prompt-input')?.value.trim()) {
          location.reload();
          return;
        }
      }
      state.remoteVersion = data.remoteVersion || '';
      state.device = data.device || null;
      state.availability = 'ready';
      state.poolHealth = data.poolHealth || null;
      state.poolsLoaded = data.poolsLoaded !== false && Array.isArray(data.pools);
      state.pools = Array.isArray(data.pools) ? data.pools : [];
      state.models = data.models || [];
      state.quotas = data.quotas || [];
      state.connections = data.connections || [];
      state.tasks = data.tasks || [];
      state.chats = data.chats || [];
      state.sharedFolders = data.sharedFolders || [];
      state.favoriteFolders = data.favoriteFolders || [];
      state.recentFolders = data.recentFolders || [];
      state.workspaceRoots = data.workspaceRoots || [];
      // Clear stale saved model/group for brand-new chats only when every pool loaded cleanly.
      if (state.poolHealth?.status === 'ok' && state.poolsLoaded && state.pools.every(p => p.modelsLoaded !== false) && !lastChatTurn(state.activeChat)) {
        const sel = state.selection;
        let changed = false;
        if (sel.modelId) {
          const stillPooled = state.pools.some(p => (p.models || []).some(m => m.modelId === sel.modelId && (!sel.routeId || m.routeId === sel.routeId)));
          if (!stillPooled) {
            sel.routeId = '';
            sel.modelId = '';
            sel.modelName = '';
            sel.effort = '';
            changed = true;
          }
        }
        if (sel.group && !state.pools.some(p => p.id === sel.group)) {
          sel.group = '';
          changed = true;
        }
        if (changed) saveSelection();
      }
      state.canPickNativeFolder = Boolean(data.canPickNativeFolder);
      state.canManagePool = data.canManagePool !== false;
      state.devices = data.devices || [];
      state.tailscaleIp = data.tailscaleIp || null;
      state.tailscaleHttpsUrl = data.tailscaleHttpsUrl || null;
      state.port = data.port || 43128;
      state.hostMode = data.hostMode || '127.0.0.1';

      renderTopbarAndStatus();
      renderChatList();
      renderWorkspaceStrip();
      if (state.view === 'calls') renderCallsView();
      if (state.view === 'pools') renderPoolsView();
      if (state.view === 'settings') renderSettingsView();
      if ($('quotas-dialog').open) renderQuotaCardsInto($('quotas-dialog-body'));

      if (initialChatPending) {
        initialChatPending = false;
        const preferred = state.activeChatId && state.chats.some(c => c.id === state.activeChatId)
          ? state.activeChatId
          : state.chats[0]?.id;
        if (preferred) await openChat(preferred);
        else await createNewChat('');
      }
    } catch (err) {
      if (request === stateRequest) {
        state.availability = 'unreachable';
        renderTopbarAndStatus();
        if ($('model-dialog').open) renderModelPicker();
      }
    }
  }

  // --- Wire Events ---
  function bindEvents() {
    document.querySelectorAll('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    $('topbar-back-btn').addEventListener('click', () => switchView('chat'));
    $('topbar-settings-btn').addEventListener('click', () => switchView(state.view === 'settings' ? 'chat' : 'settings'));
    $('quick-pool-btn').addEventListener('click', () => openQuotasOverlay());
    $('composer-open-pools-btn').addEventListener('click', () => switchView('pools'));

    $('new-chat-btn').addEventListener('click', () => { switchView('chat'); void createNewChat(); });
    $('mobile-new-chat-btn').addEventListener('click', () => { switchView('chat'); void createNewChat(); });
    $('quick-new-chat-btn').addEventListener('click', () => { switchView('chat'); void createNewChat(); });

    // Antigravity-style Model Picker + In-Chat Quotas Overlay
    $('model-pill-btn').addEventListener('click', () => {
      state.pickerQuery = '';
      $('model-search-input').value = '';
      renderModelPicker();
      $('model-dialog').showModal();
      const selectedRow = $('picker-groups-list')?.querySelector('.model-row.selected, .picker-cat-auto.selected');
      selectedRow?.scrollIntoView({ block: 'nearest' });
    });
    $('model-search-input').addEventListener('input', e => {
      state.pickerQuery = e.target.value;
      renderModelPicker();
    });
    $('model-dialog').addEventListener('close', () => {
      if (state.view === 'chat' && !document.querySelector('dialog[open]')) $('model-pill-btn').focus();
    });
    $('picker-view-quotas-btn').addEventListener('click', () => {
      $('model-dialog').close();
      openQuotasOverlay();
    });
    $('quotas-dialog-refresh-btn').addEventListener('click', async () => {
      toast('Canlı kotalar sorgulanıyor…');
      try {
        await api('/r/quotas/refresh', { method: 'POST', body: {} });
        await refreshState(false);
        toast('Kotalar güncellendi.');
      } catch (err) { toast(err.message, true); }
    });

    // Document Attachment, Drag/Drop & Paste
    $('attach-doc-btn').addEventListener('click', () => $('doc-file-input').click());
    $('doc-file-input').addEventListener('change', e => {
      void addFilesAsAttachments(e.target.files);
      e.target.value = '';
    });
    const composerCard = $('composer-card');
    composerCard.addEventListener('dragover', e => { e.preventDefault(); composerCard.classList.add('drag-over'); });
    composerCard.addEventListener('dragleave', () => composerCard.classList.remove('drag-over'));
    composerCard.addEventListener('drop', e => {
      e.preventDefault();
      composerCard.classList.remove('drag-over');
      if (e.dataTransfer?.files?.length) void addFilesAsAttachments(e.dataTransfer.files);
    });
    $('prompt-input').addEventListener('paste', e => {
      const files = e.clipboardData?.files;
      if (files && files.length) {
        e.preventDefault();
        void addFilesAsAttachments(files);
      }
    });

    // Document Viewer Dialog actions
    $('doc-copy-btn').addEventListener('click', async () => {
      try { await copyText(state.activeDoc.content); toast('Doküman kopyalandı.'); }
      catch { toast('Kopyalanamadı.', true); }
    });
    $('doc-download-btn').addEventListener('click', () => downloadTextFile(state.activeDoc.name, state.activeDoc.content));

    // Folder Picker & Shared Folders (drives + folders + subfolders)
    $('folder-picker-btn').addEventListener('click', () => {
      state.folderDialogPurpose = 'workspace';
      $('folder-dialog').showModal();
      void loadFolderBrowser(state.activeChat?.workspace || '');
    });
    $('folder-no-project-btn').addEventListener('click', () => void selectWorkspace('', true));
    $('folder-dialog-native-pick-btn').addEventListener('click', () => void pickNativeFolder(state.folderDialogPurpose === 'shared'));
    $('folder-up-btn').addEventListener('click', () => void loadFolderBrowser(state.folderBrowser.parent || '', state.folderDialogPurpose === 'shared' || !state.folderBrowser.restricted));
    $('folder-select-current-btn').addEventListener('click', () => {
      if (state.folderDialogPurpose === 'shared') void addSharedFolder(state.folderBrowser.current, true);
      else void selectWorkspace(state.folderBrowser.current, true);
    });
    $('folder-star-btn').addEventListener('click', async () => {
      if (!state.folderBrowser.current) return;
      try {
        const res = await api('/r/folders/favorite', { method: 'POST', body: { path: state.folderBrowser.current } });
        state.favoriteFolders = res.favoriteFolders || [];
        renderFolderBrowser();
        renderWorkspaceStrip();
      } catch (err) { toast(err.message, true); }
    });

    // Single unified "📁 Klasör Seç" button in Settings:
    // Opens the interactive folder & drive browser immediately (works on desktop and phone,
    // and includes the native Windows dialog button inside the sheet).
    $('add-shared-folder-btn').addEventListener('click', () => {
      state.folderDialogPurpose = 'shared';
      $('folder-dialog').showModal();
      void loadFolderBrowser('', true);
    });

    $('context-toggle-btn').addEventListener('click', () => {
      if (state.selection.includeContext && state.activeChat?.messages?.some(m => m.role === 'assistant' && m.taskId)) {
        toast('Bağlamı sıfırlamak için yeni bir sohbet açın.');
        return;
      }
      state.selection.includeContext = !state.selection.includeContext;
      saveSelection();
      renderTopbarAndStatus();
    });

    document.querySelectorAll('.quick-prompt-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        $('prompt-input').value = btn.dataset.prompt || '';
        $('prompt-input').dispatchEvent(new Event('input', { bubbles: true }));
        $('prompt-input').focus();
      });
    });

    // IME-safe Enter submit (ime-safe-enter-submit)
    const composerForm = $('composer-form');
    const promptInput = $('prompt-input');
    composerForm.addEventListener('submit', sendPrompt);
    promptInput.addEventListener('input', () => {
      drafts.edit(state.activeChatId, promptInput.value);
      updateSendButton();
      resizePrompt();
    });
    promptInput.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey) return;
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) return;
      if (!state.sending && (promptInput.value.trim() || state.pendingAttachments.length)) composerForm.requestSubmit();
    });

    $('mic-btn').addEventListener('click', toggleVoiceDictation);

    // Calls actions
    $('refresh-calls-btn').addEventListener('click', () => void refreshState(false));
    $('clear-calls-btn').addEventListener('click', async () => {
      const choice = $('clear-calls-category');
      const ok = await askConfirm({
        title: 'Çağrı geçmişini temizle',
        message: `${choice.selectedOptions[0].textContent} tüm geçmişten silinsin mi? Görünmeyen kayıtlar da silinir.`,
        confirmLabel: 'Temizle',
        danger: true,
      });
      if (!ok) return;
      try {
        await api(`/r/tasks/clear?category=${encodeURIComponent(choice.value)}`, { method: 'POST', body: {} });
        toast('Çağrı geçmişi temizlendi.');
        await refreshState(false);
      } catch (err) { toast(err.message, true); }
    });

    // Pools / Catalog / Quotas sub-tabs & search
    document.querySelectorAll('[data-pool-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.poolSubtab = btn.dataset.poolSubtab;
        try { localStorage.setItem(POOL_SUBTAB_KEY, state.poolSubtab); } catch { /* ignore */ }
        renderPoolsView();
      });
    });
    $('pools-search-input').addEventListener('input', e => {
      state.poolsSearch = e.target.value;
      renderPoolsView();
    });
    $('refresh-quotas-btn').addEventListener('click', async () => {
      toast('Canlı kotalar sorgulanıyor…');
      try {
        await api('/r/quotas/refresh', { method: 'POST', body: {} });
        await refreshState(false);
        toast('Kotalar güncellendi.');
      } catch (err) { toast(err.message, true); }
    });

    document.querySelectorAll('[data-theme]').forEach(btn => {
      btn.addEventListener('click', () => applyTheme(btn.dataset.theme, true));
    });

    $('banner-switch-https-btn')?.addEventListener('click', () => void switchToHttps());
    $('switch-https-btn')?.addEventListener('click', () => void switchToHttps());
    $('banner-dismiss-https-btn')?.addEventListener('click', () => {
      try { sessionStorage.setItem('remote-https-dismissed', '1'); } catch { /* ignore */ }
      const b = $('https-upgrade-banner');
      if (b) b.hidden = true;
    });

    const controlPool = async operation => {
      const available = operation === 'start' ? 'stopped' : 'ok';
      if (!state.canManagePool || state.availability !== 'ready' || state.poolHealth?.status !== available || state.poolOperation) return;
      state.poolOperation = operation;
      renderPoolControls();
      try {
        const res = await api(`/r/pool/${operation}`, { method: 'POST', body: operation === 'stop' ? { force: false } : {} });
        if (res.confirmRequired && operation !== 'stop') {
          toast(res.message || 'Aktif görev var, yeniden başlatma ertelendi.', true);
          return;
        }
        if (operation === 'restart') {
          toast('Servis yeniden başlatılıyor…');
          await new Promise(resolve => setTimeout(resolve, 2500));
        }
        if (operation === 'stop' && res.confirmRequired) {
          const ok = await askConfirm({
            title: 'Servisi zorla durdur',
            message: `${res.activeCount} aktif görev çalışıyor. Yine de zorla durdurulsun mu?`,
            confirmLabel: 'Zorla Durdur',
            danger: true,
          });
          if (!ok) return;
          await api('/r/pool/stop', { method: 'POST', body: { force: true } });
        }
        if (operation === 'stop') {
          await new Promise(resolve => setTimeout(resolve, 250));
          toast('Servis durduruldu.');
        } else if (operation === 'start') toast('CLI Agent Pool başlatıldı.');
        await refreshState(false);
      } catch (err) { toast(err.message, true); }
      finally {
        state.poolOperation = '';
        renderPoolControls();
      }
    };
    for (const [id, operation] of [['pool-start-btn', 'start'], ['banner-start-pool-btn', 'start'],
      ['pool-restart-btn', 'restart'], ['pool-stop-btn', 'stop']]) {
      $(id).addEventListener('click', () => void controlPool(operation));
    }

    $('open-pair-sidebar-btn').addEventListener('click', () => void openPairingDialog());
    $('pair-dialog').addEventListener('close', () => { pairRequest++; clearPairCode(); });
    $('open-pair-settings-btn').addEventListener('click', () => void openPairingDialog());
    $('regen-pair-btn').addEventListener('click', () => void openPairingDialog());
    $('copy-pair-url-btn').addEventListener('click', async () => {
      try { await copyText($('pair-url-input').value); toast('Eşleştirme bağlantısı kopyalandı.'); }
      catch { toast('Kopyalanamadı', true); }
    });
    $('copy-acl-btn').addEventListener('click', async () => {
      try { await copyText($('tailscale-acl-code').textContent); toast('Tailscale ACL kopyalandı.'); }
      catch { toast('Kopyalanamadı', true); }
    });
    $('enable-https-btn')?.addEventListener('click', async () => {
      toast('Tailscale HTTPS tüneli açılıyor…');
      try {
        const res = await api('/r/tailscale/https', { method: 'POST', body: {} });
        state.tailscaleHttpsUrl = res.tailscaleHttpsUrl || null;
        renderSettingsView();
        toast(`HTTPS aktif: ${state.tailscaleHttpsUrl}`);
      } catch (err) { toast(err.message, true); }
    });
  }

  // --- Boot ---
  applyTheme(readSavedTheme(), false);
  loadPreferences();
  switchView(state.view, { fromPopstate: true });
  initDialogLightDismiss();
  initMobileBackNavigation();
  bindEvents();
  installDomTranslator(document.body);
  bindLangControls();
  updateSendButton();
  void refreshState(true);
  const wakeSync = () => {
    if (document.hidden) return;
    void refreshState(false);
    void syncActiveChat();
  };
  document.addEventListener('visibilitychange', wakeSync);
  window.addEventListener('online', wakeSync);
  window.addEventListener('pageshow', wakeSync);
  setInterval(() => {
    if (!document.hidden) {
      void refreshState(false);
      if (state.activeChat?.messages?.some(m => m.role === 'assistant' && m.taskId && !TERMINAL_STATES.has(m.state))) {
        void syncActiveChat();
      }
    }
  }, 15_000);
})();
