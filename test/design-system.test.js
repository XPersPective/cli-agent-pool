import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('DESIGN.md, PRODUCT.md, .impeccable/design.json and shared web/tokens.css stay synchronized', () => {
  const productMd = readFileSync(path.join(root, 'PRODUCT.md'), 'utf8');
  const designMd = readFileSync(path.join(root, 'DESIGN.md'), 'utf8');
  const designJsonPath = path.join(root, '.impeccable', 'design.json');
  const tokensCss = readFileSync(path.join(root, 'web', 'tokens.css'), 'utf8');

  assert.match(productMd, /<!-- impeccable:product-schema 1 -->/);
  assert.match(productMd, /## Platform\r?\n\r?\nweb/);

  assert.ok(existsSync(designJsonPath), '.impeccable/design.json must exist');
  const designJson = JSON.parse(readFileSync(designJsonPath, 'utf8'));
  assert.equal(designJson.schemaVersion, 2);
  assert.ok(Array.isArray(designJson.components) && designJson.components.length >= 5);

  // Every frontmatter hex color in DESIGN.md must exist in web/tokens.css
  const fmMatch = designMd.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert.ok(fmMatch, 'DESIGN.md must include YAML frontmatter');
  const hexes = [...fmMatch[1].matchAll(/"(#[0-9a-fA-F]{6})"/g)].map(m => m[1].toLowerCase());
  assert.ok(hexes.length >= 20, 'DESIGN.md frontmatter must declare canonical palette colors');
  const tokensLower = tokensCss.toLowerCase();
  for (const hex of hexes) {
    assert.ok(tokensLower.includes(hex), `DESIGN.md color ${hex} must be defined in web/tokens.css`);
  }

  // Canonical DESIGN.md headings in order
  const headings = [
    '## Overview',
    '## Colors',
    '## Typography',
    '## Layout',
    '## Elevation & Depth',
    '## Shapes',
    '## Components',
    "## Do's and Don'ts",
  ];
  let cursor = -1;
  for (const heading of headings) {
    const idx = designMd.indexOf(heading);
    assert.ok(idx > cursor, `DESIGN.md heading "${heading}" must appear in canonical order`);
    cursor = idx;
  }
});

test('Pool and Remote share /tokens.css and obey craft-floor & DESIGN.md invariants', () => {
  const poolHtml = readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
  const poolCss = readFileSync(path.join(root, 'web', 'style.css'), 'utf8');
  const poolApp = readFileSync(path.join(root, 'web', 'app.js'), 'utf8');
  const remoteHtml = readFileSync(path.join(root, 'remote', 'public', 'index.html'), 'utf8');
  const remoteCss = readFileSync(path.join(root, 'remote', 'public', 'style.css'), 'utf8');
  const remoteApp = readFileSync(path.join(root, 'remote', 'public', 'app.js'), 'utf8');
  const webServer = readFileSync(path.join(root, 'src', 'web.js'), 'utf8');
  const remoteServer = readFileSync(path.join(root, 'remote', 'server.js'), 'utf8');

  // Both servers serve /tokens.css & /ui-catalog.css; tokens first, ui-catalog after style.css
  assert.match(webServer, /\['\/tokens\.css'/);
  assert.match(remoteServer, /\['\/tokens\.css'/);
  assert.match(webServer, /\['\/ui-catalog\.css'/);
  assert.match(remoteServer, /\['\/ui-catalog\.css'/);
  assert.ok(poolHtml.indexOf('href="/tokens.css"') > -1 && poolHtml.indexOf('href="/tokens.css"') < poolHtml.indexOf('href="/style.css"'));
  assert.ok(remoteHtml.indexOf('href="/tokens.css"') > -1 && remoteHtml.indexOf('href="/tokens.css"') < remoteHtml.indexOf('href="/style.css"'));
  assert.ok(poolHtml.indexOf('href="/style.css"') < poolHtml.indexOf('href="/ui-catalog.css"'));
  assert.ok(remoteHtml.indexOf('href="/style.css"') < remoteHtml.indexOf('href="/ui-catalog.css"'));
  assert.match(readFileSync(path.join(root, 'web', 'tokens.css'), 'utf8'), /^[\s\S]*?@layer\s+reset,\s*tokens,\s*base,\s*layout,\s*components,\s*utilities;/);

  // Zero sub-11px functional font sizes in either stylesheet
  const sub11Pattern = /font-size:\s*(?:[0-9](?:\.\d+)?|10(?:\.\d+)?)px/g;
  assert.deepEqual([...poolCss.matchAll(sub11Pattern)].map(m => m[0]), [], 'web/style.css must not use sub-11px font sizes');
  assert.deepEqual([...remoteCss.matchAll(sub11Pattern)].map(m => m[0]), [], 'remote/public/style.css must not use sub-11px font sizes');

  // No one-sided rounded accent bars, no dead #web-transfer styles, no nuclear .01ms reduced-motion wipe
  assert.doesNotMatch(poolCss, /inset\s+3px\s+0\s+var\(--info\)/);
  assert.doesNotMatch(poolCss, /\.model-card\.is-active::before/);
  assert.doesNotMatch(poolCss, /#web-transfer\b/);
  assert.doesNotMatch(poolCss, /animation-duration:\s*\.01ms\s*!important/);

  // Focus-visible and reduced-motion rules present in Remote too
  assert.match(remoteCss, /:focus-visible/);
  assert.match(remoteCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);

  // Remote navigation and controls use crisp inline SVGs instead of raw emoji icons
  assert.doesNotMatch(remoteHtml, /💬|⚡|📦|⚙️|🗂️|📱|📁|🌙|☀️|💻|📊|📂|🧪|🔍|🎙️/);
  assert.match(remoteHtml, /class="svg-ic"/);
  assert.match(remoteApp, /icon\.dataset\.mode\s*=\s*ws\s*\?\s*'folder'\s*:\s*'chat'/);

  // Actionable structured empty states present in both Pool and Remote
  assert.match(poolApp, /function emptyState\(/);
  assert.match(poolCss, /\.empty-title\b/);
  assert.match(remoteApp, /className:\s*'empty-card'/);
  assert.match(remoteCss, /\.empty-card\b/);
});
