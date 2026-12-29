import test from 'node:test';
import assert from 'node:assert/strict';
import { remoteSendBlock } from '../remote/public/send-policy.js';

const baseState = () => ({
  availability: 'ready',
  poolHealth: { status: 'ok', version: '2.46.0', models: 1, connections: 1, active: 0 },
  poolsLoaded: true,
  pools: [
    {
      id: 'low',
      label: 'Daily',
      modelsLoaded: true,
      models: [{ routeId: 'local', modelId: 'opencode/demo-1-free', name: 'Atlas 1' }],
    },
    {
      id: 'empty',
      label: 'Empty',
      modelsLoaded: true,
      models: [],
    },
  ],
  selection: { group: '', routeId: '', modelId: '', effort: '' },
});

test('remoteSendBlock distinguishes loading, unreachable, stopped, unavailable, empty, missing, and ready states', () => {
  assert.equal(remoteSendBlock({ ...baseState(), availability: 'loading' }), 'loading');
  assert.equal(remoteSendBlock({ ...baseState(), availability: 'unreachable' }), 'unreachable');
  assert.equal(remoteSendBlock({ ...baseState(), poolHealth: null }), 'unreachable');
  assert.equal(remoteSendBlock({ ...baseState(), poolHealth: { status: 'stopped' } }), 'stopped');
  assert.equal(remoteSendBlock({ ...baseState(), poolHealth: { status: 'error' } }), 'unreachable');
  assert.equal(remoteSendBlock({ ...baseState(), poolsLoaded: false }), 'unavailable');

  // Partial pool load failure must report unavailable instead of pretending the pool is empty
  const partial = baseState();
  partial.pools = [{ id: 'low', label: 'Daily', modelsLoaded: false, models: [] }];
  assert.equal(remoteSendBlock(partial), 'unavailable');

  // Existing empty category blocks sending as empty
  assert.equal(remoteSendBlock({ ...baseState(), selection: { group: 'empty', routeId: '', modelId: '', effort: '' } }), 'empty');

  // Unknown group blocks sending as unavailable
  assert.equal(remoteSendBlock({ ...baseState(), selection: { group: 'ghost', routeId: '', modelId: '', effort: '' } }), 'unavailable');

  // Missing pinned model blocks sending as missing
  assert.equal(remoteSendBlock({ ...baseState(), selection: { group: 'low', routeId: 'local', modelId: 'removed-model', effort: '' } }), 'missing');

  // Valid automatic pool or pinned model allows sending
  assert.equal(remoteSendBlock(baseState()), '');
  assert.equal(remoteSendBlock({ ...baseState(), selection: { group: 'low', routeId: 'local', modelId: 'opencode/demo-1-free', effort: 'high' } }), '');
});
