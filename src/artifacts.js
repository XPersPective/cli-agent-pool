import { closeSync, openSync, fstatSync, readSync, realpathSync, statSync, constants } from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { PoolError } from './config.js';

const inside = (candidate, root) => {
  const relative = path.relative(root, candidate);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};
const sensitiveName = /^(?:\.env(?:\..*)?|\.git|\.ssh|\.aws|\.gnupg|\.npmrc|\.pypirc|access-token|management-token|auth\.json|credentials(?:[._-].*)?|id_(?:rsa|ed25519)(?:\..*)?|.*\.(?:pem|key|p12|pfx))$/i;

export function readWorkspaceArtifact(workspace, filename, privateDirectory) {
  if (typeof filename !== 'string' || !filename || filename.includes('\0')) {
    throw new PoolError('INVALID_REQUEST', 'Geçerli bir dosya yolu gerekli.');
  }
  let root;
  let file;
  try {
    root = realpathSync(workspace);
    file = realpathSync(path.resolve(root, filename));
  } catch {
    throw new PoolError('NOT_FOUND', 'Dosya artık çalışma klasöründe bulunmuyor.');
  }
  const privateRoots = [privateDirectory, ...['.ssh', '.aws', '.gnupg', '.config/gh'].map(name => path.join(homedir(), name))].filter(Boolean);
  const excluded = privateRoots.some(dir => {
    try { return inside(file, realpathSync(dir)); } catch { return inside(file, path.resolve(dir)); }
  });
  if (!inside(file, root) || excluded || path.relative(root, file).split(path.sep).some(name => sensitiveName.test(name))
      || filename.split(/[\\/]/).some(name => sensitiveName.test(name))) {
    throw new PoolError('WORKSPACE_DENIED', 'Bu dosya görev klasörünün güvenli metin önizleme kapsamı dışında.');
  }
  if (!statSync(file).isFile()) throw new PoolError('INVALID_REQUEST', 'Seçilen yol bir dosya değil.');
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NONBLOCK || 0) | (constants.O_NOFOLLOW || 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new PoolError('INVALID_REQUEST', 'Seçilen yol bir dosya değil.');
    const length = Math.min(stat.size, 512 * 1024);
    const buffer = Buffer.alloc(length);
    const count = readSync(fd, buffer, 0, length, 0);
    const bytes = buffer.subarray(0, count);
    const info = { name: path.basename(file), path: file, size: stat.size };
    if (bytes.includes(0)) return { ...info, binary: true, content: null, truncated: false };
    return { ...info, binary: false, content: bytes.toString('utf8'), truncated: count < stat.size };
  } finally {
    closeSync(fd);
  }
}
