import { lstatSync, mkdtempSync, realpathSync, rmdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { allowedWorkspace, PoolError } from './config.js';

const providers = [
  ['chatgpt', 'ChatGPT', 'https://chatgpt.com/', ['text', 'image']],
  ['gemini', 'Gemini', 'https://gemini.google.com/', ['text', 'image', 'audio']],
  ['claude', 'Claude', 'https://claude.ai/', ['text']],
  ['deepseek', 'DeepSeek', 'https://chat.deepseek.com/', ['text']],
  ['flow', 'Google Flow', 'https://flow.google.com/', ['image', 'video']],
  ['flow-music', 'Google Flow Music', 'https://www.flowmusic.app/', ['audio', 'video']],
  ['qwen', 'Qwen', 'https://chat.qwen.ai/', ['text']],
  ['kimi', 'Kimi', 'https://www.kimi.com/', ['text']],
  ['other', 'Diğer web aracı', null, ['text', 'image', 'audio', 'video']],
].map(([id, label, url, outputs]) => Object.freeze({ id, label, url, outputs: Object.freeze(outputs) }));

const maxBytes = 32 * 1024 ** 2;
export const webTransferRequestLimit = 4 * Math.ceil(maxBytes / 3) + 16 * 1024;
const extensions = new Set('.txt .md .csv .tsv .json .js .ts .py .cs .java .go .rs .sql .patch .diff .png .jpg .jpeg .webp .gif .avif .mp4 .webm .mov .mp3 .wav .ogg .m4a .flac .aac'.split(' '));
const inside = (root, candidate) => {
  const rel = path.relative(root, candidate);
  return rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`));
};

export function webTransferInfo() {
  return { mode: 'browser_handoff', requiresHuman: true, maxBytes, extensions: [...extensions], providers };
}

export function importWebOutput(input, { directory, roots } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
      || Object.keys(input).some(k => !['provider', 'workspace', 'name', 'text', 'base64'].includes(k))
      || !providers.some(row => row.id === input.provider)) {
    throw new PoolError('INVALID_REQUEST', 'Geçerli bir web sağlayıcısı seçin.');
  }
  const root = allowedWorkspace(input.workspace, roots);
  const home = homedir();
  const restricted = [directory, process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'],
    ...['.ssh', '.aws', '.gnupg', '.config', '.codex', '.claude'].map(name => path.join(home, name))].filter(Boolean);
  if (root === path.parse(root).root || restricted.some(dir => {
    try { return inside(realpathSync(dir), root); } catch { return inside(path.resolve(dir), root); }
  })) throw new PoolError('WORKSPACE_DENIED', 'Çıktı için bir proje klasörü seçin.');

  const name = input.name;
  if (typeof name !== 'string' || name.length > 160 || !/^[\p{L}\p{N}_-][\p{L}\p{N}_.() -]*$/u.test(name)
      || /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i.test(name.split('.')[0].trimEnd()) || !extensions.has(path.extname(name).toLowerCase())) {
    throw new PoolError('INVALID_REQUEST', 'Desteklenen bir metin, kod, görsel, ses veya video dosya adı gerekli.');
  }
  const { text, base64 } = input;
  if ((typeof text === 'string') === (typeof base64 === 'string') || (text !== undefined && typeof text !== 'string')
      || (base64 !== undefined && typeof base64 !== 'string')) {
    throw new PoolError('INVALID_REQUEST', 'Bir metin veya bir dosya seçin.');
  }
  if (base64?.length > 4 * Math.ceil(maxBytes / 3) || (text !== undefined && Buffer.byteLength(text) > maxBytes)) {
    throw new PoolError('REQUEST_TOO_LARGE', 'Dosya 32 MiB sınırını aşıyor.');
  }
  const bytes = typeof text === 'string' ? Buffer.from(text) : Buffer.from(base64, 'base64');
  if (bytes.length > maxBytes) throw new PoolError('REQUEST_TOO_LARGE', 'Dosya 32 MiB sınırını aşıyor.');
  if (!bytes.length || (base64 !== undefined && bytes.toString('base64') !== base64)) {
    throw new PoolError('INVALID_REQUEST', 'Aktarılacak içerik boş veya geçersiz.');
  }

  const folder = mkdtempSync(path.join(root, 'web-output-'));
  const file = path.join(folder, name);
  try {
    if (lstatSync(folder).isSymbolicLink() || !inside(root, realpathSync(folder))) throw new PoolError('WORKSPACE_DENIED', 'Çıktı klasörü doğrulanamadı.');
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    try { rmdirSync(folder); } catch { /* Keep any partial output in its isolated folder. */ }
    throw error;
  }
  return { provider: input.provider, workspace: root, path: file, relativePath: path.relative(root, file), name, size: bytes.length, trust: 'external_data' };
}
