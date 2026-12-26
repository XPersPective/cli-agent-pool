import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LANG_STORAGE_KEY,
  SUPPORTED_LANGS,
  getLang,
  setLang,
  translateText,
  t,
} from '../web/i18n.js';

const root = fileURLToPath(new URL('..', import.meta.url));

test('i18n defaults to English when storage is empty and supports EN/TR switching', () => {
  assert.deepEqual([...SUPPORTED_LANGS], ['en', 'tr']);
  assert.equal(LANG_STORAGE_KEY, 'cli-agent-pool-lang');
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  try {
    assert.equal(getLang(), 'en');
    assert.equal(t('Modeller'), 'Models');
    assert.equal(setLang('tr'), 'tr');
    assert.equal(getLang(), 'tr');
    assert.equal(t('Modeller'), 'Modeller');
    assert.equal(setLang('en'), 'en');
    assert.equal(t('Ayarlar'), 'Settings');
    assert.equal(store.get(LANG_STORAGE_KEY), 'en');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('i18n translates core Pool and Remote phrases and dynamic templates while leaving untrusted text intact', () => {
  assert.equal(translateText('Havuzlarım', 'en'), 'My Pools');
  assert.equal(translateText('Model kataloğu', 'en'), 'Model Catalog');
  assert.equal(translateText('Bağlantı ve hesap ayarları', 'en'), 'Connection & account settings');
  assert.equal(translateText('API rehberi', 'en'), 'API Guide');
  assert.equal(translateText('Sohbetler', 'en'), 'Chats');
  assert.equal(translateText('Telefon Bağla (QR)', 'en'), 'Pair Phone (QR)');
  assert.equal(translateText('Giriş gerekli', 'en'), 'Sign in required');
  assert.equal(translateText('Varsayılan İngilizcedir; Türkçe ve İngilizce arasında anında geçiş yapabilirsiniz.', 'en'), 'English is default; switch between English and Turkish instantly.');

  // Dynamic patterns
  assert.equal(translateText('5 dk önce', 'en'), '5m ago');
  assert.equal(translateText('2 sa önce', 'en'), '2h ago');
  assert.equal(translateText('12 model', 'en'), '12 models');
  assert.equal(translateText('Havuz: Yüksek', 'en'), 'Pool: High');
  assert.equal(translateText('Efor: Orta', 'en'), 'Effort: Medium');
  assert.equal(translateText('Gizlenenler 3', 'en'), 'Hidden 3');
  assert.equal(translateText('Codex — giriş yapılmamış hesap', 'en'), 'Codex — signed-out account');

  // Untrusted prompts, code, model IDs, emails must never be altered
  const untouched = [
    'gpt-5.4-high',
    'user@example.com',
    'Fix the bug in src/server.js and run npm test',
    'Merhaba bu benim proje notum',
  ];
  for (const sample of untouched) {
    assert.equal(translateText(sample, 'en'), sample);
  }
});

test('Pool Dashboard and Remote PWA default to lang="en", wire /i18n.js controls, and keep XSS-safe code', () => {
  const poolHtml = readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  const poolApp = readFileSync(path.join(root, 'web', 'app.js'), 'utf8');
  const remoteHtml = readFileSync(path.join(root, 'remote', 'public', 'index.html'), 'utf8');
  const remoteApp = readFileSync(path.join(root, 'remote', 'public', 'app.js'), 'utf8');
  const poolServer = readFileSync(path.join(root, 'src', 'web.js'), 'utf8');
  const remoteServer = readFileSync(path.join(root, 'remote', 'server.js'), 'utf8');
  const i18nSrc = readFileSync(path.join(root, 'web', 'i18n.js'), 'utf8');

  assert.match(poolHtml, /<html lang="en">/);
  assert.match(poolHtml, /data-lang-toggle/);
  assert.match(poolHtml, /data-lang-select/);
  assert.match(poolApp, /from '\/i18n\.js'/);
  assert.match(poolApp, /installDomTranslator\(document\.body\)/);
  assert.match(poolApp, /bindLangControls\(\)/);

  assert.match(remoteHtml, /<html lang="en">/);
  assert.match(remoteHtml, /data-lang-toggle/);
  assert.match(remoteHtml, /data-lang-btn="en"/);
  assert.match(remoteHtml, /data-lang-btn="tr"/);
  assert.match(remoteApp, /from '\/i18n\.js'/);
  assert.match(remoteApp, /installDomTranslator\(document\.body\)/);
  assert.match(remoteApp, /bindLangControls\(\)/);

  assert.match(poolServer, /\['\/i18n\.js'/);
  assert.match(remoteServer, /\['\/i18n\.js'/);
  assert.doesNotMatch(i18nSrc, /\.innerHTML\s*=/);
});
