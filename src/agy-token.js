// Where the official Antigravity CLI keeps its login. Since 1.6 the unified Google
// sign-in writes a second name next to the original one; both are still valid.
import { statSync } from 'node:fs';
import path from 'node:path';

export const agyTokenNames = Object.freeze(['antigravity-oauth-token-unified', 'antigravity-oauth-token']);
export const agyCredentialTargets = Object.freeze(['gemini:antigravity-unified', 'gemini:antigravity']);

export function agyTokenFiles(home) {
  return agyTokenNames.map(name => path.join(home, '.gemini', 'antigravity-cli', name));
}

// The login the CLI wrote last wins: an old file can outlive a newer sign-in under the other name.
export function agyTokenFile(home) {
  let best = null, bestAt = -1;
  for (const file of agyTokenFiles(home)) {
    try {
      const info = statSync(file);
      if (info.isFile() && info.size > 0 && info.mtimeMs > bestAt) { best = file; bestAt = info.mtimeMs; }
    } catch { /* That name was never written. */ }
  }
  return best || path.join(home, '.gemini', 'antigravity-cli', 'antigravity-oauth-token');
}
