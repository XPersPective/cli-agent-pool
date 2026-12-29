import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [html, app, css] = await Promise.all([
  readFile(new URL('../site/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../site/app.js', import.meta.url), 'utf8'),
  readFile(new URL('../site/styles.css', import.meta.url), 'utf8'),
]);

test('GitHub star link has a localized accessible name', () => {
  assert.match(html, /class="btn btn-star[^>]*data-i18n-aria-label="nav\.starLink"/);
  assert.match(app, /'nav\.starLink': '[^']+'/);
  assert.match(app, /'nav\.starLink': 'Open the CLI Agent Pool GitHub repository to give it a star'/);
  assert.match(app, /querySelectorAll\('\[data-i18n-aria-label\]'\)/);
});

test('long code samples wrap at narrow widths and remain fully readable', () => {
  assert.match(css, /\.cmd-bar code\s*\{[^}]*white-space:\s*pre-wrap;[^}]*overflow-wrap:\s*anywhere;/s);
  assert.match(css, /\.ide-code-area pre\s*\{[^}]*white-space:\s*pre-wrap;[^}]*overflow-wrap:\s*anywhere;/s);
  assert.match(css, /\.step-code pre\s*\{[^}]*white-space:\s*pre-wrap;[^}]*overflow-wrap:\s*anywhere;/s);
});

test('site preferences fall back to in-memory defaults when storage is blocked', () => {
  assert.match(app, /function readPreference\(key\)\s*\{\s*try\s*\{\s*return window\.localStorage\.getItem\(key\);\s*\}\s*catch\s*\{\s*return null;\s*\}\s*\}/s);
  assert.match(app, /function savePreference\(key, value\)\s*\{\s*try\s*\{\s*window\.localStorage\.setItem\(key, value\);\s*\}\s*catch\s*\{/s);
  assert.match(app, /savePreference\('cap_site_lang', lang\)/);
  assert.match(app, /savePreference\('cap_site_theme', theme\)/);
});

test('quick install starts from a clean directory and stops on prerequisite failures', () => {
  const powershell = html.match(/<code id="installCmd1">([\s\S]*?)<\/code>/)?.[1] ?? '';
  const posix = html.match(/<code id="installCmd1Unix">([\s\S]*?)<\/code>/)?.[1] ?? '';
  assert.match(powershell, /git clone https:\/\/github\.com\/XPersPective\/cli-agent-pool\.git/);
  assert.match(powershell, /Set-Location cli-agent-pool/);
  assert.match(powershell, /npm ci --ignore-scripts\s*\nif \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}/);
  assert.match(powershell, /npm run setup/);
  assert.match(posix, /git clone .*&& cd cli-agent-pool && npm ci --ignore-scripts && npm run setup/);

  assert.match(app, /activeOs === 'win'[\s\S]*?npm ci --ignore-scripts[\s\S]*?\$LASTEXITCODE -ne 0[\s\S]*?npm run setup/);
  assert.match(app, /: 'git clone .*&& cd cli-agent-pool && npm ci --ignore-scripts && npm run setup'/);
});
