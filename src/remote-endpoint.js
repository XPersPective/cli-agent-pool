import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PoolError } from './config.js';
import { acquireOwner } from './store.js';

export function acquireRemoteOwner(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return acquireOwner(path.join(directory, 'remote-state.json'),
    new PoolError('REMOTE_ENDPOINT_CONFLICT', 'Remote zaten çalışıyor. Adresi değiştirmek için önce remote-stop kullanın.'));
}

export function tryAcquireRemoteOwner(directory) {
  try { return acquireRemoteOwner(directory); }
  catch (error) {
    if (error.code === 'REMOTE_ENDPOINT_CONFLICT') return null;
    throw error;
  }
}

const defaults = { host: '127.0.0.1', port: 43128, enabled: true };
const filename = directory => path.join(directory, 'remote-endpoint.json');

function checked({ host, port, enabled }, ephemeral = false) {
  if (!['127.0.0.1', 'tailscale'].includes(host) || !Number.isInteger(port) ||
      port < (ephemeral ? 0 : 1) || port > 65535 || typeof enabled !== 'boolean') {
    throw new PoolError('INVALID_REQUEST', 'Geçersiz Remote adresi veya portu.');
  }
  return { host, port, enabled };
}

// Persist the owner's choice, never a discovered IP, pairing URL or secret.
export function remoteEndpoint(directory, options = {}, ephemeral = false) {
  let prior;
  try {
    prior = checked(JSON.parse(readFileSync(filename(directory), 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new PoolError('INVALID_REQUEST', 'Remote adres tercihi okunamadı.');
    prior = defaults;
  }
  return checked({
    host: options.host ?? prior.host,
    port: options.port ?? prior.port,
    enabled: options.enabled ?? prior.enabled,
  }, ephemeral);
}

export function saveRemoteEndpoint(directory, settings) {
  const value = checked(settings);
  const target = filename(directory);
  const tmp = target + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(tmp, JSON.stringify(value) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    renameSync(tmp, target);
  } catch (error) {
    try { unlinkSync(tmp); } catch { /* may not have been created */ }
    throw error;
  }
  return value;
}
