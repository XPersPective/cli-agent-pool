import { execFile } from 'node:child_process';
import { lstatSync, mkdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PoolError } from './config.js';
import { childEnvironment, resolveWindowsPython } from './process.js';
import { webTransferInfo } from './web-transfer.js';

const loginHelper = fileURLToPath(new URL('./winlogin.py', import.meta.url));
const supportedProviders = Object.freeze(['deepseek']);

function installedBrowser(env) {
  const systemRoots = [env['ProgramFiles(x86)'], env.ProgramFiles, env.ProgramW6432];
  const browsers = [
    { id: 'edge', roots: [...systemRoots, env.LOCALAPPDATA], parts: ['Microsoft', 'Edge', 'Application', 'msedge.exe'] },
    { id: 'chrome', roots: [...systemRoots, env.LOCALAPPDATA], parts: ['Google', 'Chrome', 'Application', 'chrome.exe'] },
  ];
  for (const { id, roots, parts } of browsers) {
    for (const root of roots) {
      if (!root || !path.isAbsolute(root)) continue;
      const candidate = path.join(root, ...parts);
      try { if (statSync(candidate).isFile()) return { id, executable: realpathSync(candidate) }; } catch { /* Try the next installation. */ }
    }
  }
}

function profileDirectory(directory, browser, provider, name) {
  let parent = realpathSync(directory);
  for (const segment of ['web-browser', browser, provider, name]) {
    const child = path.join(parent, segment);
    mkdirSync(child, { mode: 0o700, recursive: true });
    const stat = lstatSync(child);
    if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(child) !== child) {
      throw new PoolError('UNSAFE_DATA_DIRECTORY', 'Tarayıcı profili gerçek bir yerel klasörde olmalı.');
    }
    parent = child;
  }
  return parent;
}

export function webBrowserInfo({ local = true, platform = process.platform, env = process.env } = {}) {
  const browser = local && platform === 'win32' && installedBrowser(env);
  return { ...webTransferInfo(), browserProfiles: browser ? { browser: browser.id, providers: supportedProviders } : null };
}

export async function openWebBrowser(input, { directory, python, platform = process.platform, env = process.env, run = promisify(execFile) }) {
  const { provider, profile: rawProfile = 'default' } = input || {};
  const profile = typeof rawProfile === 'string' ? rawProfile.trim().toLowerCase() : '';
  if (!input || Object.keys(input).some(key => key !== 'provider' && key !== 'profile')
      || !supportedProviders.includes(provider) || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(profile)
      || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(profile)) {
    throw new PoolError('INVALID_REQUEST', 'Geçerli bir sağlayıcı ve en fazla 32 karakterlik bir profil adı seçin.');
  }
  const browser = platform === 'win32' && installedBrowser(env);
  if (!browser) throw new PoolError('WEB_BROWSER_UNAVAILABLE', 'Bu işlem Windows üzerinde kurulu Microsoft Edge veya Google Chrome gerektirir.');
  const userData = profileDirectory(directory, browser.id, provider, profile);
  const url = webTransferInfo().providers.find(item => item.id === provider).url;
  const args = [
    '--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--no-service-autorun',
    `--user-data-dir=${userData}`, '--new-window', url,
  ];
  try {
    const launcher = resolveWindowsPython(python, { platform, preferWindowless: true });
    const { stdout } = await run(launcher, [loginHelper], {
      cwd: homedir(), windowsHide: true, timeout: 15000, maxBuffer: 4096,
      env: childEnvironment({ CLI_AGENT_POOL_LOGIN_ARGV: JSON.stringify({ file: browser.executable, arguments: args, window: 'browser' }) }),
    });
    if (JSON.parse(stdout).opened !== true) throw new Error('Browser did not open');
  } catch {
    throw new PoolError('WEB_BROWSER_FAILED', 'Tarayıcı penceresi açılamadı. Pool’u bilgisayarın masaüstünde açıp tekrar deneyin.');
  }
  return { opened: true, browser: browser.id, provider, profile };
}
