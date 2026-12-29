import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configSchema } from '../src/config.js';
import { Store } from '../src/store.js';
import { Pool } from '../src/pool.js';
import { poolTools, invokeTool } from '../src/server.js';
import { rpcRequest } from '../src/rpc.js';
import { serviceHelpActions } from '../src/service-help.js';
import { z } from 'zod';
import { lifecycleShape } from '../src/lifecycle.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillMd = readFileSync(path.join(root, 'skills', 'cli-agent-pool', 'SKILL.md'), 'utf8');
const operationsMd = readFileSync(path.join(root, 'skills', 'cli-agent-pool', 'references', 'operations.md'), 'utf8');

function makePool() {
  const cfg = configSchema.parse({ categories: [{ id: 'low', name: 'Low' }], routes: [] });
  const store = new Store(':memory:');
  const pool = new Pool(cfg, store, { directory: root, quota: async () => ({}), checkAuth: async () => {}, execute: () => { throw new Error('unused'); } });
  return { pool, store };
}

test('every MCP tool documented in SKILL.md and operations.md exists in poolTools and works over stdin RPC', async () => {
  const { pool, store } = makePool();
  try {
    const tools = poolTools(pool);
    const mentioned = new Set([...`${skillMd}\n${operationsMd}`.matchAll(/\bpool_[a-z_]+\b/g)].map(m => m[0]));
    assert.ok(mentioned.size >= 16, 'skill docs should mention core pool_* tools');
    for (const name of mentioned) {
      assert.ok(tools.has(name), `documented tool ${name} must exist in poolTools`);
      const parsed = await rpcRequest(Readable.from([JSON.stringify({ tool: name, arguments: {} })]));
      assert.equal(parsed.tool, name);
    }
    // Every registered agent tool in poolTools must be reachable over stdin RPC too
    for (const name of tools.keys()) {
      const parsed = await rpcRequest(Readable.from([JSON.stringify({ tool: name, arguments: {} })]));
      assert.equal(parsed.tool, name);
    }
  } finally {
    await pool.close?.();
    store.close();
  }
});

test('SKILL.md follow-up contract matches strict pool_follow_up validation', async () => {
  const { pool, store } = makePool();
  try {
    const tools = poolTools(pool);
    // SKILL.md must list all 4 required follow-up fields and forbid pasting prior transcript
    assert.match(skillMd, /follow-up[\s\S]*prompt,\s*clientLabel,\s*submitterDescription,\s*idempotencyKey/);
    assert.match(skillMd, /never paste prior transcript/i);

    // Server actually rejects missing clientLabel / submitterDescription on follow-up
    await assert.rejects(
      invokeTool(tools, 'pool_follow_up', {
        conversationId: '11111111-1111-4111-8111-111111111111',
        prompt: 'Next step',
        idempotencyKey: 'follow-1',
      }),
      err => err?.name === 'ZodError' && /clientLabel/.test(err.message) && /submitterDescription/.test(err.message),
    );
  } finally {
    await pool.close?.();
    store.close();
  }
});

test('SKILL.md separates single-task cancellation from owner daemon stop and documents task --key', () => {
  assert.match(skillMd, /task ID \[--cancel\|--delete\]/);
  assert.match(skillMd, /task --key KEY/);
  assert.match(skillMd, /never `cli-agent-pool stop`/);
});

test('operations.md director limits and error codes match live schemas and serviceHelpActions', () => {
  const directorLifecycleSchema = z.object(lifecycleShape);
  assert.match(operationsMd, /idleTimeoutSeconds:0\.\.86400/);
  assert.equal(directorLifecycleSchema.parse({ idleTimeoutSeconds: 0 }).idleTimeoutSeconds, 0);
  assert.equal(directorLifecycleSchema.parse({ idleTimeoutSeconds: 86400 }).idleTimeoutSeconds, 86400);
  assert.throws(() => directorLifecycleSchema.parse({ idleTimeoutSeconds: -1 }));

  const docCodes = new Set([...`${skillMd}\n${operationsMd}`.matchAll(/\b([A-Z][A-Z0-9]+_[A-Z0-9_]+)\b/g)].map(m => m[1]));
  const envOrExample = new Set([
    'CLI_AGENT_POOL_TASK_ID',
    'CLI_AGENT_POOL_TASK_TOKEN',
    'CLI_AGENT_POOL_HOME',
    'PB_RELAY_TOKEN',
    'CAP_TASK_',
    'CAP_WAKE_AT',
    'CAP_RETRY_AFTER',
    'CAP_NOTIFY',
    'PB_',
  ]);
  for (const code of docCodes) {
    if (envOrExample.has(code) || code.startsWith('CAP_') || code.startsWith('CLI_AGENT_POOL_') || code.startsWith('PB_')) continue;
    assert.ok(Object.hasOwn(serviceHelpActions, code), `documented error code ${code} must exist in serviceHelpActions`);
  }
});
