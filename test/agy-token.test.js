import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { accountLoggedIn, agyLogin } from '../src/adapters.js';
import { agyTokenFile } from '../src/agy-token.js';
import { clearProfileAuth, profileDirectory } from '../src/profiles.js';
import { antigravityAccountEmail, antigravityQuota, antigravityToken } from '../src/quotas.js';

const login = email => JSON.stringify({ token: { access_token: 'a', refresh_token: 'r', expiry: Date.now() + 3_600_000 }, unified: true, id_token_email: email });
function profile(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'agy-token-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const route = { id: 'agy-acc2', adapter: 'agy', profile: 'acc2', executable: 'agy' };
  const home = profileDirectory(route, directory), cli = path.join(home, '.gemini', 'antigravity-cli');
  mkdirSync(cli, { recursive: true });
  return { directory, route, home, unified: path.join(cli, 'antigravity-oauth-token-unified'), legacy: path.join(cli, 'antigravity-oauth-token') };
}

test('a sign-in written by the unified Antigravity login is recognised, read and signed out', async t => {
  const p = profile(t);
  assert.equal(await accountLoggedIn(p.route, p.directory, 'python', p.directory), false);
  writeFileSync(p.unified, login('new@example.com'));
  assert.equal(await accountLoggedIn(p.route, p.directory, 'python', p.directory), true);
  assert.equal(antigravityAccountEmail(p.home), 'new@example.com');
  assert.equal((await antigravityToken(p.home, { credentialStore: false })).reason, 'ok');
  clearProfileAuth(p.route, p.directory);
  assert.equal(existsSync(p.unified), false);
  assert.equal(await accountLoggedIn(p.route, p.directory, 'python', p.directory), false);
});

test('the login written last wins when both names exist', t => {
  const p = profile(t);
  writeFileSync(p.legacy, login('old@example.com')); writeFileSync(p.unified, login('new@example.com'));
  utimesSync(p.legacy, 1000, 1000); assert.equal(agyTokenFile(p.home), p.unified);
  utimesSync(p.unified, 500, 500); assert.equal(agyTokenFile(p.home), p.legacy);
});

test('the default account falls back from the unified Windows credential to the original one', { skip: process.platform !== 'win32' && 'Windows only' }, async t => {
  const p = profile(t), asked = [];
  const read = known => async target => { asked.push(target); return target === known ? login('me@example.com') : null; };
  assert.equal((await antigravityToken(p.home, { readCredential: read('gemini:antigravity-unified') })).email, 'me@example.com');
  assert.deepEqual(asked, ['gemini:antigravity-unified']);
  assert.equal((await antigravityToken(p.home, { readCredential: read('gemini:antigravity') })).reason, 'ok');
});

test('an expired unified sign-in is renewed by the CLI itself and never reported as signed out', async t => {
  const p = profile(t);
  writeFileSync(p.unified, JSON.stringify({ token: { access_token: 'a', refresh_token: 'r', expiry: 1000 }, unified: true, id_token_email: 'me@example.com' }));
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
  // Without embedded OAuth client credentials, expired tokens delegate directly to the CLI without network calls.
  assert.equal((await antigravityToken(p.home, { credentialStore: false, fetchImpl: () => { throw new Error('unexpected network refresh'); } })).reason, 'cli_refresh');
  const oauthClient = { id: 'test-client', secret: 'test-secret' };
  const refused = { credentialStore: false, oauthClient, fetchImpl: reply(401, { error: 'unauthorized_client' }) };
  assert.equal((await antigravityToken(p.home, refused)).reason, 'cli_refresh');
  assert.equal((await antigravityQuota(p.home, refused)).status, 'unknown');
  assert.equal((await antigravityToken(p.home, { ...refused, fetchImpl: reply(400, { error: 'invalid_grant' }) })).reason, 'auth_required');
  const calls = [];
  const renewed = await agyLogin({ ...p.route, executable: process.execPath }, p.home, refused, p.directory, p.directory, { run: async argv => { calls.push(argv.at(-1)); writeFileSync(p.unified, login('me@example.com')); return { code: 0, output: '', stderr: '' }; } });
  assert.equal(renewed.reason, 'ok'); assert.deepEqual(calls, ['models']);
  writeFileSync(p.unified, JSON.stringify({ token: { access_token: 'a', refresh_token: 'r', expiry: 1000 } }));
  const out = await agyLogin({ ...p.route, executable: process.execPath }, p.home, refused, p.directory, p.directory, { run: async () => ({ code: 1, output: 'Please sign in', stderr: '' }) });
  assert.equal(out.reason, 'auth_required');
});
