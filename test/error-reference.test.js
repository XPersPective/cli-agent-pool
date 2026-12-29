import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { serviceHelp, serviceHelpActions } from '../src/service-help.js';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Codes thrown from task-surface files but never returned to agent tool calls:
// service/runtime bootstrap, owner settings plumbing and generic API 404s.
const ownerSurface = new Set([
  'ACL_FAILED',
  'CONFIG_CONFLICT',
  'INVALID_CONFIG',
  'INVALID_RUNTIME_DIRECTORY',
  'NOT_FOUND',
  'UNSAFE_DATA_DIRECTORY',
  'UNSAFE_PROBE_DIRECTORY',
]);

// Files whose PoolError throws can reach API/MCP tool callers.
const taskSurfaceFiles = [
  'pool.js',
  'lifecycle.js',
  'routing.js',
  'adapters.js',
  'adapters/diagnostics.js',
  'adapters/catalog-merge.js',
  'adapters/specs.js',
  'director.js',
  'preflight.js',
  'config.js',
];

const poolErrorCodes = (relativePath) => {
  const codes = new Set();
  const lines = readFileSync(path.join(repo, relativePath), 'utf8').split('\n');
  for (const line of lines) {
    if (!line.includes('PoolError(')) continue;
    for (const match of line.matchAll(/'([A-Z][A-Z_]{3,})'/g)) codes.add(match[1]);
  }
  return codes;
};

test('every task-surface PoolError code has pool_help guidance', () => {
  const missing = [];
  for (const file of taskSurfaceFiles) {
    for (const code of poolErrorCodes(path.join('src', file))) {
      if (!ownerSurface.has(code) && !serviceHelpActions[code]) missing.push(`${file}:${code}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('serviceHelp returns a shaped entry for every known code', () => {
  for (const [code, entry] of Object.entries(serviceHelpActions)) {
    assert.ok(Array.isArray(entry) && entry.length === 3, `${code} entry shape`);
    const help = serviceHelp(code);
    assert.equal(help.code, code);
    assert.ok(help.action.length > 10, `${code} action text`);
    assert.match(help.tool, /^pool_/, `${code} tool hint`);
    assert.equal(typeof help.retryable, 'boolean');
    assert.equal(typeof help.failoverEligible, 'boolean');
    assert.equal(typeof help.transient, 'boolean');
  }
});

test('unknown error codes use the generic guidance, including inherited object keys', () => {
  const generic = serviceHelp('UNKNOWN_ERROR');
  for (const code of ['__proto__', 'constructor', 'toString']) {
    assert.deepEqual(serviceHelp(code), { ...generic, code });
  }
});

test('docs/errors.md covers every pool_help code and invents none', () => {
  const doc = readFileSync(path.join(repo, 'docs', 'errors.md'), 'utf8');
  for (const code of Object.keys(serviceHelpActions)) {
    assert.ok(doc.includes(code), `docs/errors.md missing ${code}`);
  }
  for (const match of doc.matchAll(/(^|[|/\s])([A-Z][A-Z_]{3,})(?=[|/\s])/g)) {
    const code = match[2];
    assert.ok(serviceHelpActions[code] || code === 'CONFIG_CONFLICT', `docs/errors.md invents ${code}`);
  }
});
