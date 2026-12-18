import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { PoolError } from './config.js';

const supervisor = fileURLToPath(new URL('./supervisor.py', import.meta.url));
const environmentNames = new Set([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC',
  'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH',
  'APPDATA', 'LOCALAPPDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA',
  'COMMONPROGRAMFILES', 'COMMONPROGRAMFILES(X86)', 'OS', 'PROCESSOR_ARCHITECTURE',
  'NUMBER_OF_PROCESSORS', 'PSMODULEPATH', 'USERDOMAIN', 'USERNAME',
  'LANG', 'LC_ALL', 'BROWSER', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'PYTHONIOENCODING',
]);

const pythonCache = new Map();

function isRealFile(candidate) {
  try {
    if (!existsSync(candidate)) return false;
    const st = statSync(candidate);
    // WindowsApps store shims are 0-byte reparse points that fail or pop windows.
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

export function resolveWindowsPython(python = 'python', { platform = process.platform, envPath = process.env.PATH || '', preferWindowless = true } = {}) {
  if (platform !== 'win32' || typeof python !== 'string' || !python.trim()) return python;
  const cacheKey = `${python}\0${preferWindowless ? 'w' : 'c'}\0${envPath}`;
  if (pythonCache.has(cacheKey)) return pythonCache.get(cacheKey);

  const findOnPath = name => {
    if (path.isAbsolute(name) || /[\\/]/.test(name)) {
      const resolved = path.resolve(name);
      return isRealFile(resolved) ? resolved : null;
    }
    const candidates = /\.[a-z0-9]+$/i.test(name) ? [name] : [`${name}.exe`, name];
    let fallback = null;
    for (const rawDir of envPath.split(';')) {
      const dir = rawDir.trim().replace(/^"|"$/g, '');
      if (!dir || !path.isAbsolute(dir)) continue;
      for (const file of candidates) {
        const full = path.join(dir, file);
        if (!isRealFile(full)) continue;
        if (/[\\/]Microsoft[\\/]WindowsApps[\\/]/i.test(full)) {
          fallback ||= full;
          continue;
        }
        return full;
      }
    }
    return fallback;
  };

  let resolved = findOnPath(python);
  if (!resolved) {
    pythonCache.set(cacheKey, python);
    return python;
  }

  // Unwrap venv / uv trampoline stubs (venvlauncher.exe), which spawn the real
  // python.exe without CREATE_NO_WINDOW and flash visible terminal windows on
  // every background check from a detached daemon.
  const dir = path.dirname(resolved);
  for (const cfgPath of [path.join(dir, '..', 'pyvenv.cfg'), path.join(dir, 'pyvenv.cfg')]) {
    try {
      if (!existsSync(cfgPath)) continue;
      const match = /^\s*home\s*=\s*(.+?)\s*$/m.exec(readFileSync(cfgPath, 'utf8'));
      const baseHome = match?.[1]?.trim();
      if (!baseHome) continue;
      const basePyw = path.join(baseHome, 'pythonw.exe');
      const basePy = path.join(baseHome, 'python.exe');
      if (preferWindowless && isRealFile(basePyw)) {
        pythonCache.set(cacheKey, basePyw);
        return basePyw;
      }
      if (isRealFile(basePy)) {
        pythonCache.set(cacheKey, basePy);
        return basePy;
      }
    } catch { /* keep resolved */ }
  }

  if (preferWindowless && /[\\/]python(?:3(?:\.\d+)?)?\.exe$/i.test(resolved)) {
    const siblingPyw = path.join(dir, 'pythonw.exe');
    if (isRealFile(siblingPyw)) resolved = siblingPyw;
  }
  pythonCache.set(cacheKey, resolved);
  return resolved;
}

export function childEnvironment(extraEnv = {}) {
  const defaults = { PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', NO_COLOR: '1', FORCE_COLOR: '0' };
  const overrides = { ...defaults, ...extraEnv };
  const overrideUpper = new Set(Object.keys(overrides).map(key => key.toUpperCase()));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => {
    const upper = key.toUpperCase();
    if (!environmentNames.has(upper)) return false;
    if (process.platform === 'win32' && overrideUpper.has(upper)) return false;
    return true;
  }));
  return { ...env, ...overrides };
}

export function runProcess({ argv, cwd, input = '', relay = false, extraEnv = {}, python = process.platform === 'win32' ? 'python' : 'python3', timeoutMs = 30_000, onLine = () => {}, onStderr, maxBytes = 1_048_576, retainBytes = maxBytes, windowsHide = true }) {
  let stopReason = null;
  let bytes = 0;
  let outputBytes = 0;
  let stderrBytes = 0;
  let output = '';
  let stderr = '';
  let settled = false;
  let lineFailure = false;
  const trimTail = (text, limit) => {
    const byteLen = Buffer.byteLength(text);
    if (byteLen <= limit) return { text, byteLen };
    const buf = Buffer.from(text, 'utf8');
    const target = Math.max(1024, Math.floor(limit * 0.75));
    let start = Math.max(0, buf.length - target);
    // Advance past any UTF-8 continuation bytes (10xxxxxx) to avoid splitting characters.
    while (start < buf.length && (buf[start] & 0xc0) === 0x80) start++;
    const slice = buf.subarray(start);
    return { text: slice.toString('utf8'), byteLen: slice.length };
  };
  const pythonBin = resolveWindowsPython(python, { preferWindowless: windowsHide !== false });
  const child = spawn(pythonBin, ['-u', supervisor], { cwd, env: childEnvironment(extraEnv), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let killTimer = null;
  const cancel = reason => {
    if (settled || stopReason) return;
    stopReason = reason || 'CANCELLED';
    child.stdin.end();
    // Referenced: the runProcess caller is still awaiting done; the kill must
    // actually fire even if every other handle drained (one-shot CLI runs).
    killTimer = setTimeout(() => {
      if (!settled) { try { child.kill('SIGKILL'); } catch { /* already exited */ } }
    }, 3000);
  };
  let timer = null;
  const scheduleTimeout = remaining => {
    if (settled || stopReason) return;
    const step = Math.min(remaining, 2_147_483_647);
    timer = setTimeout(() => {
      const left = remaining - step;
      if (left > 0) scheduleTimeout(left);
      else cancel('TIMEOUT');
    }, step);
  };
  if (Number.isFinite(timeoutMs) && timeoutMs > 0) scheduleTimeout(timeoutMs);
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  lines.on('line', line => { try { onLine(line); } catch { lineFailure = true; cancel('PROTOCOL_ERROR'); } });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    const chunkBytes = Buffer.byteLength(chunk);
    bytes += chunkBytes;
    if (bytes > maxBytes) cancel('OUTPUT_LIMIT');
    else {
      output += chunk;
      outputBytes += chunkBytes;
      if (retainBytes < maxBytes && outputBytes > retainBytes) {
        const trimmed = trimTail(output, retainBytes);
        output = trimmed.text;
        outputBytes = trimmed.byteLen;
      }
    }
  });
  child.stderr.on('data', chunk => {
    const chunkBytes = Buffer.byteLength(chunk);
    bytes += chunkBytes;
    if (bytes > maxBytes) cancel('OUTPUT_LIMIT');
    else {
      stderr += chunk;
      stderrBytes += chunkBytes;
      if (retainBytes < maxBytes && stderrBytes > retainBytes) {
        const trimmed = trimTail(stderr, retainBytes);
        stderr = trimmed.text;
        stderrBytes = trimmed.byteLen;
      }
      if (onStderr) {
        try { onStderr(chunk); } catch { lineFailure = true; cancel('PROTOCOL_ERROR'); }
      }
    }
  });
  child.stdin.on('error', () => {});
  const done = new Promise(resolve => {
    let exitGraceTimer = null;
    const finish = code => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (exitGraceTimer) clearTimeout(exitGraceTimer);
      lines.close();
      resolve({ code, output, stderr, stopReason: stopReason || (lineFailure ? 'PROTOCOL_ERROR' : null) });
    };
    child.once('error', err => {
      stopReason ||= 'SPAWN_FAILED';
      if (err?.message) stderr = stderr ? `${stderr}\n${err.message}` : err.message;
      finish(null);
    });
    child.once('exit', code => {
      if (settled || exitGraceTimer) return;
      // Guard against a stray descendant holding stdout/stderr pipes open after
      // the supervisor itself has exited, which would otherwise prevent 'close'.
      // Referenced: done must always resolve; draining the loop here would hang
      // the awaiting task in single-shot CLI contexts.
      exitGraceTimer = setTimeout(() => {
        if (settled) return;
        try { child.stdout?.destroy(); } catch { /* ignore */ }
        try { child.stderr?.destroy(); } catch { /* ignore */ }
        finish(code);
      }, 1500);
    });
    child.once('close', code => {
      finish(code);
    });
  });
  if (!settled && child.stdin.writable && !child.stdin.destroyed) {
    child.stdin.write(JSON.stringify({ argv, cwd, input, relay, hide: windowsHide !== false }) + '\n');
  }
  return {
    done,
    cancel,
    send: input => {
      if (settled || !child.stdin.writable || child.stdin.destroyed) return false;
      return child.stdin.write(JSON.stringify({ input }) + '\n');
    },
  };
}

export async function capture(argv, cwd, python, extraEnv = {}, timeoutMs = 15_000) {
  const result = await runProcess({ argv, cwd, python, extraEnv, timeoutMs }).done;
  if (result.stopReason) throw new PoolError(result.stopReason, 'CLI kontrolü tamamlanamadı. Kurulumu ve Python erişimini kontrol edin.');
  return result;
}

// Spawn a detached background daemon without popping a Windows console window.
// Node's detached:true omits CREATE_NO_WINDOW in libuv, so on Windows we hand
// off through pythonw.exe with CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP.
export function spawnDetachedHidden(argv, { cwd, env = process.env, python = process.platform === 'win32' ? 'python' : 'python3' } = {}) {
  if (process.platform === 'win32') {
    const pyw = resolveWindowsPython(python, { preferWindowless: true });
    if (/pythonw\.exe$/i.test(pyw)) {
      const launcher = [
        'import json, subprocess, sys',
        'cmd = json.loads(sys.argv[1])',
        'cwd = sys.argv[2]',
        'base = 0x08000000 | 0x00000200',
        'si = subprocess.STARTUPINFO()',
        'si.dwFlags |= subprocess.STARTF_USESHOWWINDOW',
        'si.wShowWindow = subprocess.SW_HIDE',
        'for flags in (base | 0x01000000, base):',
        '  try:',
        '    subprocess.Popen(cmd, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags, startupinfo=si, close_fds=True)',
        '    break',
        '  except OSError:',
        '    if flags == base: raise',
      ].join('\n');
      const child = spawn(pyw, ['-c', launcher, JSON.stringify(argv), cwd || process.cwd()], {
        cwd,
        env,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return child;
    }
  }
  const child = spawn(argv[0], argv.slice(1), {
    cwd,
    env,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  return child;
}
