import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { importWebOutput, webTransferInfo } from '../src/web-transfer.js';

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'pool-web-transfer-'));
  const workspace = path.join(root, 'project');
  const directory = path.join(root, 'runtime');
  mkdirSync(workspace);
  mkdirSync(directory);
  t.after(() => rm(root, { recursive: true, force: true }));
  return { workspace, directory };
}

test('web output import preserves text and binary bytes in independent project folders', t => {
  const { workspace, directory } = fixture(t);
  const text = '### Örnek\nİçerik\n';
  const binary = Buffer.from([1, 6, 160, 250]);
  const first = importWebOutput({ provider: 'chatgpt', workspace, name: 'yanıt.md', text }, { directory });
  const second = importWebOutput({ provider: 'claude', workspace, name: 'yanıt.md', text: 'other' }, { directory });
  const media = importWebOutput({ provider: 'flow', workspace, name: 'video.mp4', base64: binary.toString('base64') }, { directory });
  assert.equal(readFileSync(first.path, 'utf8'), text);
  assert.notEqual(first.path, second.path);
  assert.equal(first.path, path.join(workspace, first.relativePath));
  assert.equal(first.size, Buffer.byteLength(text));
  assert.deepEqual(readFileSync(media.path), binary);
});

test('web output import rejects unsafe files, credentials, excessive input and unauthorized workspaces', t => {
  const { workspace, directory } = fixture(t);
  const input = { provider: 'flow-music', workspace, name: 'track.wav', text: 'x' };
  const { maxBytes } = webTransferInfo();
  for (const overrides of [
    { name: '../escape.txt' }, { name: 'track.wav:ads' }, { name: 'track.ps1' },
    { name: 'CON .wav' }, { name: 'COM¹.wav' }, { provider: 'unlisted' }, { token: 'fixture' },
    { text: undefined, base64: 'bad!' }, { base64: 'eA==' }, { text: '' },
  ]) {
    assert.throws(() => importWebOutput({ ...input, ...overrides }, { directory }), { code: 'INVALID_REQUEST' });
  }
  assert.throws(() => importWebOutput({ ...input, text: 'x'.repeat(maxBytes + 1) }, { directory }), { code: 'REQUEST_TOO_LARGE' });
  assert.throws(() => importWebOutput({ ...input, workspace: directory }, { directory }), { code: 'WORKSPACE_DENIED' });
  assert.throws(() => importWebOutput(input, { directory, roots: [directory] }), { code: 'WORKSPACE_DENIED' });
});
