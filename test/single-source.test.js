import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TERMINAL_STATES, effortShortLabel, sortEfforts } from '../web/pool-state.js';
import { terminal } from '../src/lifecycle.js';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => readFileSync(path.join(repo, relative), 'utf8');

test('terminal states have one source used by the service and the remote server', () => {
  assert.deepEqual([...TERMINAL_STATES].sort(), ['cancelled', 'failed', 'needs_review', 'succeeded', 'timed_out']);
  assert.equal(terminal('succeeded'), true);
  assert.equal(terminal('running'), false);
  assert.ok(read('src/lifecycle.js').includes("import { quotaApplies, TERMINAL_STATES } from '../web/pool-state.js'"), 'lifecycle imports the shared set');
  const remoteServer = read('remote/server.js');
  assert.ok(remoteServer.includes("TERMINAL_STATES } from '../web/pool-state.js'"), 'remote server imports the shared set');
  assert.ok(!remoteServer.includes("const TERMINAL_STATES = new Set"), 'remote server must not redefine terminal states');
});

test('remote browser UI consumes the shared pool-state module instead of local copies', () => {
  const app = read('remote/public/app.js');
  const firstLine = app.split('\n', 1)[0];
  assert.ok(firstLine.startsWith('import { effortShortLabel, sortEfforts, TERMINAL_STATES, modelIssueInfo, formatAccountQuotaGroups'), 'app.js imports the shared module');
  assert.ok(firstLine.endsWith("} from '/pool-state.js';"), 'app.js imports the shared module');
  for (const forbidden of ['function sortEfforts', 'formatEffortLabel', 'const EFFORT_ORDER', 'const EFFORT_LABELS', 'const TERMINAL_STATES']) {
    assert.ok(!app.includes(forbidden), `remote app must not redefine ${forbidden}`);
  }
  assert.ok(read('remote/public/index.html').includes('<script src="/app.js" type="module">'), 'remote app loads as a module');
  assert.ok(read('remote/server.js').includes("'/pool-state.js'"), 'remote server serves the shared module');
  assert.ok(read('remote/server.js').includes("'/categories.js'"), 'remote server serves categories for the shared module import');
});

test('shared helpers keep the behavior the remote UI relied on', () => {
  assert.equal(effortShortLabel('default'), '');
  assert.equal(effortShortLabel(''), '');
  assert.equal(effortShortLabel('xhigh'), 'XHigh');
  assert.equal(effortShortLabel('custom'), 'Custom');
  assert.deepEqual(sortEfforts(['high', 'low', 'high', 'default', 'medium', 'ultra']), ['low', 'medium', 'high', 'ultra']);
  assert.deepEqual(sortEfforts(undefined), []);
});
