import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { PoolError } from '../src/config.js';

const SKIP_DIRS = new Set(['$RECYCLE.BIN', 'System Volume Information', 'node_modules', '.git', '.hg', '.svn']);

export const DEFAULT_JSON_LIMIT_BYTES = 2 * 1024 * 1024;
export const MESSAGE_JSON_LIMIT_BYTES = 24 * 1024 * 1024;

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

export function pathWithinRoot(candidate, root) {
  const rel = path.relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}

export function isSensitiveSystemPath(targetPath, dataDir) {
  const sensitive = [];
  if (dataDir) sensitive.push(dataDir);
  const home = homedir();
  for (const sub of ['.ssh', '.aws', '.gnupg', path.join('.config', 'gh')]) {
    sensitive.push(path.join(home, sub));
  }
  for (const raw of sensitive) {
    try {
      const real = realpathSync(raw);
      if (pathWithinRoot(targetPath, real)) return true;
    } catch {
      const resolved = path.resolve(raw);
      if (pathWithinRoot(targetPath, resolved)) return true;
    }
  }
  return false;
}

function canonicalRoots(workspaceRoots = []) {
  const roots = [];
  for (const raw of workspaceRoots || []) {
    try {
      const real = realpathSync(raw);
      if (statSync(real).isDirectory() && !roots.includes(real)) roots.push(real);
    } catch { /* ignore nonexistent root */ }
  }
  return roots;
}

export function listDirectoriesSafe(requestedPath = '', workspaceRoots = []) {
  const allowedRoots = canonicalRoots(workspaceRoots);
  if (!requestedPath) {
    if (allowedRoots.length) {
      return {
        current: '',
        parent: '',
        restricted: true,
        entries: allowedRoots.map(p => ({
          name: path.basename(p) || p,
          path: p,
          isGit: existsSync(path.join(p, '.git')),
        })),
      };
    }
    const defaults = [];
    const winDrives = [];
    if (process.platform === 'win32') {
      for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
        const drive = `${letter}:\\`;
        try { if (existsSync(drive)) winDrives.push(drive); } catch { /* skip */ }
      }
    }
    const candidates = [
      ...(process.platform === 'win32' ? winDrives : ['/']),
      homedir(),
    ];
    for (const c of candidates) {
      try {
        const real = realpathSync(c);
        if (statSync(real).isDirectory() && !defaults.includes(real)) defaults.push(real);
      } catch { /* skip unreadable drive/dir */ }
    }
    return {
      current: '',
      parent: '',
      restricted: false,
      entries: defaults.map(p => ({
        name: p,
        path: p,
        isGit: existsSync(path.join(p, '.git')),
      })),
    };
  }

  let real;
  try {
    real = realpathSync(requestedPath);
  } catch {
    throw new PoolError('INVALID_WORKSPACE', 'Klasör bulunamadı veya okunamıyor.');
  }
  if (!statSync(real).isDirectory()) throw new PoolError('INVALID_WORKSPACE', 'Seçilen yol bir klasör değil.');
  if (allowedRoots.length && !allowedRoots.some(root => pathWithinRoot(real, root))) {
    throw new PoolError('WORKSPACE_DENIED', 'Bu klasör izinli çalışma alanı köklerinin dışında.');
  }

  const entries = [];
  try {
    for (const dirent of readdirSync(real, { withFileTypes: true })) {
      if (!dirent.isDirectory() && !dirent.isSymbolicLink()) continue;
      if (SKIP_DIRS.has(dirent.name) || dirent.name.startsWith('.')) continue;
      const full = path.join(real, dirent.name);
      try {
        const target = realpathSync(full);
        if (!statSync(target).isDirectory()) continue;
        if (allowedRoots.length && !allowedRoots.some(root => pathWithinRoot(target, root))) continue;
        entries.push({
          name: dirent.name,
          path: target,
          isGit: existsSync(path.join(target, '.git')),
        });
      } catch { /* skip unreadable symlink/folder */ }
      if (entries.length >= 200) break;
    }
  } catch {
    throw new PoolError('INVALID_WORKSPACE', 'Klasör içeriği okunamadı.');
  }
  entries.sort((a, b) => Number(b.isGit) - Number(a.isGit) || a.name.localeCompare(b.name, 'tr'));

  const up = path.dirname(real);
  let parent = '';
  if (up && up !== real) {
    if (!allowedRoots.length || allowedRoots.some(root => pathWithinRoot(up, root))) parent = up;
  }
  return { current: real, parent, restricted: allowedRoots.length > 0, entries };
}

export async function readJsonBody(req, limitBytes = DEFAULT_JSON_LIMIT_BYTES) {
  const ct = String(req.headers['content-type'] || '');
  if (!/^application\/json(?:\s*;|$)/i.test(ct)) {
    throw new PoolError('CONTENT_TYPE', 'application/json Content-Type başlığı gerekli.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of Number.isFinite(limitBytes) ? req.iterator({ destroyOnReturn: false }) : req) {
    size += chunk.length;
    if (Number.isFinite(limitBytes) && size > limitBytes) {
      req.resume();
      throw new PoolError('REQUEST_TOO_LARGE', 'İstek boyutu sınırı aşıldı.');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new PoolError('INVALID_JSON', 'Geçerli JSON gövdesi gerekli.'); }
}

// Shared by category, member and legacy catalog discovery. Keep the same
// page size as the public API and stop at the configuration's hard limits.
export async function readPoolPages(field, fetchPage) {
  const rows = [];
  const capacity = field === 'categories' ? 64 : 50 * 300;
  let offset = 0;
  for (;;) {
    const page = await fetchPage(offset);
    const items = page[field];
    if (!Array.isArray(items) || items.length > 40 || rows.length + items.length > capacity)
      throw new PoolError('INVALID_RESULT', 'Geçersiz havuz sayfası.');
    rows.push(...items);
    if (page.nextOffset == null) return { ...page, [field]: rows };
    if (!items.length || page.nextOffset !== offset + items.length || page.nextOffset >= capacity)
      throw new PoolError('INVALID_RESULT', 'Havuz sayfalaması ilerlemedi.');
    offset = page.nextOffset;
  }
}
