import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { apiIndex } from '../src/http-api.js';
import { lifecycleShape } from '../src/lifecycle.js';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const doc = readFileSync(path.join(repo, 'docs', 'agent-api.md'), 'utf8');
const server = readFileSync(path.join(repo, 'src', 'server.js'), 'utf8');

const normalize = endpoint => endpoint.replace(/\?.*$/, '').replace(/\[.*$/, '').replace(/\.+$/, '').trim();
const index = apiIndex(0);
const indexEndpoints = [];
for (const section of ['open', 'token', 'owner']) {
  for (const key of Object.keys(index[section] ?? {})) {
    if (/^(GET|POST|DELETE) \/api/.test(key)) indexEndpoints.push(normalize(key));
  }
}
const indexSet = new Set(indexEndpoints);
const docEndpoints = new Set(
  [...doc.matchAll(/(GET|POST|DELETE) \/api[A-Za-z0-9/_<>?=&.[\]-]*/g)].map(match => normalize(match[0])),
);
// The index itself and single-resource instances of paginated collections
// (apiIndex documents the pattern inside its description strings).
const instanceCovered = endpoint =>
  /^GET \/api\/pools\/[^?\s]+$/.test(endpoint) ||
  /^GET \/api\/quotas\/[^?\s]+$/.test(endpoint) ||
  (endpoint.startsWith('POST /api/tools/') && docEndpoints.has('POST /api/tools/<tool>'));

test('every HTTP endpoint documented in agent-api.md is a real api endpoint', () => {
  const invented = [...docEndpoints].filter(endpoint => !indexSet.has(endpoint) && !instanceCovered(endpoint));
  assert.deepEqual(invented.filter(endpoint => endpoint !== 'GET /api'), [], 'docs invent endpoints the service does not expose');
});

test('every service endpoint appears in agent-api.md', () => {
  const missing = indexEndpoints.filter(endpoint => !docEndpoints.has(endpoint) && !instanceCovered(endpoint));
  assert.deepEqual(missing, [], 'agent-api.md is missing service endpoints');
});

test('tools named in agent-api.md are registered and vice versa', () => {
  const registered = [...server.matchAll(/register\('((?:pool|director)_[a-z_]+)'/g)].map(match => match[1]);
  const docTools = new Set([...doc.matchAll(/pool_[a-z_]+/g)].map(match => match[0]));
  const invented = [...docTools].filter(tool => !registered.includes(tool));
  assert.deepEqual(invented, [], 'docs name unregistered tools');
  // Compatibility aliases and the preflight-ack/resource internals stay internal.
  const internal = new Set(['pool_list_models', 'pool_get_policy', 'pool_preflight_ack', 'pool_resources']);
  const undocumented = registered.filter(tool => !docTools.has(tool) && !internal.has(tool));
  assert.deepEqual(undocumented, [], 'registered tools missing from agent-api.md');
});

test('agent-api.md director field list matches the schema exactly', () => {
  const schemaFields = Object.keys(lifecycleShape).sort();
  const fieldSection = doc.match(/Director optional fields are ([^.]+)\./);
  assert.ok(fieldSection, 'agent-api.md states the director optional fields');
  const docFields = [...fieldSection[1].matchAll(/`([A-Za-z]+)`/g)].map(match => match[1]).sort();
  assert.deepEqual(docFields, schemaFields, 'director field list drifted from lifecycleShape');
});
