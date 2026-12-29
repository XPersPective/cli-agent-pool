import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { RemoteStore } from '../remote/store.js';
import { installReleaseTag } from '../src/daemon.js';

test('RemoteStore migrates legacy remote-state.json into SQLite WAL and persists incremental chat updates', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cap-remote-sqlite-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const legacyPath = path.join(dir, 'remote-state.json');
  writeFileSync(legacyPath, JSON.stringify({
    version: 1,
    cookieKey: 'a'.repeat(64),
    devices: [{ id: 'dev-1', label: 'Phone', secretHash: 'h', createdAt: '2026-01-01T00:00:00Z', lastSeenAt: '2026-01-01T00:00:00Z' }],
    sharedFolders: ['D:\\proj'],
    favoriteFolders: ['D:\\proj'],
    recentFolders: ['D:\\proj'],
    chats: [{
      id: 'chat-legacy',
      title: 'Migrated Chat',
      workspace: 'D:\\proj',
      nativeSession: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      messages: [{ id: 'm1', role: 'user', text: 'Hello from JSON' }],
    }],
    pendingTurns: [],
  }));

  const store = new RemoteStore(dir);
  assert.equal(existsSync(path.join(dir, 'remote.sqlite')), true);
  assert.equal(existsSync(legacyPath), false, 'legacy JSON should be renamed after migration');
  assert.equal(existsSync(`${legacyPath}.migrated`), true);
  assert.equal(store.getChat('chat-legacy')?.title, 'Migrated Chat');
  assert.equal(store.listDevices().length, 1);

  // Incremental chat update persists without touching other chats
  const chat2 = store.createChat({ title: 'Second Chat' });
  store.appendMessage(chat2.id, { role: 'assistant', taskId: 't-1', state: 'running', result: 'step 1' });
  store.updateTaskMessage(chat2.id, 't-1', { state: 'succeeded', result: 'done!' });
  store.close();

  const reopened = new RemoteStore(dir);
  try {
    assert.equal(reopened.getChat('chat-legacy')?.messages[0]?.text, 'Hello from JSON');
    assert.equal(reopened.getChat(chat2.id)?.messages[0]?.result, 'done!');
    assert.deepEqual(reopened.state.sharedFolders, ['D:\\proj']);
  } finally {
    reopened.close();
  }
});

test('installReleaseTag verifies SHA-256 checksum before running npm install', async () => {
  const fakeGzip = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 1, 2, 3, 4]);
  const validSha = createHash('sha256').update(fakeGzip).digest('hex');
  const badSha = '0'.repeat(64);
  let ranNpm = false;

  await assert.rejects(
    installReleaseTag('v2.46.0', {
      expectedSha256: badSha,
      fetchImpl: async () => new Response(fakeGzip, { status: 200 }),
      run: async () => { ranNpm = true; return { code: 0, output: '' }; },
    }),
    { code: 'UPDATE_INTEGRITY_FAILED' },
  );
  assert.equal(ranNpm, false, 'npm install must never execute on SHA-256 mismatch');

  // Header x-checksum-sha256 mismatch also rejects before npm install
  await assert.rejects(
    installReleaseTag('v2.46.0', {
      fetchImpl: async () => new Response(fakeGzip, { status: 200, headers: { 'x-checksum-sha256': badSha } }),
      run: async () => { ranNpm = true; return { code: 0, output: '' }; },
    }),
    { code: 'UPDATE_INTEGRITY_FAILED' },
  );
  assert.equal(ranNpm, false);

  // Matching expectedSha256 passes integrity verification and proceeds to npm install
  let seenInstall = false;
  await assert.rejects(
    installReleaseTag('v2.46.0', {
      expectedSha256: validSha,
      fetchImpl: async () => new Response(fakeGzip, { status: 200 }),
      run: async () => { seenInstall = true; return { code: 1, output: '' }; },
    }),
    { code: 'PACKAGE_INSTALL_FAILED' },
  );
  assert.equal(seenInstall, true, 'matching SHA-256 allows install step to run');
});
