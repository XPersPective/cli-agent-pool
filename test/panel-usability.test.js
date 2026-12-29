import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getViewFocus, handlePageTabKeys, apiSettingsErrors, setApiFieldError } from '../web/view-focus.js';
import {
  UI_PALETTES,
  UI_FONTS,
  UI_SCALES,
  UI_BUTTON_STYLES,
  UI_CHIP_STYLES,
  UI_CARD_VARIANTS,
  UI_LAYOUT_VARIANTS,
  UI_DEFAULT_PREFS,
  UI_ELEMENT_CATALOG,
  cardVariantDisplayMode,
  loadUiCatalogPrefs,
  saveUiCatalogPrefs,
  resetUiCatalogPrefs,
  applyUiCatalogPrefs,
  paletteMetaColor,
} from '../web/ui-catalog.js';

test('provider preset field errors are independent and the custom API key stays optional', () => {
  const values = { id: 'provider', baseUrl: 'https://example.test', modelNames: ['model'], preset: true, apiKey: '', confirmed: false };
  assert.deepEqual(Object.keys(apiSettingsErrors(values, [])), ['api-key', 'api-provider-confirm']);
  assert.deepEqual(Object.keys(apiSettingsErrors({ ...values, confirmed: true }, [])), ['api-key']);
  assert.deepEqual(Object.keys(apiSettingsErrors({ ...values, preset: false }, [])), []);
  assert.deepEqual(Object.keys(apiSettingsErrors({ ...values, preset: false }, [{ id: 'provider' }])), ['api-id']);
});

test('an invalid provider field names its error and can clear just its own error', () => {
  const attributes = new Map();
  const field = {
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: key => attributes.delete(key),
  };
  const error = { hidden: true, textContent: '' };
  const getById = id => (id === 'api-key' ? field : error);
  setApiFieldError('api-key', 'Enter the API key.', getById);
  assert.equal(attributes.get('aria-invalid'), 'true');
  assert.equal(attributes.get('aria-describedby'), 'api-key-error');
  assert.equal(error.hidden, false);
  assert.equal(error.textContent, 'Enter the API key.');
  setApiFieldError('api-key', '', getById);
  assert.equal(attributes.size, 0);
  assert.equal(error.hidden, true);
});

test('main tabs focus and activate the adjacent or boundary tab from the keyboard', () => {
  const actions = [];
  const tabs = ['pool', 'calls', 'settings'].map(tab => ({
    focus: () => actions.push(`${tab}:focus`),
    click: () => actions.push(`${tab}:click`),
  }));
  const press = (from, key) => handlePageTabKeys({
    currentTarget: { querySelectorAll: () => tabs },
    target: tabs[from],
    key,
    preventDefault: () => actions.push('handled'),
  });
  press(2, 'ArrowRight');
  press(0, 'ArrowLeft');
  press(1, 'Home');
  press(1, 'End');
  press(2, 'Tab');
  assert.deepEqual(actions, [
    'handled', 'pool:focus', 'pool:click',
    'handled', 'settings:focus', 'settings:click',
    'handled', 'pool:focus', 'pool:click',
    'handled', 'settings:focus', 'settings:click',
  ]);
});

test('quota refresh restores the same model and account instead of the first matching button', () => {
  const didFocus = [];
  const scope = { id: 'pool-members' };
  const oldRow = { dataset: { viewKey: 'chosen-route/one-model' }, parentElement: { closest: () => scope } };
  const makeButton = name => ({
    tagName: 'BUTTON', type: 'button', classList: ['mini-btn'],
    focus: options => {
      assert.equal(options.preventScroll, true);
      didFocus.push(name);
    },
  });
  const active = {
    ...makeButton('old'),
    closest: () => oldRow,
    getAttribute: () => 'Test',
    isConnected: false,
  };
  oldRow.querySelectorAll = () => [active];
  const rows = ['other-route/one-model', 'chosen-route/one-model'].map(viewKey => ({
    dataset: { viewKey },
    querySelectorAll: () => [makeButton(viewKey)],
  }));
  const restore = getViewFocus(active, id => (id === scope.id ? { querySelectorAll: () => rows } : null));
  restore();
  assert.deepEqual(didFocus, ['chosen-route/one-model']);
  active.isConnected = true;
  restore();
  assert.deepEqual(didFocus, ['chosen-route/one-model'], 'existing focus is left intact');
});

test('shared UI Element & Theme Catalog normalizes, persists, resets, applies all 7 dimensions, and tolerates blocked storage', () => {
  assert.ok(UI_PALETTES.length >= 5);
  assert.ok(UI_FONTS.length >= 4);
  assert.ok(UI_SCALES.length >= 3);
  assert.ok(UI_BUTTON_STYLES.length >= 3);
  assert.ok(UI_CHIP_STYLES.length >= 3);
  assert.equal(UI_DEFAULT_PREFS.chipStyle, 'subtle');
  assert.ok(UI_CARD_VARIANTS.some(v => v.id === 'mini' && /Yenilenme/.test(v.label)));
  assert.equal(cardVariantDisplayMode('ultra'), 'mini');
  assert.equal(cardVariantDisplayMode('row'), 'detailed');
  assert.ok(UI_LAYOUT_VARIANTS.length >= 4);
  assert.ok(UI_ELEMENT_CATALOG.some(e => e.id === 'dropdowns'));

  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const saved = saveUiCatalogPrefs({
    palette: 'ocean', font: 'technical', scale: 'compact',
    buttonStyle: 'sharp', chipStyle: 'underline', cardVariant: 'ultra', layoutVariant: 'topsearch',
  }, storage);
  assert.deepEqual(saved, {
    palette: 'ocean', font: 'technical', scale: 'compact',
    buttonStyle: 'sharp', chipStyle: 'underline', cardVariant: 'ultra', layoutVariant: 'topsearch',
  });
  assert.deepEqual(loadUiCatalogPrefs(storage), saved);

  const meta = { content: '' };
  const doc = {
    documentElement: { dataset: { theme: 'light' } },
    querySelector: () => meta,
  };
  applyUiCatalogPrefs(saved, doc);
  assert.equal(doc.documentElement.dataset.palette, 'ocean');
  assert.equal(doc.documentElement.dataset.font, 'technical');
  assert.equal(doc.documentElement.dataset.scale, 'compact');
  assert.equal(doc.documentElement.dataset.buttonStyle, 'sharp');
  assert.equal(doc.documentElement.dataset.chipStyle, 'underline');
  assert.equal(doc.documentElement.dataset.cardVariant, 'ultra');
  assert.equal(doc.documentElement.dataset.layoutVariant, 'topsearch');
  assert.equal(meta.content, paletteMetaColor('ocean', true));

  const reset = resetUiCatalogPrefs(storage);
  assert.deepEqual(reset, UI_DEFAULT_PREFS);

  // Blocked storage falls back gracefully without throwing
  const blocked = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
  const fallback = saveUiCatalogPrefs({ palette: 'invalid', cardVariant: 'compact' }, blocked);
  assert.equal(fallback.palette, 'studio');
  assert.equal(fallback.cardVariant, 'compact');
});

test('Pool UI exposes main-page variant switchers, compact updates bar, open single-tool accounts, and per-model non-blocking probe', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const html = readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  const app = readFileSync(path.join(root, 'web', 'app.js'), 'utf8');

  assert.match(html, /id="pool-card-variant"/);
  assert.match(html, /id="pool-layout-variant"/);
  assert.match(html, /<div id="updates-section" class="updates-compact-bar">/);
  assert.match(html, /class="panel-heading-search"[\s\S]*?id="pool-member-search"/);
  assert.match(app, /section\.className = 'settings-tool-card is-static-open'/);
  assert.match(app, /async function probeModelCard\(/);
  assert.match(app, /function applyModelTestBadge\(/);
});
