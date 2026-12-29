// Single-source Interactive UI Element, Theme, Font, Card & Layout Catalog
// Shared by Pool Dashboard (web/) and Companion Remote PWA (remote/public/).

export const UI_CATALOG_STORAGE_KEY = 'cli-agent-pool-ui-catalog-v1';

export const UI_PALETTES = Object.freeze([
  { id: 'studio', label: 'Arduvaz Stüdyo', darkBg: '#0c0f15', lightBg: '#f5f7fb', swatch: '#4f46e5', accentLight: '#4338ca' },
  { id: 'sage', label: 'Adaçayı & Keten', darkBg: '#101513', lightBg: '#f4f2ec', swatch: '#237f67', accentLight: '#186452' },
  { id: 'carbon', label: 'Nordik Karbon', darkBg: '#121316', lightBg: '#f2f3f6', swatch: '#9e5418', accentLight: '#964f16' },
  { id: 'ocean', label: 'Okyanus Mürekkebi', darkBg: '#0b111b', lightBg: '#f1f5f9', swatch: '#026aa2', accentLight: '#0369a1' },
  { id: 'graphite', label: 'Sıcak Grafit', darkBg: '#141413', lightBg: '#f5f5f4', swatch: '#0f766e', accentLight: '#0f766e' },
]);

export const UI_FONTS = Object.freeze([
  { id: 'system', label: 'Sistem / Inter' },
  { id: 'geometric', label: 'Geometrik Sans' },
  { id: 'humanist', label: 'Okuma Sans' },
  { id: 'technical', label: 'Teknik Aksanlı' },
]);

export const UI_SCALES = Object.freeze([
  { id: 'compact', label: 'Kompakt (13px)' },
  { id: 'standard', label: 'Standart (14px)' },
  { id: 'comfortable', label: 'Rahat (15px)' },
]);

export const UI_BUTTON_STYLES = Object.freeze([
  { id: 'soft', label: 'Yumuşak (8px)' },
  { id: 'sharp', label: 'Keskin (4px)' },
  { id: 'pill', label: 'Hap (999px)' },
]);

export const UI_CHIP_STYLES = Object.freeze([
  { id: 'subtle', label: 'Klasik Köşeli' },
  { id: 'underline', label: 'Alt Çizgili' },
  { id: 'pill', label: 'Yuvarlak Hap' },
]);

export const UI_CARD_VARIANTS = Object.freeze([
  { id: 'detailed', label: 'Standart', displayMode: 'detailed' },
  { id: 'compact', label: 'Kompakt', displayMode: 'detailed' },
  { id: 'mini', label: 'Mini + Yenilenme', displayMode: 'mini' },
  { id: 'ultra', label: 'Ultra Mini', displayMode: 'mini' },
  { id: 'row', label: 'Satır', displayMode: 'detailed' },
]);

export const UI_LAYOUT_VARIANTS = Object.freeze([
  { id: 'standard', label: 'Standart' },
  { id: 'focused', label: 'Odaklı' },
  { id: 'split', label: 'Yan Kategoriler' },
  { id: 'topsearch', label: 'Üst Arama' },
]);

export const UI_DEFAULT_PREFS = Object.freeze({
  palette: 'studio',
  font: 'system',
  scale: 'standard',
  buttonStyle: 'soft',
  chipStyle: 'subtle',
  cardVariant: 'detailed',
  layoutVariant: 'standard',
});

export const UI_CATALOG_DIMENSIONS = Object.freeze([
  { key: 'palette', title: 'Renk Paleti', options: UI_PALETTES, tokens: ['--page', '--surface', '--accent-solid', '--border'] },
  { key: 'font', title: 'Yazı Tipi (Font)', options: UI_FONTS, tokens: ['--font-sans', '--font-mono'] },
  { key: 'scale', title: 'Yazı Ölçeği', options: UI_SCALES, tokens: ['--text-base', '--text-control', '--control-h'] },
  { key: 'buttonStyle', title: 'Düğme Stili', options: UI_BUTTON_STYLES, tokens: ['--btn-radius', '--accent-solid', '--focus-ring'] },
  { key: 'chipStyle', title: 'Filtre & Sekme Çipleri', options: UI_CHIP_STYLES, tokens: ['--chip-radius', '--accent-soft', '--border'] },
  { key: 'cardVariant', title: 'Model Kart Varyasyonu', options: UI_CARD_VARIANTS, tokens: ['--card-pad-y', '--card-pad-x', '--card-gap'] },
  { key: 'layoutVariant', title: 'Yerleşim Düzeni', options: UI_LAYOUT_VARIANTS, tokens: ['--layout-grid', '--menu-surface'] },
]);

export const UI_ELEMENT_CATALOG = Object.freeze([
  {
    id: 'dropdowns',
    title: 'Açılır Menüler & Kart Yüzeyi',
    tokens: ['--menu-bg', '--card-menu-bg', '--menu-border', '--select-option-bg'],
    description: 'Kart içi ve dışı tüm <select> menüleri bulundukları yüzeyle tutarlı arka plan kullanır.',
  },
  {
    id: 'buttons',
    title: 'Düğmeler',
    tokens: ['--btn-radius', '--accent-solid', '--raised', '--danger'],
    description: 'Birincil, ikincil ve tehlikeli eylem rolleri ile ortak odak halkası.',
  },
  {
    id: 'status-quotas',
    title: 'Durum, Kota & Test Rozetleri',
    tokens: ['--success', '--warning', '--danger', '--info'],
    description: '%20 / %50 kota eşikleri, minimal yenilenme zamanı ve yeşil/kırmızı son test rozeti.',
  },
  {
    id: 'model-cards',
    title: 'Model Kart Varyasyonları',
    tokens: ['--card-pad-y', '--card-pad-x', '--card-gap', '--card-radius'],
    description: 'Standart, Kompakt, Mini + Yenilenme, Ultra Mini ve Satır görünümleri tek noktadan yönetilir.',
  },
  {
    id: 'dialogs',
    title: 'Diyalog & Güvenli Onay',
    tokens: ['--surface', '--border-strong', '--shadow-dialog', '--focus-ring'],
    description: 'Tehlikeli onaylarda ilk odak Vazgeç düğmesindedir; Esc ile güvenli çıkış.',
  },
]);

const pick = (list, id, fallback) => (list.some(item => item.id === id) ? id : fallback);

let memoryPrefs = { ...UI_DEFAULT_PREFS };

export function normalizeUiCatalogPrefs(raw = {}) {
  return {
    palette: pick(UI_PALETTES, raw?.palette, UI_DEFAULT_PREFS.palette),
    font: pick(UI_FONTS, raw?.font, UI_DEFAULT_PREFS.font),
    scale: pick(UI_SCALES, raw?.scale, UI_DEFAULT_PREFS.scale),
    buttonStyle: pick(UI_BUTTON_STYLES, raw?.buttonStyle, UI_DEFAULT_PREFS.buttonStyle),
    chipStyle: pick(UI_CHIP_STYLES, raw?.chipStyle, UI_DEFAULT_PREFS.chipStyle),
    cardVariant: pick(UI_CARD_VARIANTS, raw?.cardVariant, UI_DEFAULT_PREFS.cardVariant),
    layoutVariant: pick(UI_LAYOUT_VARIANTS, raw?.layoutVariant, UI_DEFAULT_PREFS.layoutVariant),
  };
}

export function cardVariantDisplayMode(variantId) {
  return UI_CARD_VARIANTS.find(c => c.id === variantId)?.displayMode || 'detailed';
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

export function resetUiCatalogPrefs(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  return saveUiCatalogPrefs({ ...UI_DEFAULT_PREFS }, storage);
}

export function paletteMetaColor(paletteId, isLight = false) {
  const entry = UI_PALETTES.find(p => p.id === paletteId) || UI_PALETTES[0];
  return isLight ? entry.lightBg : entry.darkBg;
}

export function applyUiCatalogPrefs(prefs, doc = typeof document !== 'undefined' ? document : null) {
  const clean = normalizeUiCatalogPrefs(prefs);
  if (!doc?.documentElement) return clean;
  const el = doc.documentElement;
  el.dataset.palette = clean.palette;
  el.dataset.font = clean.font;
  el.dataset.scale = clean.scale;
  el.dataset.buttonStyle = clean.buttonStyle;
  el.dataset.chipStyle = clean.chipStyle;
  el.dataset.cardVariant = clean.cardVariant;
  el.dataset.layoutVariant = clean.layoutVariant;
  const themeMeta = doc.querySelector?.('meta[name="theme-color"]');
  if (themeMeta) {
    const isLight = el.dataset.theme === 'light'
      || doc.querySelector?.('meta[name="color-scheme"]')?.content === 'light';
    themeMeta.content = paletteMetaColor(clean.palette, isLight);
  }
  return clean;
}

export function renderUiCatalogStudio(container, { onChange = () => {}, doc = typeof document !== 'undefined' ? document : null, storage } = {}) {
  if (!container || !doc) return;
  const prefs = loadUiCatalogPrefs(storage);
  const mk = (tag, text, cls) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  const applyPatch = patch => {
    const next = applyUiCatalogPrefs(saveUiCatalogPrefs(patch, storage), doc);
    renderUiCatalogStudio(container, { onChange, doc, storage });
    onChange(next);
  };

  // 1. Active Selected Configuration Box (dedicated div showing active selections + remove/reset)
  const activeBox = mk('div', null, 'ui-catalog-active-bar');
  activeBox.setAttribute('role', 'region');
  activeBox.setAttribute('aria-label', 'Seçili UI yapılandırması');

  const activeHead = mk('div', null, 'ui-catalog-active-head');
  activeHead.append(
    mk('strong', 'Seçili Yapılandırma'),
    mk('span', 'Değişiklikler anında Pool ve Remote arayüzüne uygulanır.', 'hint'),
  );
  const hasCustom = UI_CATALOG_DIMENSIONS.some(d => prefs[d.key] !== UI_DEFAULT_PREFS[d.key]);
  if (hasCustom) {
    const resetBtn = mk('button', 'Varsayılanlara dön', 'ui-catalog-reset-btn');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      const next = applyUiCatalogPrefs(resetUiCatalogPrefs(storage), doc);
      renderUiCatalogStudio(container, { onChange, doc, storage });
      onChange(next);
    });
    activeHead.append(resetBtn);
  }

  const activePills = mk('div', null, 'ui-catalog-active-pills');
  for (const dim of UI_CATALOG_DIMENSIONS) {
    const selectedId = prefs[dim.key];
    const opt = dim.options.find(o => o.id === selectedId) || dim.options[0];
    const isDefault = selectedId === UI_DEFAULT_PREFS[dim.key];
    const chip = mk('span', null, `ui-active-chip${isDefault ? ' is-default' : ' is-custom'}`);
    chip.append(
      mk('span', `${dim.title}:`, 'ui-active-chip-k'),
      mk('strong', opt.label, 'ui-active-chip-v'),
    );
    if (!isDefault) {
      const rm = mk('button', '×', 'ui-active-chip-rm');
      rm.type = 'button';
      rm.title = `${dim.title} varsayılana döndür`;
      rm.setAttribute('aria-label', `${dim.title} varsayılana döndür`);
      rm.addEventListener('click', () => applyPatch({ [dim.key]: UI_DEFAULT_PREFS[dim.key] }));
      chip.append(rm);
    }
    activePills.append(chip);
  }
  activeBox.append(activeHead, activePills);

  // 2. Interactive Selectable Dimensions Grid
  const selectorGrid = mk('div', null, 'ui-catalog-grid');
  for (const dim of UI_CATALOG_DIMENSIONS) {
    const card = mk('div', null, 'ui-catalog-item');
    const head = mk('div', null, 'ui-catalog-head');
    head.append(
      mk('span', dim.title, 'ui-catalog-title'),
      mk('span', prefs[dim.key] === UI_DEFAULT_PREFS[dim.key] ? 'Varsayılan' : 'Özel', `badge ${prefs[dim.key] === UI_DEFAULT_PREFS[dim.key] ? 'subtle' : 'ok'}`),
    );
    const choices = mk('div', null, 'ui-catalog-choices');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', dim.title);
    for (const opt of dim.options) {
      const active = prefs[dim.key] === opt.id;
      const btn = mk('button', null, `ui-choice-btn${active ? ' selected' : ''}`);
      btn.type = 'button';
      btn.dataset.catalogKey = dim.key;
      btn.dataset.catalogValue = opt.id;
      btn.setAttribute('aria-pressed', String(active));
      if (opt.swatch) {
        const dot = mk('span', null, 'ui-swatch-dot');
        dot.dataset.swatch = opt.id;
        dot.setAttribute('aria-hidden', 'true');
        btn.append(dot);
      }
      btn.append(mk('span', opt.label));
      btn.addEventListener('click', () => applyPatch({ [dim.key]: opt.id }));
      choices.append(btn);
    }
    card.append(head, mk('div', dim.tokens.join(' · '), 'ui-catalog-tokens'), choices);
    selectorGrid.append(card);
  }

  // 3. Live Component Surface Preview (dropdowns, buttons, badges, dialogs)
  const previewGrid = mk('div', null, 'ui-catalog-grid ui-catalog-samples');
  for (const spec of UI_ELEMENT_CATALOG) {
    const card = mk('div', null, 'ui-catalog-item ui-catalog-sample-card');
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
      pillLow.append(mk('span', '7g', 'quota-pill-period'), mk('span', '%8', 'quota-pill-pct'), mk('span', '↻ 1 Oca', 'quota-pill-reset'));
      const testOk = mk('span', '✓ OK · 14:20', 'model-test-pill is-ok');
      const testErr = mk('span', '✕ Hata · 14:20', 'model-test-pill is-err');
      sample.append(pillOk, pillLow, testOk, testErr);
    } else if (spec.id === 'model-cards') {
      for (const v of UI_CARD_VARIANTS) sample.append(mk('span', v.label, `badge ${prefs.cardVariant === v.id ? 'ok' : 'subtle'}`));
    } else if (spec.id === 'dialogs') {
      sample.append(mk('span', 'İlk odak: Vazgeç', 'badge ok'), mk('span', 'Esc: Kapat', 'badge subtle'));
    }
    card.append(sample);
    previewGrid.append(card);
  }

  container.replaceChildren(activeBox, selectorGrid, previewGrid);
}

// Backward-compatible alias
export function renderUiCatalogPreview(container, doc = typeof document !== 'undefined' ? document : null, onChange = () => {}) {
  return renderUiCatalogStudio(container, { onChange, doc });
}
