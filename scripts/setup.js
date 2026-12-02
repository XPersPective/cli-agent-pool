import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataDirectory, PoolError } from '../src/config.js';
import { runProcess } from '../src/process.js';
import { installDesktopAndSkills, scheduleServiceRestart } from '../src/daemon.js';

const root = fileURLToPath(new URL('..', import.meta.url));
export function npmEntry(env = process.env) {
  const candidates = [env.npm_execpath, path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')];
  const entry = candidates.find(candidate => candidate && path.isAbsolute(candidate) && path.basename(candidate) === 'npm-cli.js' && existsSync(candidate));
  if (!entry) throw new PoolError('NPM_REQUIRED', 'Node.js npm-cli.js bulunamadı. Kurulumu npm run setup ile başlatın.');
  return entry;
}

export async function setup({ run = spec => runProcess(spec).done, install = installDesktopAndSkills, scheduleRestart = scheduleServiceRestart, directory = dataDirectory(), npm = npmEntry() } = {}) {
  const releaseDirectory = mkdtempSync(path.join(tmpdir(), 'cli-agent-pool-setup-'));
  let tarball;
  const invoke = args => run({ argv: [process.execPath, npm, ...args], cwd: root, timeoutMs: 120_000 });
  try {
    const pack = await invoke(['pack', '--quiet', '--pack-destination', releaseDirectory]);
    if (pack.code !== 0 || pack.stopReason) throw new PoolError('PACKAGE_BUILD_FAILED', 'Paket oluşturulamadı; Windows kurulumu uygulanmadı.');
    const filename = pack.output.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean).at(-1) || '';
    if (!/^cli-agent-pool-[a-zA-Z0-9.-]+\.tgz$/.test(filename)) throw new PoolError('PACKAGE_BUILD_FAILED', 'Paket adı doğrulanamadı.');
    tarball = path.join(releaseDirectory, filename);
    const installed = await invoke(['install', '-g', tarball, '--ignore-scripts', '--no-audit', '--no-fund']);
    if (installed.code !== 0 || installed.stopReason) throw new PoolError('PACKAGE_INSTALL_FAILED', 'Global npm kurulumu tamamlanmadı; kısayol/skill kurulumu başlatılmadı.');
    const globalRoot = await invoke(['root', '-g']);
    if (globalRoot.code !== 0 || globalRoot.stopReason) throw new PoolError('PACKAGE_INSTALL_FAILED', 'Global npm kurulum yolu doğrulanamadı; kısayol/skill kurulumu başlatılmadı.');
    const installedRoot = path.resolve(globalRoot.output.trim(), 'cli-agent-pool');
    let installedManifest;
    try { installedManifest = JSON.parse(readFileSync(path.join(installedRoot, 'package.json'), 'utf8')); } catch { /* Treat unreadable package metadata as an incomplete install. */ }
    if (!path.isAbsolute(globalRoot.output.trim()) || installedManifest?.name !== 'cli-agent-pool' || !existsSync(path.join(installedRoot, 'bin', 'pool.js')) || !existsSync(path.join(installedRoot, 'skills', 'cli-agent-pool', 'SKILL.md'))) {
      throw new PoolError('PACKAGE_INSTALL_FAILED', 'Kurulan global CLI Agent Pool paketi doğrulanamadı; kısayol/skill kurulumu başlatılmadı.');
    }
    const result = await install(directory, installedRoot);
    if (result?.restartRequired) {
      scheduleRestart(directory, path.join(installedRoot, 'bin', 'pool.js'));
      result.restartScheduled = true;
    }
    return result;
  } finally {
    if (tarball && existsSync(tarball)) rmSync(tarball);
    // Remove only this unique empty temporary directory; never recursively delete a workspace.
    try { rmdirSync(releaseDirectory); } catch { /* Preserve unexpected files for inspection. */ }
  }
}

let isDirectEntry = false;
try { isDirectEntry = Boolean(process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))); } catch { isDirectEntry = false; }
if (isDirectEntry) {
  setup().then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
