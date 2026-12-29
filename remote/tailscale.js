import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { PoolError } from '../src/config.js';

const execFileAsync = promisify(execFile);

export function findTailscaleExecutable() {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Tailscale', 'tailscale.exe'),
    ];
    for (const c of candidates) {
      try { if (existsSync(c)) return c; } catch { /* ignore */ }
    }
  }
  return 'tailscale';
}

export async function detectTailscaleHttpsUrl(port = 43128, { run = execFileAsync } = {}) {
  try {
    const exe = findTailscaleExecutable();
    const { stdout } = await run(exe, ['serve', 'status', '--json'], { timeout: 2500, windowsHide: true, maxBuffer: 65_536 });
    const clean = String(stdout || '').replace(/^\uFEFF/, '').trim();
    if (!clean || !clean.startsWith('{')) return null;
    const data = JSON.parse(clean);
    const web = data?.Web || {};
    const targetRe = new RegExp(`^https?:\\/\\/(?:127\\.0\\.0\\.1|localhost):${Number(port)}\\/?$`, 'i');
    for (const [hostPort, entry] of Object.entries(web)) {
      if (data?.AllowFunnel?.[hostPort]) continue;
      const handlers = entry?.Handlers || {};
      const matched = Object.values(handlers).some(h => targetRe.test(String(h?.Proxy || '')));
      if (matched) {
        const hostOnly = String(hostPort).replace(/:443$/, '');
        if (/^[a-z0-9.-]+(?::\d+)?$/i.test(hostOnly)) return `https://${hostOnly}`;
      }
    }
  } catch { /* tailscale serve not active or CLI absent */ }
  return null;
}

export async function enableTailscaleHttps(port = 43128, { run = execFileAsync } = {}) {
  const exe = findTailscaleExecutable();
  try {
    await run(exe, ['serve', '--bg', String(port)], { timeout: 12_000, windowsHide: true, maxBuffer: 65_536 });
  } catch (err) {
    throw new PoolError('TAILSCALE_HTTPS_FAILED', `Tailscale HTTPS tüneli açılamadı: ${err?.stderr || err?.message || 'tailscale serve başarısız'}`.slice(0, 300));
  }
  const url = await detectTailscaleHttpsUrl(port, { run });
  if (!url) throw new PoolError('TAILSCALE_HTTPS_FAILED', 'Tailscale HTTPS tüneli başlatıldı ancak adres okunamadı.');
  return url;
}

export function detectTailscaleIp(ifaces = networkInterfaces()) {
  for (const entries of Object.values(ifaces || {})) {
    for (const entry of entries || []) {
      if (!entry || entry.internal || entry.family !== 'IPv4') continue;
      const parts = String(entry.address || '').split('.').map(Number);
      if (parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) {
        return entry.address;
      }
    }
  }
  return null;
}
