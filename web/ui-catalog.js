// Single-source UI Element, Palette, Card Variation & Layout Catalog
// Shared by Pool Dashboard (web/) and Remote PWA (remote/public/).

export const UI_CATALOG_STORAGE_KEY = 'cli-agent-pool-ui-catalog-v1';

export const UI_PALETTES = Object.freeze([
  { id: 'studio', label: 'Arduvaz Stüdyo', darkBg: '#0c0f15', lightBg: '#f5f7fb' },
  { id: 'sage', label: 'Adaçayı & Keten', darkBg: '#101513', lightBg: '#f4f2ec' },
  { id: 'carbon', label: 'Nordik Karbon', darkBg: '#121316', lightBg: '#f2f3f6' },
]);

export const UI_CARD_VARIANTS = Object.freeze([
  { id: 'detailed', label: 'Standart', displayMode: 'detailed' },
  { id: 'compact', label: 'Kompakt', displayMode: 'detailed' },
  { id: 'mini', label: 'Mini + Yenilenme', displayMode: 'mini' },
  { id: 'row', label: 'Satır', displayMode: 'detailed' },
]);

export const UI_LAYOUT_VARIANTS = Object.freeze([
  { id: 'standard', label: 'Standart' },
  { id: 'focused', label: 'Odaklı (Sade Filtre)' },
  { id: 'split', label: 'Yan Kategoriler' },
]);

export const UI_ELEMENT_CATALOG = Object.freeze([
  {
    id: 'dropdowns',
    title: 'Açılır Menüler & Seçiciler',
    tokens: ['--menu-bg', '--menu-surface', '--menu-border', '--select-option-bg'],
    description: 'Tüm <select> seçenekleri ve açılır menü arka planları tek noktadan yönetilir.',
  },
  {
    id: 'buttons',
    title: 'Düğmeler',
    tokens: ['--accent-solid', '--raised', '--danger', '--control-h'],
    description: 'Birincil, ikincil ve tehlikeli eylem rolleri ile ortak odak halkası.',
  },
  {
    id: 'status-quotas',
    title: 'Durum & Kota Rozetleri',
    tokens: ['--ok', '--warn', '--danger', '--info'],
    description: '%20 / %50 eşikleri ve mini kartlarda dahi görünen yenilenme zamanı.',
  },
  {
    id: 'model-cards',
    title: 'Model Kart Varyasyonları',
    tokens: ['--card-pad-y', '--card-pad-x', '--card-gap', '--card-radius'],
    description: 'Standart, Kompakt, Mini + Yenilenme ve Satır görünümleri Ayarlar’dan seçilir.',
  },
  {
    id: 'dialogs',
    title: 'Diyalog & Güvenli Onay',
    tokens: ['--surface', '--border-strong', '--shadow-dialog', '--focus-ring'],
    description: 'Tehlikeli onaylarda ilk odak Vazgeç düğmesindedir; Esc ile güvenli çıkış.',
  },
]);

const validPalette = id => UI_PALETTES.some(p => p.id === id) ? id : 'studio';
const validCard = id => UI_CARD_VARIANTS.some(c => c.id === id) ? id : 'detailed';
const validLayout = id => UI_LAYOUT_VARIANTS.some(l => l.id === id) ? id : 'standard';

let memoryPrefs = { palette: 'studio', cardVariant: 'detailed', layoutVariant: 'standard' };

export function normalizeUiCatalogPrefs(raw = {}) {
  return {
    palette: validPalette(raw?.palette),
    cardVariant: validCard(raw?.cardVariant),
    layoutVariant: validLayout(raw?.layoutVariant),
  };
}

export function loadUiCatalogPrefs(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const raw = storage?.getItem?.(UI_CATALOG_STORAGE_KEY);
    if (raw) {
      memoryPrefs = normalizeUiCatalogPrefs(JSON.parse(raw));
      return { ...memoryPrefs };
    }
  } catch { /* storage blocked; keep in-memory fallback */ }
  return { ...memoryPrefs };
}

export function saveUiCatalogPrefs(patch = {}, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  memoryPrefs = normalizeUiCatalogPrefs({ ...memoryPrefs, ...patch });
  try {
    storage?.setItem?.(UI_CATALOG_STORAGE_KEY, JSON.stringify(memoryPrefs));
  } catch { /* storage blocked; keep in-memory fallback */ }
  return { ...memoryPrefs };
}

export function paletteMetaColor(paletteId, isLight = false) {
  const entry = UI_PALETTES.find(p => p.id === paletteId) || UI_PALETTES[0];
  return isLight ? entry.lightBg : entry.darkBg;
}

export function applyUiCatalogPrefs(prefs, doc = typeof document !== 'undefined' ? document : null) {
  const clean = normalizeUiCatalogPrefs(prefs);
  if (!doc?.documentElement) return clean;
  doc.documentElement.dataset.palette = clean.palette;
  doc.documentElement.dataset.cardVariant = clean.cardVariant;
  doc.documentElement.dataset.layoutVariant = clean.layoutVariant;
  const themeMeta = doc.querySelector?.('meta[name="theme-color"]');
  if (themeMeta) {
    const isLight = doc.documentElement.dataset.theme === 'light'
      || doc.querySelector?.('meta[name="color-scheme"]')?.content === 'light';
    themeMeta.content = paletteMetaColor(clean.palette, isLight);
  }
  return clean;
}

export function renderUiCatalogPreview(container, doc = typeof document !== 'undefined' ? document : null) {
  if (!container || !doc) return;
  const mk = (tag, text, cls) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const grid = mk('div', null, 'ui-catalog-grid');
  for (const spec of UI_ELEMENT_CATALOG) {
    const card = mk('div', null, 'ui-catalog-item');
    const head = mk('div', null, 'ui-catalog-head');
    head.append(mk('span', spec.title, 'ui-catalog-title'));
    card.append(head, mk('div', spec.tokens.join(' · '), 'ui-catalog-tokens'), mk('p', spec.description, 'hint'));
    const sample = mk('div', null, 'ui-catalog-sample');
    if (spec.id === 'dropdowns') {
      const sel = doc.createElement('select');
      sel.setAttribute('aria-label', 'Örnek açılır menü');
      for (const optLabel of ['Tüm durumlar', 'Hazır (kotası bilinen)', 'Yalnız ücretsiz']) {
        const opt = doc.createElement('option');
        opt.textContent = optLabel;
        sel.append(opt);
      }
      sample.append(sel);
    } else if (spec.id === 'buttons') {
      const pBtn = mk('button', 'Birincil', 'primary'); pBtn.type = 'button';
      const sBtn = mk('button', 'İkincil'); sBtn.type = 'button';
      const dBtn = mk('button', 'Tehlikeli', 'danger-soft'); dBtn.type = 'button';
      sample.append(pBtn, sBtn, dBtn);
    } else if (spec.id === 'status-quotas') {
      const pillOk = mk('span', null, 'quota-pill level-ok');
      pillOk.append(mk('span', '5s', 'quota-pill-period'), mk('span', '%84', 'quota-pill-pct'), mk('span', '↻ 18:30', 'quota-pill-reset'));
      const pillLow = mk('span', null, 'quota-pill level-low');
      pillLow.append(mk('span', '7g', 'quota-pill-period'), mk('span', '%8', 'quota-pill-pct'), mk('span', '↻ 02/01 12:00', 'quota-pill-reset'));
      sample.append(pillOk, pillLow, mk('span', 'Hazır', 'badge ok'), mk('span', 'Giriş gerekli', 'badge warning'));
    } else if (spec.id === 'model-cards') {
      for (const v of UI_CARD_VARIANTS) sample.append(mk('span', v.label, 'badge subtle'));
    } else if (spec.id === 'dialogs') {
      sample.append(mk('span', 'İlk odak: Vazgeç', 'badge ok'), mk('span', 'Esc: Kapat', 'badge subtle'));
    }
    card.append(sample);
    grid.append(card);
  }
  container.replaceChildren(grid);
}
