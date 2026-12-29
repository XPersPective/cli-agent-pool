import { agyTokenFile, agyTokenFiles, agyTokenNames } from './agy-token.js';
import { accountQuotaState, isFreeOpenCodeModel, modelFiltered, cleanModelDisplayName, sortEfforts } from '../web/pool-state.js';
import { agyProjectArguments } from './agy-project.js';
import { zcodePlanConfig, zcodePlanFile } from './zcode-plan.js';
import { taskPrompt, executionReportJsonSchema, parseExecutionReport } from './task-protocol.js';
import { existsSync, readFileSync, realpathSync, statSync, accessSync, constants, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { capture, runProcess } from './process.js';
import { PoolError, redact, activeBillings, dataDirectory } from './config.js';
import { loadSecret, hasSecret } from './secrets-store.js';
import { claudeQuota, zaiQuota, zaiKeys, kimiLoggedIn, antigravityToken, antigravityQuota, agyUsageWindows, extractGoogleVerificationUrl, parseProviderQuotaRejection, kimiQuota, minimaxQuota, minimaxWindows, openrouterQuota, opencodeFreeCooldown, opencodeFreeUsage, opencodeFreeUsageNote, opencodeFreeUsageQuery, opencodeGoRouteWindows, opencodeGoWindows, parseOpenCodeStats, opencodeStatsNote, apiRouteQuota, codexAccountEmail, claudeAccountEmail, antigravityAccountEmail } from './quotas.js';
import { profileDirectory, profileEnvironment, profileHome, claudeConfigDirectory, wslPrefix, wslProfileHome, wslWindowsPath, wslUriToWindows } from './profiles.js';

const MAX_ROUTE_MODELS = 300;

export function routeAccountEmail(route, directory = dataDirectory(), home = homedir()) {
  if (!route || route.api) return null;
  if (route.adapter === 'agy') {
    if (route.runtime === 'wsl') {
      const wslHome = wslWindowsPath(route, wslProfileHome(route));
      return antigravityAccountEmail(wslHome, agyTokenFile(wslHome));
    }
    const agyHome = profileHome(route, directory, home);
    return antigravityAccountEmail(agyHome, route.profile ? agyTokenFile(agyHome) : null);
  }
  if (route.adapter === 'codex') {
    return codexAccountEmail(route.profile ? profileDirectory(route, directory) : process.env.CODEX_HOME || path.join(home, '.codex'));
  }
  if (route.adapter === 'claude') {
    const dir = route.profile ? profileDirectory(route, directory) : (home === homedir() && process.env.CLAUDE_CONFIG_DIR ? process.env.CLAUDE_CONFIG_DIR : null);
    return claudeAccountEmail(home, dir);
  }
  return null;
}

export const adapterSpecs = [
  { adapter: 'codex', label: 'OpenAI Codex CLI', binaries: ['codex'], pkg: '@openai/codex', defaultBilling: 'subscription', loginCommand: 'codex login' },
  { adapter: 'claude', label: 'Anthropic Claude Code', binaries: ['claude'], pkg: '@anthropic-ai/claude-code', defaultBilling: 'subscription', loginCommand: 'claude auth login' },
  { adapter: 'opencode', label: 'OpenCode CLI', binaries: ['opencode'], pkg: 'opencode-ai', defaultBilling: 'free', loginCommand: 'opencode providers login' },
  { adapter: 'zcode', label: 'ZCode / Z.AI (GLM)', binaries: ['zcode'], pkg: null, defaultBilling: 'token_plan', loginCommand: 'zcode login zai' },
  { adapter: 'qoder', label: 'Qoder CLI (Account Credits)', binaries: ['qoder', 'qodercli'], pkg: '@qoder-ai/qodercli', defaultBilling: 'free_credits', loginCommand: 'qodercli login' },
  { adapter: 'qwen', label: 'Qwen Code CLI', binaries: ['qwen'], pkg: '@qwen-code/qwen-code', defaultBilling: 'token_plan', loginCommand: 'qwen' },
  { adapter: 'mcode', label: 'MiniMax Code (mcode)', binaries: ['mcode'], pkg: '@minimax-ai/code', defaultBilling: 'token_plan', loginCommand: 'mcode login --region global' },
  { adapter: 'mmx', label: 'MiniMax CLI (mmx)', binaries: ['mmx'], pkg: 'mmx-cli', defaultBilling: 'token_plan', loginCommand: 'mmx auth login --recommend --region=global' },
  { adapter: 'kimi', label: 'Moonshot Kimi Code', binaries: ['kimi'], pkg: null, defaultBilling: 'token_plan', loginCommand: 'kimi login --region global' },
  { adapter: 'mimo', label: 'Xiaomi MiMoCode', binaries: ['mimo'], pkg: '@mimo-ai/cli', defaultBilling: 'token_plan', loginCommand: 'mimo providers login' },
  { adapter: 'agy', label: 'Google Antigravity CLI', binaries: ['agy', 'antigravity'], pkg: null, defaultBilling: 'subscription', loginCommand: 'agy' },
  { adapter: 'omniroute', label: 'OmniRoute Gateway CLI', binaries: ['omniroute'], pkg: 'omniroute', defaultBilling: 'token_plan', loginCommand: 'omniroute' },
  { adapter: 'lmstudio', label: 'LM Studio (Yerel)', binaries: ['lms', 'lmstudio'], pkg: null, defaultBilling: 'free', loginCommand: 'lms server start' },
  { adapter: 'ollama', label: 'Ollama (Yerel)', binaries: ['ollama'], pkg: null, defaultBilling: 'free', loginCommand: 'ollama list' },
  { adapter: 'aider', label: 'Aider CLI', binaries: ['aider'], pkg: null, defaultBilling: 'paid_api', loginCommand: 'aider' },
  { adapter: 'kilocode', label: 'Kilo Code CLI', binaries: ['kilocode', 'kilo'], pkg: null, defaultBilling: 'token_plan', loginCommand: 'kilocode' },
  { adapter: 'hermes', label: 'Hermes Agent CLI', binaries: ['hermes'], pkg: null, defaultBilling: 'free', loginCommand: 'hermes' },
];

export const loginCommands = Object.fromEntries([
  ...adapterSpecs.map(s => [s.adapter, s.loginCommand]),
  ['custom', ''],
]);

function readJsonSafe(filePath) {
  try {
    const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

// Qwen stores provider credentials in its own settings/env resolver instead of
// returning an OAuth token to the launcher. Inspect only presence, never value.
function qwenEnvValue(filePath, envKey) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(envKey || '')) return false;
  try {
    for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (match?.[1] !== envKey) continue;
      const value = match[2].replace(/^(?:"([\s\S]*)"|'([\s\S]*)')$/, (_, doubleQuoted, singleQuoted) => doubleQuoted ?? singleQuoted ?? '');
      return value.trim() && !value.startsWith('#') ? value.trim() : null;
    }
  } catch { /* A missing dotenv file is not an auth error by itself. */ }
  return null;
}

function qwenProjectEnvValue(cwd, home, envKey) {
  let current = path.resolve(cwd);
  const homeDir = path.resolve(home);
  const realHome = path.resolve(homedir());
  for (let depth = 0; depth < 32; depth++) {
    if (current === homeDir || (homeDir !== realHome && current === realHome)) break;
    const value = qwenEnvValue(path.join(current, '.qwen', '.env'), envKey) || qwenEnvValue(path.join(current, '.env'), envKey);
    if (value) return value;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

function qwenProviderContext(home, env, requestedModelId, cwd) {
  const qwenDir = env.QWEN_HOME ? path.resolve(env.QWEN_HOME) : path.join(home, '.qwen');
  const cfg = readJsonSafe(path.join(qwenDir, 'settings.json'));
  const authType = cfg.security?.auth?.selectedType;
  const defaultModelId = cfg.model?.name;
  const modelId = requestedModelId || defaultModelId;
  const baseUrl = modelId === defaultModelId ? cfg.model?.baseUrl : undefined;
  const providerProtocol = cfg.providerProtocol || {};
  const providers = Object.entries(cfg.modelProviders || {})
    .filter(([providerId]) => providerId === authType || providerProtocol[providerId] === authType)
    .flatMap(([, models]) => Array.isArray(models) ? models : []);
  const matching = providers.filter(model => model && typeof model.id === 'string' && (!modelId || model.id === modelId));
  // Match Qwen's provider lookup: prefer the paired id+baseUrl, then fall back
  // to the first matching model when that pair is absent or stale.
  const selected = (baseUrl ? matching.find(model => model.baseUrl === baseUrl) : null) || matching[0];
  const envKey = selected?.envKey || ({ openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY', gemini: 'GEMINI_API_KEY', 'vertex-ai': 'GOOGLE_API_KEY' })[authType];
  const hasText = value => typeof value === 'string' && value.trim().length > 0;
  const key = (envKey && (hasText(cfg.env?.[envKey]) ? cfg.env[envKey].trim() : null)) ||
    (envKey && hasText(env[envKey]) ? env[envKey].trim() : null) ||
    (envKey && (qwenEnvValue(path.join(qwenDir, '.env'), envKey) || qwenEnvValue(path.join(home, '.qwen', '.env'), envKey) || qwenEnvValue(path.join(home, '.env'), envKey) || qwenProjectEnvValue(cwd, home, envKey))) ||
    (!selected?.envKey && hasText(cfg.security?.auth?.apiKey) ? cfg.security.auth.apiKey.trim() : null);
  return { authType, modelId, selected, key };
}

export function qwenAuthStatus(home = homedir(), env = process.env, requestedModelId, cwd = home) {
  const { authType, key } = qwenProviderContext(home, env, requestedModelId, cwd);
  if (key) return { status: 'unknown', auth: 'credentials_present', note: 'Qwen anahtarı yerel CLI ayarında bulundu; gerçek endpoint doğrulaması ve kota durumu ayrı gösterilir.' };
  if (authType === 'qwen-oauth') return { status: 'auth_required', auth: 'missing', note: 'Qwen OAuth artık desteklenmiyor; qwen içinde /auth ile International QwenCloud Token Plan veya API anahtarı yapılandırın.' };
  return { status: 'auth_required', auth: 'missing', note: 'Qwen için etkin sağlayıcı/anahtar bulunamadı; qwen içinde /auth ile International QwenCloud bağlantısını yapılandırın.' };
}

export async function qwenLiveAuth(home = homedir(), env = process.env, requestedModelId, cwd = home, fetcher = globalThis.fetch) {
  const { authType, modelId, selected, key } = qwenProviderContext(home, env, requestedModelId, cwd);
  if (!key) return qwenAuthStatus(home, env, requestedModelId, cwd);
  const qwenDir = env.QWEN_HOME ? path.resolve(env.QWEN_HOME) : path.join(home, '.qwen');
  const settings = readJsonSafe(path.join(qwenDir, 'settings.json'));
  const baseUrl = selected?.baseUrl || (modelId === settings.model?.name ? settings.model?.baseUrl : null);
  let apiUrl;
  try { apiUrl = new URL(baseUrl); } catch { return { status: 'unknown', auth: 'credentials_present', note: 'Qwen anahtarı kayıtlı; seçili sağlayıcının API adresi doğrulanamadı.' }; }
  const host = apiUrl.hostname.toLowerCase();
  const officialHost = host === 'token-plan.maas.qwencloudapi.com' || host === 'coding-intl.dashscope.aliyuncs.com' ||
    /^token-plan(?:\.[a-z0-9-]+)?\.maas\.aliyuncs\.com$/.test(host);
  if (apiUrl.protocol !== 'https:' || !officialHost) return { status: 'unknown', auth: 'credentials_present', note: 'Qwen anahtarı kayıtlı; bu API adresi güvenli otomatik doğrulama izin listesinde değil.' };
  try {
    const endpoint = `${apiUrl.href.replace(/\/+$/, '')}/models`;
    const response = await fetcher(endpoint, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
    if (response.status === 200) return { status: 'unknown', auth: 'verified', note: `Qwen sağlayıcısı ${host} için API anahtarı doğrulandı; bu endpoint kota yüzdesi bildirmiyor.${modelId ? ` Model: ${modelId}.` : ''}` };
    if (response.status === 401) return { status: 'auth_required', auth: 'rejected', note: 'Qwen endpoint kayıtlı anahtarı reddetti; qwen içinde /auth ile hesabı yeniden bağlayın.' };
    return { status: 'unknown', auth: 'credentials_present', note: `Qwen API anahtarı kayıtlı; model kataloğu HTTP ${response.status} döndürdü, bu sonuç tek başına oturum hatası sayılmaz.` };
  } catch {
    return { status: 'unknown', auth: 'credentials_present', note: 'Qwen API anahtarı kayıtlı; endpoint şu anda doğrulanamadı. Ağ hatası giriş yok anlamına gelmez.' };
  }
}

function npmEntry(directory, binName, pkgName) {
  if (!pkgName) return null;
  try {
    const root = path.join(directory, 'node_modules', pkgName);
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    const bin = typeof pkg.bin === 'string' ? pkg.bin : (pkg.bin?.[binName] || Object.values(pkg.bin || {})[0]);
    if (!bin) return null;
    const target = realpathSync(path.join(root, bin));
    return statSync(target).isFile() ? target : null;
  } catch { return null; }
}

function knownAdapterPaths(adapter) {
  const home = homedir();
  const localApp = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const roamingApp = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
  const progFiles86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const npmDir = path.join(roamingApp, 'npm');

  if (adapter === 'qoder') return [path.join(home, '.qoder', 'bin', 'qodercli', process.platform === 'win32' ? 'qodercli.exe' : 'qodercli')];

  if (adapter === 'zcode') {
    return [
      path.join(progFiles, 'ZCode', 'resources', 'glm', 'zcode.cjs'),
      path.join(progFiles86, 'ZCode', 'resources', 'glm', 'zcode.cjs'),
      path.join(localApp, 'Programs', 'ZCode', 'resources', 'glm', 'zcode.cjs'),
    ];
  }
  if (adapter === 'mcode') {
    const paths = [];
    try {
      const currentFile = path.join(home, '.minimax-code', 'current');
      if (existsSync(currentFile)) {
        const rel = readFileSync(currentFile, 'utf8').trim();
        if (/^[0-9A-Za-z._-]+$/.test(rel)) {
          paths.push(path.join(home, '.minimax-code', 'releases', rel, 'node_modules', '@minimax-ai', 'code', 'cli.js'));
        }
      }
    } catch {}
    const entry = npmEntry(npmDir, 'mcode', '@minimax-ai/code');
    if (entry) paths.push(entry);
    return paths;
  }
  if (adapter === 'kimi') {
    return [path.join(home, '.kimi-code', 'bin', process.platform === 'win32' ? 'kimi.exe' : 'kimi')];
  }
  if (adapter === 'mimo') {
    const paths = [path.join(home, '.mimocode', 'bin', process.platform === 'win32' ? 'mimo.exe' : 'mimo')];
    const entry = npmEntry(npmDir, 'mimo', '@mimo-ai/cli');
    if (entry) paths.push(entry);
    return paths;
  }
  if (adapter === 'agy') {
    return [
      path.join(localApp, 'agy', 'bin', process.platform === 'win32' ? 'agy.exe' : 'agy'),
      path.join(localApp, 'Programs', 'Antigravity IDE', 'resources', 'app', 'bin', process.platform === 'win32' ? 'agy.exe' : 'agy'),
    ];
  }
  if (adapter === 'qwen') {
    const paths = [];
    const entry = npmEntry(npmDir, 'qwen', '@qwen-code/qwen-code');
    if (entry) paths.push(entry);
    paths.push(path.join(localApp, 'qwen-code', 'node_modules', '@qwen-code', 'qwen-code', 'cli-entry.js'));
    return paths;
  }
  if (adapter === 'omniroute') {
    const entry = npmEntry(npmDir, 'omniroute', 'omniroute');
    return entry ? [entry] : [];
  }
  if (adapter === 'lmstudio') {
    return [path.join(home, '.lmstudio', 'bin', process.platform === 'win32' ? 'lms.exe' : 'lms')];
  }
  if (adapter === 'ollama') {
    return [path.join(localApp, 'Programs', 'Ollama', process.platform === 'win32' ? 'ollama.exe' : 'ollama')];
  }
  if (adapter === 'hermes') {
    return [path.join(localApp, 'hermes', 'hermes-agent', 'venv', 'Scripts', process.platform === 'win32' ? 'hermes.exe' : 'hermes')];
  }
  return [];
}

function findExecutableForSpec(spec) {
  for (const candidate of knownAdapterPaths(spec.adapter)) {
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return realpathSync(candidate);
    } catch {}
  }
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.ps1'] : [''];
  for (const directory of pathDirs) {
    if (!path.isAbsolute(directory)) continue; // Never discover a workspace-local command through relative PATH.
    for (const binName of spec.binaries) {
      for (const extension of extensions) {
        const candidate = path.join(directory, binName + extension);
        if (!existsSync(candidate)) continue;
        const resolved = /\.(cmd|ps1|bat)$/i.test(candidate) ? npmEntry(directory, binName, spec.pkg) : candidate;
        if (resolved && existsSync(resolved) && statSync(resolved).isFile()) {
          try { return realpathSync(resolved); } catch { return resolved; }
        }
      }
    }
  }
  return null;
}

// Headless ZCode cannot choose a model per call: it runs whatever ZCode itself has
// selected. Read that selection from the CLI's own personal provider config so the
// pool reports the real plan and model instead of an invented catalogue.
export function zcodeSelection(home = homedir()) {
  const raw = readJsonSafe(path.join(home, '.zcode', 'v2', 'provider_config.json'));
  const body = raw?.config ?? raw;
  if (!body || typeof body !== 'object') return null;
  const selection = body.defaultModelSelection;
  if (typeof selection?.providerId === 'string' && typeof selection?.modelId === 'string' && selection.providerId && selection.modelId) {
    return { providerId: selection.providerId, modelId: selection.modelId };
  }
  const rules = Array.isArray(body.providerConfigRules?.providerRules) ? body.providerConfigRules.providerRules : [];
  const order = Array.isArray(body.providerOrder) ? body.providerOrder : [];
  for (const providerId of order) {
    if (typeof providerId !== 'string') continue;
    const rule = rules.find(item => item?.providerId === providerId);
    const models = rule?.config?.modelOrder ?? rule?.config?.personalModelIds ?? [];
    const modelId = models.find(item => typeof item === 'string' && item.trim());
    if (modelId) return { providerId, modelId };
  }
  return null;
}

export function assertZcodePlanSelection(route, selection) {
  if (!['token_plan', 'subscription'].includes(route.billing)) return;
  zcodePlanConfig(selection);
}

export function localModelsFor(adapter, home = homedir()) {
  const models = [];
  const add = (id, alias, group = 'default', efforts = [], kinds = ['text', 'read', 'write'], free = false) => {
    if (!id || typeof id !== 'string' || id.length > 100 || /[\u0000-\u001f\u007f]/.test(id)) return;
    if (models.some(m => m.id === id)) return;
    models.push({
      id,
      alias: (alias || id).slice(0, 100),
      group: free ? 'free' : group,
      enabled: true,
      efforts,
      kinds: ['mmx', 'ollama', 'lmstudio', 'omniroute'].includes(adapter) ? ['text'] : kinds,
      free,
    });
  };

  if (adapter === 'zcode') {
    // Headless ZCode cannot pick a model per call; expose exactly what it will run.
    const selection = zcodeSelection(home);
    const alias = selection
      ? `ZCode varsayılan modeli: ${selection.modelId} (${selection.providerId})`
      : 'ZCode varsayılan modeli (ZCode içinde seçilmeli)';
    add('zcode-default', alias, 'zai-plan');
  } else if (adapter === 'qwen') {
    const cfg = readJsonSafe(path.join(home, '.qwen', 'settings.json'));
    const selectedName = cfg.model?.name;
    const selectedBase = cfg.model?.baseUrl;
    if (typeof selectedName === 'string' && selectedName.trim()) {
      add(selectedName.trim(), `${selectedName.trim()} (Varsayılan)`, 'qwen-plan', [], ['text', 'read']);
    }
    const providers = cfg.modelProviders && typeof cfg.modelProviders === 'object' ? cfg.modelProviders : {};
    for (const rows of Object.values(providers)) {
      if (!Array.isArray(rows)) continue;
      for (const m of rows) {
        if (!m || typeof m.id !== 'string') continue;
        if (selectedBase && m.baseUrl && m.baseUrl !== selectedBase) continue;
        add(m.id, m.name || m.id, 'qwen-plan', [], ['text', 'read']);
      }
    }
    if (!models.length) add('qwen3-coder-plus', 'Qwen3 Coder Plus', 'qwen-plan', [], ['text', 'read']);
  } else if (adapter === 'opencode') {
    const cfg = readJsonSafe(path.join(home, '.config', 'opencode', 'opencode.json'));
    const providers = cfg.provider && typeof cfg.provider === 'object' ? cfg.provider : {};
    for (const [provKey, provVal] of Object.entries(providers)) {
      if (!provVal || typeof provVal !== 'object') continue;
      const provModels = provVal.models && typeof provVal.models === 'object' ? provVal.models : {};
      for (const [mKey, mVal] of Object.entries(provModels)) {
        const fullId = `${provKey}/${mKey}`;
        const isFree = /:free$|-free$/i.test(fullId);
        add(fullId, mVal?.name || fullId, isFree ? 'free' : provKey, [], ['text', 'read', 'write'], isFree);
      }
    }
    add('opencode/beam-free', 'Beam Free (Ücretsiz)', 'free', [], ['text', 'read', 'write'], true);
  } else if (adapter === 'codex') {
    const directCache = path.join(home, 'models_cache.json');
    const cache = readJsonSafe(existsSync(directCache) ? directCache : path.join(home, '.codex', 'models_cache.json'));
    if (Array.isArray(cache.models)) {
      for (const row of cache.models) {
        if (row && typeof row.slug === 'string' && row.visibility !== 'hide') {
          const efforts = Array.isArray(row.supported_reasoning_levels)
            ? row.supported_reasoning_levels.map(x => x.effort || x).filter(e => typeof e === 'string')
            : ['low', 'medium', 'high'];
          add(row.slug, row.display_name || row.slug, 'codex', efforts);
        }
      }
    }
  } else if (adapter === 'claude') {
    const directSettings = path.join(home, 'settings.json');
    const cfg = readJsonSafe(existsSync(directSettings) ? directSettings : path.join(home, '.claude', 'settings.json'));
    const envModel = cfg.env?.ANTHROPIC_MODEL || cfg.model;
    if (typeof envModel === 'string' && envModel.trim()) add(envModel.trim(), `${envModel.trim()} (Ayarlı)`, 'claude', ['low', 'medium', 'high']);
    for (const family of ['OPUS', 'SONNET', 'HAIKU']) {
      const pinned = cfg.env?.[`ANTHROPIC_DEFAULT_${family}_MODEL`];
      if (typeof pinned === 'string' && pinned.trim()) add(pinned.trim(), pinned.trim(), 'claude', ['low', 'medium', 'high']);
    }
    add('sonnet', 'Claude Sonnet', 'claude', ['low', 'medium', 'high']);
    add('opus', 'Claude Opus', 'claude', ['low', 'medium', 'high']);
    add('haiku', 'Claude Haiku', 'claude', ['low', 'medium', 'high']);
  } else if (adapter === 'mcode') {
    try {
      const yaml = readFileSync(path.join(home, '.minimax', 'config.yaml'), 'utf8');
      const m = /^defaultModel:\s*([^\r\n]+)/m.exec(yaml);
      if (m?.[1]?.trim()) add(m[1].trim(), `${m[1].trim()} (MiniMax Code)`, 'minimax', [], ['text', 'write']);
    } catch {}
    add('minimax/MiniMax-M3', 'MiniMax-M3 (MiniMax Code)', 'minimax', [], ['text', 'write']);
    add('minimax/MiniMax-M2.7', 'MiniMax-M2.7 (MiniMax Code)', 'minimax', [], ['text', 'write']);
  } else if (adapter === 'mmx') {
    add('MiniMax-M2.7', 'MiniMax-M2.7', 'minimax', [], ['text']);
  } else if (adapter === 'kimi') {
    try {
      const toml = readFileSync(path.join(home, '.kimi-code', 'config.toml'), 'utf8');
      const m = /^default_model\s*=\s*"([^"\r\n]+)"/m.exec(toml);
      if (m?.[1]?.trim()) add(m[1].trim(), `${m[1].trim()} (Kimi Code)`, 'kimi');
    } catch {}
    if (!models.length) add('kimi-code/k3-256k', 'Kimi K3 256k', 'kimi');
  } else if (adapter === 'mimo') {
    // Only the native catalog knows which Xiaomi provider/model IDs are configured.
  } else if (adapter === 'agy') {
    // The live `models` subcommand is authoritative; never invent a local fallback.
  } else if (adapter === 'omniroute') {
    add('default', 'OmniRoute Varsayılan', 'omniroute', ['low', 'medium', 'high']);
  } else if (adapter === 'lmstudio' || adapter === 'ollama') {
    // Installed CLI alone does not prove that a local model exists; read the live catalog on refresh.
  } else if (adapter === 'hermes' || adapter === 'aider' || adapter === 'kilocode') {
    add('default', `${adapter} Varsayılan`, adapter, [], ['text', 'read']);
  }
  return models.slice(0, MAX_ROUTE_MODELS);
}

// Yeni çekilen model listesini mevcut rotanın modellerine uygular: yeni model ekler, mevcut
// modelin gösterilen adını (ör. ZCode varsayılan modeli) ve effort listesini tazeler.
// Kullanıcının sahiplendiği alanlar (enabled, memberships, order, group) korunur.
export function applyDiscoveredModels(route, discoveredModels = [], adapter = route?.adapter) {
  let added = 0;
  let refreshed = 0;
  for (const model of discoveredModels) {
    if (!model?.id) continue;
    if (adapter === 'claude' && ['opus', 'sonnet', 'haiku'].includes(model.id) && route.models.some(existing => existing.id.startsWith(`claude-${model.id}-`))) continue;
    const existing = route.models.find(item => item.id === model.id);
    if (!existing) {
      if (route.models.length < MAX_ROUTE_MODELS) {
        const { free, ...cleanModel } = model;
        route.models.push({ ...cleanModel, ...(free === true ? { billing: 'free' } : {}) });
        added++;
      }
      continue;
    }
    if (typeof model.alias === 'string' && model.alias && model.alias !== existing.alias) {
      existing.alias = model.alias;
      refreshed++;
    }
    if (Array.isArray(model.efforts) && model.efforts.length && (existing.efforts || []).join('|') !== model.efforts.join('|')) {
      existing.efforts = [...model.efforts];
      refreshed++;
    }
  }
  if (['lmstudio', 'ollama'].includes(adapter)) {
    route.models = route.models.filter(model => model.id !== 'default' || model.memberships?.length || ['high', 'medium', 'low'].includes(model.group));
  }
  return { added, refreshed };
}

// Tarama yalnızca kullanıcının eklediği bağlantıları tazeler: yeni bağlantı otomatik kurulmaz,
// böylece silinen bir abonelik (ör. Hermes, Kimi) taramadan sonra geri gelmez. Bağlantı ekleme
// yalnızca paneldeki "Kurulu CLI bağlantısı ekle" akışı ile olur.
export function importDiscoveredRoutes(config, directory = dataDirectory()) {
  const cloned = structuredClone(config);
  const discovered = discover().filter(cli => cli.status === 'installed' && cli.executable);
  let addedModels = 0;
  let refreshedModels = 0;
  for (const cli of discovered) {
    for (const route of cloned.routes.filter(r => r.adapter === cli.adapter && !r.api)) {
      const routeHome = route.profile
        ? (route.adapter === 'codex' || route.adapter === 'claude' ? profileDirectory(route, directory) : profileHome(route, directory))
        : null;
      const profileModels = routeHome ? localModelsFor(cli.adapter, routeHome) : [];
      const models = profileModels.length ? profileModels : (cli.discoveredModels || []);
      const result = applyDiscoveredModels(route, models, cli.adapter);
      addedModels += result.added;
      refreshedModels += result.refreshed;
    }
  }
  return { config: cloned, addedRoutes: 0, addedModels, refreshedModels, discoveredCount: discovered.length };
}

export function discover() {
  return adapterSpecs.map(spec => {
    const executable = findExecutableForSpec(spec);
    const discoveredModels = executable ? localModelsFor(spec.adapter) : [];
    let defaultBilling = spec.defaultBilling;
    if (spec.adapter === 'claude' && executable) {
      const cfg = readJsonSafe(path.join(homedir(), '.claude', 'settings.json'));
      const base = cfg.env?.ANTHROPIC_BASE_URL;
      if (base && !/^https:\/\/api\.anthropic\.com\/?$/i.test(base)) defaultBilling = 'token_plan';
    }
    return {
      adapter: spec.adapter,
      label: spec.label,
      executable,
      status: executable ? 'installed' : 'not_found',
      auth: 'unknown',
      quota: 'unknown',
      defaultBilling,
      loginCommand: spec.loginCommand,
      discoveredModels,
    };
  });
}

function resolveWindowsCodexNative(executable) {
  if (process.platform !== 'win32' || !/[\\/]codex\.js$/i.test(executable)) return null;
  const archPkg = process.arch === 'arm64' ? 'codex-win32-arm64' : 'codex-win32-x64';
  const triple = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  const root = path.resolve(path.dirname(executable), '..');
  const candidates = [
    path.join(root, 'node_modules', '@openai', archPkg, 'vendor', triple, 'bin', 'codex.exe'),
    path.join(root, 'vendor', triple, 'bin', 'codex.exe'),
  ];
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    } catch { /* fallback to JS entrypoint */ }
  }
  return null;
}

export function executableArgv(executable) {
  if (!path.isAbsolute(executable) || !existsSync(executable) || !statSync(executable).isFile()) throw new PoolError('EXECUTABLE_MISSING', 'CLI dosyasını yeniden seçin.');
  if (/\.(?:cmd|bat|ps1)$/i.test(executable)) throw new PoolError('SHELL_SHIM_DENIED', 'Shell kısayolu yerine gerçek .exe veya JavaScript CLI giriş dosyasını seçin.');
  const nativeCodex = resolveWindowsCodexNative(executable);
  if (nativeCodex) return [nativeCodex];
  if (process.platform !== 'win32') accessSync(executable, /\.[cm]?js$/i.test(executable) ? constants.R_OK : constants.X_OK);
  return /\.[cm]?js$/i.test(executable) ? [process.execPath, executable] : [executable];
}

// A WSL route runs the Linux CLI through wsl.exe --exec (no shell) with the
// account's own HOME; native routes run the Windows executable directly.
export function commandArgv(route) {
  if (route.runtime === 'wsl' && !route.api) return [...wslPrefix(route), route.executable];
  return executableArgv(route.executable);
}

export function routeCommand(route, directory = dataDirectory()) {
  return { argv: commandArgv(route), env: profileEnvironment(route, directory) };
}

export function opencodeModelId(route, modelId) {
  if (!route.api) return modelId;
  const providerId = `pool_${route.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  const rawId = modelId.includes('/') ? modelId.slice(modelId.indexOf('/') + 1) : modelId;
  return `${providerId}/${rawId}`;
}

function observesFreeOpenCodeErrors(route, model) {
  const billing = model.billing ?? route.billing;
  return route.adapter === 'opencode' && !route.api && !route.argsTemplate?.length
    && isFreeOpenCodeModel(model.id, billing);
}

function freeOpenCodeFailure(line, modelId, freeModels = [modelId]) {
  if (!line.startsWith('timestamp=') || !line.includes(' level=ERROR ') || !line.includes(' message="stream error" ')) return null;
  const host = /(?:^|\s)providerID=([^\s]+)\s+modelID=([^\s]+)/.exec(line);
  if (host?.[1] !== 'opencode' || `opencode/${host[2]}` !== modelId || !/(?:^|\s)small=false(?:\s|$)/.test(line)) return null;
  const error = /(?:^|\s)error\.error="AI_APICallError:\s*([^"\n]+)/.exec(line)?.[1];
  if (!error) return null;
  const definite = /^Free usage (?:limit reached|exceeded)\b/i.test(error);
  if (definite || /^Rate limit exceeded\. Please try again later\b/i.test(error)) {
    return { error: 'QUOTA_EXHAUSTED', detail: 'OpenCode ücretsiz kullanım sınırına ulaşıldığını bildirdi.', cooldown: opencodeFreeCooldown(freeModels, { definite }) };
  }
  if (/^(?:Upstream request failed:\s*)?Model is unavailable\b/i.test(error)) {
    return { error: 'MODEL_UNAVAILABLE', detail: 'Seçilen ücretsiz model şu anda OpenCode tarafından sunulmuyor.' };
  }
  return null;
}

function opencodePermission(taskKind = 'read', taskMode = null) {
  if (taskKind === 'write') {
    return taskMode === 'execute'
      ? { question: 'deny', external_directory: 'deny' }
      : { bash: 'deny', question: 'deny', external_directory: 'deny' };
  }
  // Never send `{"*": "deny"}` for `text` tasks: OpenCode's server treats wildcard tool-stripping
  // on free models as headless abuse and rejects requests with "Free usage limit reached".
  // Explicit denial of shell/edit/write/patch/network/question/external_directory stays strictly read-only.
  return { bash: 'deny', edit: 'deny', write: 'deny', patch: 'deny', apply_patch: 'deny', webfetch: 'deny', websearch: 'deny', question: 'deny', external_directory: 'deny' };
}

export function routeEnvironment(route, directory = dataDirectory(), taskKind = 'read', taskMode = null) {
  const extra = {};
  if (route.api) {
    const secret = route.api.secretRef ? loadSecret(directory, route.api.secretRef) : null;
    if (route.api.protocol === 'anthropic') {
      extra.ANTHROPIC_BASE_URL = route.api.baseUrl;
      if (secret) extra.ANTHROPIC_AUTH_TOKEN = secret;
    } else if (route.api.protocol === 'openai') {
      const providerId = `pool_${route.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
      const models = Object.fromEntries((route.models || []).map(m => {
        const rawId = m.id.includes('/') ? m.id.slice(m.id.indexOf('/') + 1) : m.id;
        return [rawId, { name: m.alias || rawId, tool_call: true }];
      }));
      const permission = opencodePermission(taskKind, taskMode);
      extra.OPENCODE_CONFIG_CONTENT = JSON.stringify({
        permission,
        provider: {
          [providerId]: {
            npm: '@ai-sdk/openai-compatible',
            options: { baseURL: route.api.baseUrl, ...(secret ? { apiKey: secret } : {}) },
            models,
          },
        },
      });
    }
  } else if (route.adapter === 'zcode') {
    const home = profileHome(route, directory);
    Object.assign(extra, zcodeEnvironment(route.executable, home));
    if (['token_plan', 'subscription'].includes(route.billing)) extra.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE = zcodePlanFile(directory, zcodeSelection(home));
  } else if (route.adapter === 'opencode' || route.adapter === 'mimo') {
    const permission = opencodePermission(taskKind, taskMode);
    extra.OPENCODE_CONFIG_CONTENT = JSON.stringify({ permission });
  }
  return extra;
}

// A claude.ai subscription route skips user settings so an env redirect there cannot reroute or bill it elsewhere.
export function claudeSettingSources(route) {
  return route.api ? ['--setting-sources', 'user'] : route.billing === 'subscription' ? ['--setting-sources', 'project,local'] : [];
}

// ZCode 0.17 locates its bundled provider catalog relative to the desktop install; headless runs need it explicitly.
export function zcodeEnvironment(executable, home = homedir()) {
  const bundled = path.resolve(path.dirname(executable), '..', 'config', 'provider', 'zcode-builtin.json');
  return existsSync(bundled) ? { ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: bundled, ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: path.join(home, '.zcode', 'v2', 'provider_config.json') } : {};
}

// Pool's own stdio MCP server for director runs. The task token travels in the
// environment (inherited or forwarded), never in argv.
const poolBin = fileURLToPath(new URL('../bin/pool.js', import.meta.url));
export function poolMcpServer(context) {
  return { command: process.execPath, args: [poolBin, 'stdio'], env: { CLI_AGENT_POOL_HOME: context.directory } };
}
// Claude permission rules use //absolute paths; Windows drives become /c/...
export function claudeReadRule(directory) {
  const posix = directory.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`);
  return `Read(/${posix}/**)`;
}
const tomlInline = values => `{${Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(',')}}`;
export function codexDirectorArguments(route, context) {
  const server = poolMcpServer(context);
  return ['-c', `mcp_servers.cli-agent-pool.command=${JSON.stringify(server.command)}`,
    '-c', `mcp_servers.cli-agent-pool.args=${JSON.stringify(server.args)}`,
    '-c', `mcp_servers.cli-agent-pool.env=${tomlInline(server.env)}`,
    '-c', 'mcp_servers.cli-agent-pool.env_vars=["CLI_AGENT_POOL_TASK_TOKEN"]',
    ...(route.sandboxNetwork ? ['-c', 'sandbox_workspace_write.network_access=true'] : [])];
}

// Git transport pointers (not credentials) a director needs for push.
const gitTransportNames = ['SSH_AUTH_SOCK', 'GIT_SSH', 'GIT_SSH_COMMAND', 'GIT_ASKPASS'];
export function directorEnvironment(context) {
  const env = { CLI_AGENT_POOL_HOME: context.directory, CLI_AGENT_POOL_TASK_ID: context.taskId || '', CLI_AGENT_POOL_TASK_TOKEN: context.token || '', ...(context.secretEnv || {}) };
  for (const name of gitTransportNames) if (process.env[name]) env[name] = process.env[name];
  return env;
}

// Tool-call events (not user/system/init/result) that carry the probe markers.
export function watchEvent(context, event) {
  const watch = context?.watch;
  if (!watch) return;
  // Inspect structured native tool inputs only. Assistant prose, echoed user
  // prompts, command output and tool-result text are not invocation evidence.
  const calls = [];
  if (event.type === 'assistant' && Array.isArray(event.message?.content)) {
    for (const block of event.message.content) if (block.type === 'tool_use') calls.push({ name: block.name, input: block.input });
  } else if (['item.started', 'item.updated', 'item.completed'].includes(event.type) && event.item?.type === 'command_execution') {
    calls.push({ name: 'Bash', input: { command: event.item.command } });
  } else if (event.event === 'step_update' && event.step_update?.state !== 'ERROR') {
    const step = event.step_update;
    const tool = step.tool_info;
    if (tool || step.step_type === 'tool') calls.push({ name: tool?.name || step.tool_name, input: tool?.input || tool?.arguments || tool?.parameters || step.tool_input });
  }
  const strings = (value, depth = 0) => {
    if (typeof value === 'string') return [value];
    if (!value || typeof value !== 'object' || depth > 5) return [];
    return Object.values(value).slice(0, 100).flatMap(item => strings(item, depth + 1));
  };
  const normalized = value => { const result = value.replace(/\\/g, '/'); return process.platform === 'win32' ? result.toLowerCase() : result; };
  for (const call of calls) {
    const name = String(call.name || '').replace(/_/g, '').toLowerCase();
    const inputs = strings(call.input);
    if (['bash', 'runcommand', 'runterminalcmd'].includes(name)) {
      const text = inputs.join('\n');
      if (!text.includes(watch.scope)) continue;
      const seen = watch.markers.filter(marker => text.includes(marker));
      if (seen.length && watch.events.length < 200) watch.events.push(seen);
    } else if (['read', 'readfile', 'viewfile'].includes(name)) {
      for (const read of watch.reads || []) if (read.target && inputs.some(value => normalized(value) === normalized(read.target.file))) read.nativeRead = true;
    }
  }
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
function sanitizeSessionId(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!SESSION_ID_PATTERN.test(trimmed)) throw new PoolError('INVALID_REQUEST', 'sessionId geçersiz karakter veya önek içeriyor.');
  return trimmed;
}

export function buildArguments(route, model, task, context = null) {
  const directorRun = context?.profile === 'director';
  const argv = commandArgv(route);
  const rawEffort = task.effort;
  const effort = rawEffort && rawEffort !== 'default'
    ? rawEffort
    : (route.adapter === 'agy' && model.variants?.[rawEffort] ? rawEffort : undefined);
  const keepSession = Boolean(task.persistSession || task.sessionId);
  const sessionId = sanitizeSessionId(task.sessionId);
  if (Array.isArray(route.argsTemplate) && route.argsTemplate.length > 0) {
    const values = { model: model.id, effort: effort || '', workspace: task.workspace, prompt: task.prompt, kind: task.kind };
    // No effort chosen: drop the effort token (and its `-c`/flag lead-in) instead of sending a bogus "default".
    const tokens = [];
    for (const token of route.argsTemplate) {
      if (!effort && token.includes('{effort}')) {
        if (tokens.length && /^-{1,2}[A-Za-z-]+$/.test(tokens[tokens.length - 1]) && !/^--?(?:sandbox|model|m|C)$/.test(tokens[tokens.length - 1])) tokens.pop();
        continue;
      }
      tokens.push(token);
    }
    const built = tokens.map(token => token.replace(/\{(model|effort|workspace|prompt|kind)\}/g, (_, k) => String(values[k] ?? '')));
    return [...argv, ...built];
  }
  if (route.adapter === 'codex') {
    if (sessionId) return [...argv, '-a', 'never', ...(task.mode === 'execute' ? ['--search'] : []), 'exec', 'resume', '--ignore-user-config', '--skip-git-repo-check', '--json', '-c', `sandbox_mode=${JSON.stringify(task.kind === 'write' ? 'workspace-write' : 'read-only')}`, ...(process.platform === 'win32' ? ['-c', 'windows.sandbox="elevated"'] : []), ...(route.profile ? ['-c', 'cli_auth_credentials_store="file"'] : []), '-c', 'model_provider="openai"', ...(directorRun ? codexDirectorArguments(route, context) : []), '-m', model.id, ...(effort ? ['-c', `model_reasoning_effort=${JSON.stringify(effort)}`] : []), '--', sessionId, '-'];
    return [...argv, '-a', 'never', ...(task.mode === 'execute' ? ['--search'] : []), 'exec', '--ignore-user-config', ...(keepSession ? [] : ['--ephemeral']), '--skip-git-repo-check', '--json', '--sandbox', task.kind === 'write' ? 'workspace-write' : 'read-only', '-C', task.workspace, ...(process.platform === 'win32' ? ['-c', 'windows.sandbox="elevated"'] : []), ...(route.profile ? ['-c', 'cli_auth_credentials_store="file"'] : []), '-c', 'model_provider="openai"', ...(directorRun ? codexDirectorArguments(route, context) : []), '-m', model.id, ...(effort ? ['-c', `model_reasoning_effort=${JSON.stringify(effort)}`] : []), '-'];
  }
  if (route.adapter === 'claude') return [...argv, '-p', '--output-format', 'stream-json', '--verbose', ...(keepSession ? [] : ['--no-session-persistence']), ...(sessionId ? ['--resume', sessionId] : []), '--permission-mode', task.kind === 'write' ? 'acceptEdits' : 'dontAsk', '--permission-prompts', 'none', '--strict-mcp-config', '--mcp-config', directorRun ? JSON.stringify({ mcpServers: { 'cli-agent-pool': poolMcpServer(context) } }) : '{"mcpServers":{}}', '--disable-slash-commands', ...claudeSettingSources(route), '--tools', task.kind === 'text' ? '' : task.kind === 'read' ? 'Read,Glob,Grep' : task.mode === 'execute' ? 'default' : 'Read,Glob,Grep,Edit,Write', ...(directorRun && context.readPaths?.length ? ['--allowedTools', ...context.readPaths.map(claudeReadRule)] : []), '--model', model.id, ...(effort ? ['--effort', effort] : [])];
  if (route.adapter === 'opencode' || route.adapter === 'mimo') return [...argv, 'run', '--format', 'json', '--pure',
    ...(observesFreeOpenCodeErrors(route, model, task) ? ['--print-logs', '--log-level', 'ERROR'] : []),
    ...(sessionId ? ['--session', sessionId] : route.adapter === 'opencode' ? ['--title', 'CLI Agent Pool'] : []), '-m', opencodeModelId(route, model.id), '--agent', task.kind === 'write' ? 'build' : 'plan', ...(effort ? ['--variant', effort] : [])];
  // ZCode -p has no model flag: it runs the default model selected in ZCode itself.
  if (route.adapter === 'zcode') {
    if (model.id !== 'zcode-default') throw new PoolError('MODEL_UNAVAILABLE', 'ZCode headless yalnızca ZCode içinde seçilen varsayılan modeli çalıştırır. GLM/free sağlayıcısını ZCode içinde seçin; Pool modeli zcode-default olmalı.');
    const safePrompt = typeof task.prompt === 'string' && task.prompt.startsWith('-') ? ` ${task.prompt}` : task.prompt;
    return [...argv, '--cwd', task.workspace, '--mode', task.kind === 'write' ? 'edit' : 'plan', ...(sessionId ? ['--resume', sessionId] : []), ...(task.mode === 'execute' ? [] : ['--disallowed-tools', task.kind === 'write' ? 'Bash' : 'Bash,Edit,Write']), '--json', '--no-color', '-p', safePrompt];
  }
  if (route.adapter === 'mcode') {
    if (task.kind === 'read') throw new PoolError('UNSUPPORTED_TASK_KIND', 'MiniMax Code standard modu dosya araçları sunar; smart salt okunur sınırı sağlamaz. Dosya görevleri write, araçsız yanıtlar text kullanmalı.');
    return [...argv, 'exec', '--input', '-', '--cwd', task.workspace, ...(sessionId ? ['--session', sessionId] : []), '--model', model.id, '--prompt-mode', 'coding', '--permission', task.kind === 'write' ? 'full' : 'smart', '--mode', task.kind === 'write' ? 'standard' : 'lightweight', '--output-format', 'stream-json', ...(effort ? ['--effort', effort] : [])];
  }
  if (route.adapter === 'kimi') {
    const safePrompt = typeof task.prompt === 'string' && task.prompt.startsWith('-') ? ` ${task.prompt}` : task.prompt;
    return [...argv, '-m', model.id, '--output-format', 'stream-json', ...(task.kind === 'write' && task.mode === 'execute' ? ['--auto'] : []), '-p', safePrompt];
  }
  if (route.adapter === 'agy') {
    const selectedEffort = effort || model.defaultEffort || Object.keys(model.variants || {})[0];
    if (model.variants && !model.variants[selectedEffort]) throw new PoolError('INVALID_EFFORT', 'Bu model için desteklenen bir efor seçin.');
    const promptArg = route.promptStdin === false ? [`--print=${task.prompt}`] : ['--input-format', 'stream-json'];
    const modeArgs = task.kind === 'write' ? ['--mode', 'accept-edits'] : task.kind === 'text' ? ['--disable-slash-commands', '--settings', '{"agentMode":"plan"}'] : ['--mode', 'plan'];
    const agyDir = context?.directory || dataDirectory();
    const project = route.runtime === 'wsl'
      ? agyProjectArguments(task.workspace, wslWindowsPath(route, wslProfileHome(route)), wslUriToWindows)
      : (route.profile ? agyProjectArguments(task.workspace, profileHome(route, agyDir)) : agyProjectArguments(task.workspace));
    return [...argv, ...project, ...(sessionId ? ['--conversation', sessionId] : []), '--output-format', 'stream-json', ...promptArg, '--print-timeout', '0', ...modeArgs, ...(task.mode === 'execute' ? ['--json-schema', JSON.stringify(executionReportJsonSchema)] : []), '--model', model.variants?.[selectedEffort] || model.id, ...(selectedEffort ? ['--effort', selectedEffort] : [])];
  }
  if (route.adapter === 'omniroute') return [...argv, 'chat', '--stdin', '--no-history', '-m', model.id, ...(effort ? ['--reasoning-effort', effort] : [])];
  if (route.adapter === 'mmx') return [...argv, 'text', 'chat', '--model', model.id, '--messages-file', '-', '--output', 'json'];
  if (route.adapter === 'qwen') {
    return [...argv, '--model', model.id, ...(sessionId ? ['--resume', sessionId] : []), '--output-format', 'stream-json', '--approval-mode', task.kind === 'write' ? 'auto-edit' : 'plan', ...(task.kind === 'text' ? ['--max-tool-calls', '0'] : [])];
  }
  if (route.adapter === 'qoder') {
    const tools = task.kind === 'text' ? '' : task.kind === 'read' ? 'Read,Glob,Grep' : task.mode === 'execute' ? 'default' : 'Read,Glob,Grep,Edit,Write';
    const grants = task.kind === 'text' ? [] : ['--allowed-tools', task.kind === 'read' ? 'Read,Glob,Grep' : task.mode === 'execute' ? 'Read,Glob,Grep,Edit,Write,Bash' : 'Read,Glob,Grep,Edit,Write'];
    return [...argv, '--cwd', task.workspace, '--tools', tools, ...grants, '-p', '--model', model.id, '--output-format', 'stream-json', ...(keepSession ? [] : ['--no-session-persistence']), ...(sessionId ? ['--resume', sessionId] : []), '--max-model-request-retries', '0', '--permission-mode', task.kind === 'write' ? 'accept_edits' : 'dont_ask', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', ...(effort ? ['--reasoning-effort', effort] : [])];
  }
  if (route.adapter === 'ollama') return [...argv, 'run', model.id];
  if (route.adapter === 'aider') return [...argv, '--model', model.id, ...(task.kind === 'write' ? [] : ['--chat-mode', 'ask']), '--no-auto-commits', '--message', task.prompt];
  throw new PoolError('UNSUPPORTED_ADAPTER', 'Bu CLI için çalıştırma şablonu (argsTemplate) tanımlanmalı.');
}

export async function checkAuth(route, cwd, python, directory = dataDirectory(), model = null) {
  if (!activeBillings.has(route.billing)) throw new PoolError('BILLING_UNCONFIRMED', 'Ödeme türü yerel ayarlarda doğrulanmalı.');
  const { argv, env } = routeCommand(route, directory);
  if (route.api) {
    if (route.api.secretRef && !hasSecret(directory, route.api.secretRef)) {
      throw new PoolError('SECRET_MISSING', `API bağlantısı (${route.id}) için anahtar kaydedilmemiş. Yönetim ekranından API anahtarını girin.`);
    }
    return;
  }
  if (route.adapter === 'codex') {
    const result = await capture([...argv, ...(route.profile ? ['-c', 'cli_auth_credentials_store="file"'] : []), 'login', 'status'], cwd, python, env);
    if (result.code !== 0 || !/Logged in using ChatGPT/i.test(result.output + result.stderr)) throw new PoolError('AUTH_REQUIRED', `Codex CLI içinde hesabınızla giriş yapın (${route.profile ? `${route.id} bağlantısının Giriş yap düğmesi` : loginCommands.codex}).`);
  } else if (route.adapter === 'qoder') {
    const result = await capture([...argv, 'status', '-o', 'json'], cwd, python, env);
    let status;
    try { status = JSON.parse(result.output); } catch { /* Native status must be verified. */ }
    if (result.code !== 0 || status?.logged_in !== true) throw new PoolError('AUTH_REQUIRED', 'Qoder CLI içinde qodercli login ile giriş yapın; masaüstü girişi CLI oturumu sayılmaz.');
  } else if (route.adapter === 'claude') {
    if (!route.trustedSettings) throw new PoolError('SETTINGS_NOT_TRUSTED', 'Claude yerel ayarları ve hook’ları incelenerek trustedSettings etkinleştirilmeli.');
    // Inspect the same settings scope the run uses; a user-level token would otherwise mask the claude.ai login.
    const result = await capture([...argv, ...claudeSettingSources(route), 'auth', 'status', '--json'], cwd, python, env);
    let status;
    try { status = JSON.parse(result.output); } catch { /* Fail closed on CLI protocol drift. */ }
    if (result.code !== 0 || !status?.loggedIn) throw new PoolError('AUTH_REQUIRED', `Claude Code içinde giriş yapın (${route.profile ? `${route.id} bağlantısının Giriş yap düğmesi` : loginCommands.claude}).`);
    // Subscription runs skip user settings (claudeSettingSources), so a user-level endpoint redirect cannot bill elsewhere.
    if (route.billing === 'subscription' && status.authMethod !== 'claude.ai') throw new PoolError('AUTH_REQUIRED', `Claude aboneliği için claude.ai hesabıyla giriş yapın (${loginCommands.claude}) veya bağlantı ödeme türünü token_plan / paid_api olarak seçin.`);
  } else if (route.adapter === 'qwen') {
    const status = await qwenLiveAuth(profileHome(route, directory), route.profile ? {} : process.env, model?.id, cwd);
    if (status.status === 'auth_required') throw new PoolError('AUTH_REQUIRED', status.note);
  } else if (route.adapter === 'opencode' || route.adapter === 'mimo' || route.adapter === 'lmstudio' || route.adapter === 'ollama') {
    if (route.billing !== 'free' && !route.trustedSettings) throw new PoolError('SETTINGS_NOT_TRUSTED', 'Yerel CLI ayarları incelenerek trustedSettings etkinleştirilmeli.');
  } else if (route.adapter === 'agy') {
    if (!route.trustedSettings) throw new PoolError('SETTINGS_NOT_TRUSTED', 'Bu bağlantının abonelik/plan ve CLI ayarları yerel olarak doğrulanmalı.');
    const isWsl = route.runtime === 'wsl';
    const agyHome = profileHome(route, directory);
    const tokenFile = isWsl
      ? agyTokenFile(wslWindowsPath(route, wslProfileHome(route)))
      : (route.profile ? agyTokenFile(agyHome) : undefined);
    const tokenRes = await agyLogin(route, agyHome, { tokenFile, credentialStore: !route.profile && !isWsl, python }, cwd, directory);
    if (tokenRes.reason === 'auth_required') {
      throw new PoolError('AUTH_REQUIRED', `Antigravity (${route.id}) oturumu geçersiz veya süresi dolmuş; Ayarlar'dan yeniden giriş yapın.`);
    }
  } else {
    if (!route.trustedSettings) throw new PoolError('SETTINGS_NOT_TRUSTED', 'Bu bağlantının abonelik/plan ve CLI ayarları yerel olarak doğrulanmalı.');
    if (route.adapter === 'zcode') assertZcodePlanSelection(route, zcodeSelection(profileHome(route, directory)));
    if (route.adapter === 'mmx') {
      const snapshot = await quota(route, cwd, python, directory);
      if (snapshot.auth === 'missing') throw new PoolError('AUTH_REQUIRED', `mmx içinde giriş yapın (${loginCommands.mmx}).`);
      if (snapshot.subscription !== 'active') {
        throw new PoolError('SUBSCRIPTION_REQUIRED', 'mmx resmi CLI erişimi için etkin MiniMax Token Plan gerekir. Günlük MiniMax Credits bakiyesi MiniMax Code (mcode) hesabı üzerinden kullanılır.');
      }
    }
  }
}

// Only the CLI can renew a unified sign-in. Listing its models does so without using a model; "sign in" there is the real logout.
export async function agyLogin(route, home, options, cwd, directory, { readToken = antigravityToken, run = capture } = {}) {
  const first = await readToken(home, options);
  if (first.reason !== 'cli_refresh') return first;
  const command = routeCommand(route, directory);
  let result;
  try { result = await run([...command.argv, 'models'], cwd, options.python, command.env, route.runtime === 'wsl' ? 45_000 : 35_000); } catch { return first; }
  if (result.code !== 0 && /sign in|not logged in/i.test(`${result.output}${result.stderr}`)) return { ...first, reason: 'auth_required' };
  return readToken(home, options);
}
// True once the official CLI reports a login for this account profile. Used to
// add an account route only after its sign-in succeeded. Never returns identity.
export async function accountLoggedIn(route, cwd, python, directory = dataDirectory(), read = readJsonSafe) {
  if (route.adapter === 'agy') {
    const files = route.runtime === 'wsl'
      ? agyTokenNames.map(name => wslWindowsPath(route, `${wslProfileHome(route)}/.gemini/antigravity-cli/${name}`))
      : agyTokenFiles(profileHome(route, directory));
    return files.some(file => {
      const stored = read(file);
      const token = stored?.token || stored;
      return Boolean(token?.refresh_token || token?.access_token);
    });
  }
  const { argv, env } = routeCommand(route, directory);
  if (route.adapter === 'codex') {
    const result = await capture([...argv, ...(route.profile ? ['-c', 'cli_auth_credentials_store="file"'] : []), 'login', 'status'], cwd, python, env);
    return result.code === 0 && /Logged in using ChatGPT/i.test(result.output + result.stderr);
  }
  if (route.adapter === 'claude') {
    const result = await capture([...argv, ...claudeSettingSources(route), 'auth', 'status', '--json'], cwd, python, env);
    try { return result.code === 0 && JSON.parse(result.output).loggedIn === true; } catch { return false; }
  }
  if (route.adapter === 'qoder') {
    const result = await capture([...argv, 'status', '-o', 'json'], cwd, python, env);
    try { return result.code === 0 && JSON.parse(result.output).logged_in === true; } catch { return false; }
  }
  if (route.adapter === 'mmx') {
    const result = await capture([...argv, 'auth', 'status', '--output', 'json'], cwd, python, env);
    try { return result.code === 0 && Boolean(JSON.parse(result.output).method); } catch { return false; }
  }
  if (route.adapter === 'mimo') {
    const result = await capture([...argv, 'providers', 'list', '--pure'], cwd, python, env);
    return result.code === 0 && Number(/(\d+)\s+credentials?/i.exec(result.output)?.[1]) > 0;
  }
  // File-based logins: only presence is checked; values are never returned.
  const home = profileHome(route, directory);
  if (route.adapter === 'zcode') return existsSync(path.join(home, '.zcode', 'v2', 'credentials.json')) || zaiKeys(home).length > 0;
  if (route.adapter === 'mcode') return Boolean(read(path.join(home, '.minimax', 'local-runtime.auth.json')).auth?.accessToken);
  if (route.adapter === 'kimi') return kimiLoggedIn(home);
  if (route.adapter === 'qwen') return qwenAuthStatus(home, {}, undefined, home).auth === 'credentials_present';
  throw new PoolError('ACCOUNT_UNSUPPORTED', 'Bu CLI için hesap girişi doğrulanamıyor.');
}

export function classifyFailure(message) {
  if (/requires? usage credits|usage credits (?:are )?(?:required|exhausted)|no (?:remaining )?usage credits/i.test(message)) return 'CREDITS_REQUIRED';
  if (/current subscription does not have access|active subscription (?:is )?required|no resource package|(?:code|err|status)\D{0,10}1113\b/i.test(message)) return 'SUBSCRIPTION_REQUIRED';
  if (/only (?:available|usable|supported) (?:within|in official)|only use official|unsupported client|client.{0,40}not allowed/i.test(message)) return 'PROVIDER_RESTRICTION';
  if (/unauthorized|unauthenticated|not logged in|login required|failed to authenticate|oauth session expired|session expired|token expired|invalid_grant|refresh_token_expired|invalid.{0,20}(?:api.?key|token)|(?:http|status|code|error)\s*[:=]?\s*401\b/i.test(message)) return 'AUTH_REQUIRED';
  if (/rate.?limit|quota.{0,20}(?:exceeded|exhausted|limit|reached)|exceeded.{0,20}quota|resource_exhausted|insufficient_quota|usage_limit_reached|free usage limit reached|credit balance is too low|insufficient.{0,20}(?:credit|balance)|(?:http|status|code|error)\s*[:=]?\s*429\b/i.test(message)) return 'QUOTA_EXHAUSTED';
  if (/model.{0,30}(?:not found|unavailable|not exist|not supported)|unknown model|unrecognized[_ ]model|select a model/i.test(message)) return 'MODEL_UNAVAILABLE';
  if (/workspace.{0,20}trust|permission check failed|native permission denied|tool permission denied/i.test(message)) return 'PERMISSION_REQUIRED';
  if (/\b(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT_TIMEOUT)\b|fetch failed|socket hang up|tls handshake timeout|(?:dial|read|write) tcp\b|wsarecv|wsasend|i\/o timeout|connection reset by peer|broken pipe|network issue connecting to the server|network (?:is )?(?:unreachable|unavailable)|Post "https?:\/\/[^"]+": EOF/i.test(message)) return 'NETWORK_UNAVAILABLE';
  if (/overloaded_error|service_unavailable|temporarily unavailable|server is overloaded|(?:http|status|code)\s*[:=]?\s*(?:502|503|504|529)\b/i.test(message)) return 'PROVIDER_OVERLOADED';
  return 'CLI_FAILED';
}

export function antigravityEligibilityFailure(message) {
  const raw = String(message || '');
  if (!/eligibility check failed:\s*your current account is not eligible for antigravity|your current account is not eligible for antigravity\b/i.test(raw)) return null;
  const verificationUrl = extractGoogleVerificationUrl(raw);
  return {
    error: 'VERIFICATION_REQUIRED',
    ...(verificationUrl ? { verificationUrl } : {}),
    detail: 'Google bu Antigravity hesabı için hesap doğrulaması istiyor. Tarayıcıda doğrulamayı tamamlayın.',
  };
}

// `agy -p /usage --output-format json`: exit 0 with the usage report, or exit 1 with a JSON
// error such as the Google eligibility check (Verify your account ... accounts.google.com).
export function parseAgyUsageResult(result) {
  const stdout = typeof result?.output === 'string' ? result.output : '';
  const stderr = typeof result?.stderr === 'string' ? result.stderr : '';
  let report = null;
  try { report = JSON.parse(stdout); }
  catch {
    const fragment = stdout.match(/\{[\s\S]*\}/);
    if (fragment) { try { report = JSON.parse(fragment[0]); } catch { report = null; } }
  }
  const errorText = typeof report?.error === 'string' ? report.error : report?.error ? JSON.stringify(report.error) : '';
  const eligibility = antigravityEligibilityFailure(`${errorText}
${stdout}
${stderr}`);
  if (eligibility) {
    return { verificationRequired: true, ...(eligibility.verificationUrl ? { verificationUrl: eligibility.verificationUrl } : {}), note: eligibility.detail, windows: [] };
  }
  if (result?.code !== 0 || !report) return { verificationRequired: false, windows: [] };
  return { verificationRequired: false, windows: agyUsageWindows(report) };
}

export function parseQoderModels(output) {
  const lines = output.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.shift() !== 'MODEL' || !lines.length || lines.some(line => !/^[a-zA-Z0-9][a-zA-Z0-9_.:+/-]{0,99}$/.test(line))) {
    throw new PoolError(classifyFailure(output) === 'AUTH_REQUIRED' ? 'AUTH_REQUIRED' : 'DISCOVERY_FAILED', 'Qoder model kataloğu alınamadı; qodercli login ve --list-models çıktısını kontrol edin.');
  }
  return [...new Set(lines)].slice(0, MAX_ROUTE_MODELS).map(id => ({ id, name: id, efforts: [], free: false }));
}

const strictJsonlAdapters = new Set(['codex', 'claude', 'qoder', 'qwen', 'opencode', 'mimo', 'agy', 'mcode']);
const promptArgAdapters = new Set(['zcode', 'kimi', 'aider']);

function shortDurationLabel(seconds) {
  const secs = Math.max(0, Math.round(Number(seconds) || 0));
  if (secs >= 3600 && secs % 60 === 0) {
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    return mins ? `${hrs} sa ${mins} dk` : `${hrs} saat`;
  }
  if (secs >= 60) {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return rem ? `${mins} dk ${rem} sn` : `${mins} dk`;
  }
  return `${secs} sn`;
}

export function summarizeToolTarget(params) {
  if (!params || typeof params !== 'object') return '';
  const pick = (...keys) => {
    for (const key of keys) {
      const value = params[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
  };
  const cmd = pick('CommandLine', 'command', 'cmd');
  if (cmd) return cmd.replace(/\s+/g, ' ').slice(0, 96);
  const filePath = pick('Path', 'path', 'file_path', 'TargetFile', 'AbsolutePath', 'SearchPath', 'DirectoryPath', 'cwd');
  if (filePath) {
    const parts = filePath.replace(/\\/g, '/').split('/').filter(Boolean);
    return (parts.length > 2 ? parts.slice(-2).join('/') : filePath).slice(0, 96);
  }
  const query = pick('Query', 'query', 'Pattern', 'pattern', 'url', 'Url');
  if (query) return query.replace(/\s+/g, ' ').slice(0, 80);
  return '';
}

export function summarizeEventStep(adapter, event) {
  if (!event || typeof event !== 'object') return null;
  if (adapter === 'agy' && event.event === 'step_update') {
    const step = event.step_update;
    if (!step || typeof step !== 'object') return null;
    const idx = Number.isInteger(step.step_index) ? `#${step.step_index} ` : '';
    const toolName = step.tool_info?.name || step.tool_name || '';
    const params = step.tool_info?.parameters || step.tool_info?.input || step.tool_info?.arguments || step.tool_input;
    const target = summarizeToolTarget(params);
    if (step.state === 'ERROR') {
      const errMsg = String(step.tool_info?.error?.message || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const label = `${idx}${toolName || step.step_type || 'adım'} hatası${errMsg ? `: ${errMsg}` : ''}`;
      return { summary: redact(label).slice(0, 180), key: `agy:${step.step_index ?? ''}:err:${toolName}`, emit: true };
    }
    if (toolName) {
      const label = `${idx}${toolName}${target ? `: ${target}` : ''}`;
      const isStart = step.state === 'ACTIVE' || step.state === 'RUNNING' || step.state === 'DONE';
      return { summary: redact(label).slice(0, 180), key: `agy:${step.step_index ?? ''}:${toolName}`, emit: isStart };
    }
    if (step.step_type === 'thinking' || step.step_type === 'planner') {
      return { summary: `${idx}düşünüyor…`, key: `agy:${step.step_index ?? ''}:think`, emit: true };
    }
    if (step.step_type === 'agent_response') {
      return { summary: `${idx}yanıt hazırlanıyor…`, key: `agy:${step.step_index ?? ''}:resp`, emit: true };
    }
    return null;
  }
  if (adapter === 'codex' && (event.type === 'item.started' || event.type === 'item.completed') && event.item) {
    const item = event.item;
    if (item.type === 'command_execution' && item.command) {
      const cmd = String(item.command).replace(/\s+/g, ' ').trim().slice(0, 96);
      return { summary: redact(`Komut: ${cmd}`).slice(0, 180), key: `codex:${item.id || cmd}`, emit: event.type === 'item.started' };
    }
    if (item.type === 'file_change') {
      const target = Array.isArray(item.changes) && item.changes[0]?.path ? summarizeToolTarget({ path: item.changes[0].path }) : '';
      return { summary: redact(`Dosya düzenleme${target ? `: ${target}` : ''}`).slice(0, 180), key: `codex:${item.id || target}`, emit: true };
    }
    if (item.type === 'mcp_tool_call' && item.tool) {
      return { summary: redact(`Araç: ${item.tool}`).slice(0, 180), key: `codex:${item.id || item.tool}`, emit: event.type === 'item.started' };
    }
    if (item.type === 'reasoning') {
      return { summary: 'Düşünüyor…', key: `codex:${item.id || 'reasoning'}:think`, emit: true };
    }
    return null;
  }
  if ((adapter === 'claude' || adapter === 'qoder' || adapter === 'qwen') && event.type === 'assistant' && Array.isArray(event.message?.content)) {
    const toolBlock = event.message.content.find(block => block?.type === 'tool_use' && block.name);
    if (toolBlock) {
      const target = summarizeToolTarget(toolBlock.input);
      const label = `${toolBlock.name}${target ? `: ${target}` : ''}`;
      return { summary: redact(label).slice(0, 180), key: `${adapter}:${toolBlock.id || label}`, emit: true };
    }
    const thinkingBlock = event.message.content.find(block => block?.type === 'thinking');
    if (thinkingBlock) {
      return { summary: 'Düşünüyor…', key: `${adapter}:${event.message?.id || 'thinking'}:think`, emit: true };
    }
    return null;
  }
  if ((adapter === 'opencode' || adapter === 'mimo') && event.part?.type === 'tool' && event.part.tool) {
    const target = summarizeToolTarget(event.part.state?.input);
    const label = `${event.part.tool}${target ? `: ${target}` : ''}`;
    return { summary: redact(label).slice(0, 180), key: `${adapter}:${event.part.callID || label}`, emit: true };
  }
  if ((adapter === 'opencode' || adapter === 'mimo') && event.part?.type === 'reasoning') {
    return { summary: 'Düşünüyor…', key: `${adapter}:${event.part.id || 'reasoning'}:think`, emit: true };
  }
  return null;
}

export function formatStopReasonDetail(stopReason, { timeoutSeconds = 0, lastStepSummary = '', stderr = '' } = {}) {
  const stepNote = lastStepSummary ? ` Son aktif adım: ${lastStepSummary}` : '';
  if (stopReason === 'TIMEOUT') {
    const dur = timeoutSeconds ? shortDurationLabel(timeoutSeconds) : 'belirlenen süre';
    return redact(`Görev ${dur} zaman aşımına ulaştı.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'IDLE_TIMEOUT') {
    return redact(`Ajan uzun süre çıktı üretmediği için durduruldu.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'OUTPUT_LIMIT') {
    return redact(`CLI çıktı boyut sınırını aştı.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'CANCELLED') {
    return redact(`Görev iptal edildi.${stepNote}`).slice(0, 600);
  }
  if (stopReason === 'SPAWN_FAILED') {
    const err = String(stderr || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    return redact(`CLI süreci başlatılamadı.${err ? ` ${err}` : ''}`).slice(0, 600);
  }
  return redact(`${stopReason}.${stepNote}`).slice(0, 600);
}

export function extractSessionId(adapter, event) {
  if (!event || typeof event !== 'object') return '';
  let raw = '';
  if (adapter === 'agy') raw = event.init?.conversation_id || event.step_update?.conversation_id || event.result?.conversation_id || event.conversation_id || '';
  else if (adapter === 'codex') raw = event.thread_id || event.session_id || '';
  else if (adapter === 'opencode' || adapter === 'mimo') raw = event.sessionID || event.part?.sessionID || event.session_id || '';
  else if (adapter === 'mcode') raw = event.sessionId || event.session_id || event.result?.sessionId || '';
  else raw = event.session_id || event.sessionId || event.conversation_id || '';
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return trimmed && SESSION_ID_PATTERN.test(trimmed) ? trimmed : '';
}

export function cleanStderrDiagnostic(stderr) {
  const raw = String(stderr || '').trim();
  if (!raw) return '';
  // OpenCode structured logs place the real error before a long escaped Bun stack trace in `cause="..."`.
  const logErrors = [...raw.matchAll(/(?:^|\s)level=ERROR\b[^\r\n]*?\berror="((?:\\.|[^"\\])+)"/g)]
    .map(match => match[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (logErrors.length) return logErrors.at(-1);
  // Strip trailing JS/Bun stack frames (`at fn (file:line:col)`) when a real error precedes them.
  const withoutStack = raw.replace(/(?:\\n|\r?\n)\s*at\s+[^\r\n]+/g, '').trim();
  return withoutStack || raw;
}

export function execute(route, model, task, python, progress, directory = dataDirectory(), context = null) {
  task = { ...task, prompt: taskPrompt(task, context) };
  let answer = '';
  let previousStepAnswer = '';
  let rawLines = [];
  let productError = false;
  let sawResult = false;
  let sawJsonEvent = false;
  let lastStepSummary = '';
  let lastProgressKey = '';
  let reportedSessionId = '';
  let failureText = '';
  let permissionDenied = false;
  let permissionDetail = '';
  const argv = buildArguments(route, model, task, context ? { directory, ...context } : { directory });
  const extraEnv = { ...profileEnvironment(route, directory), ...routeEnvironment(route, directory, task.kind, task.mode), ...(context ? directorEnvironment(context) : {}), CLI_AGENT_POOL_WORKER: '1' };
  const usesStdin = route.promptStdin ?? !promptArgAdapters.has(route.adapter);
  const input = !usesStdin ? '' : route.adapter === 'mmx' ? JSON.stringify([{ role: 'user', content: task.prompt }]) : route.adapter === 'agy' ? `${JSON.stringify({ event: 'user', message: { content: task.prompt } })}\n` : task.prompt;
  const timeoutMs = Number(task.timeoutSeconds) > 0 ? task.timeoutSeconds * 1000 : 0;
  const defaultPostResultExitMs = task.kind === 'text' || task.mode === 'response' ? 2_500 : 15_000;
  const postResultExitMs = Number.isFinite(context?.postResultExitMs) ? context.postResultExitMs : defaultPostResultExitMs;
  let postResultTimer = null;
  let proc = null;
  const armPostResultExit = () => {
    if (postResultTimer || !(postResultExitMs > 0)) return;
    // Some CLIs print their final terminal JSON result event and then hang on exit
    // due to lingering MCP child handles or open keep-alive sockets. Give the CLI a
    // clean grace window to exit normally, then tear down its process tree.
    postResultTimer = setTimeout(() => {
      postResultTimer = null;
      proc?.cancel('RESULT_COMPLETE');
    }, postResultExitMs);
    postResultTimer.unref?.();
  };
  // Streamed results are parsed independently. Keep a bounded diagnostic tail,
  // rather than a second in-memory copy of every CLI event.
  const streamed = strictJsonlAdapters.has(route.adapter);
  let stderrLine = '';
  let nativeFailure = null;
  const onStderr = observesFreeOpenCodeErrors(route, model, task) ? chunk => {
    if (nativeFailure || sawResult) return;
    const lines = (stderrLine + chunk).split('\n');
    stderrLine = lines.pop().slice(-8192);
    for (const line of lines) {
      nativeFailure = freeOpenCodeFailure(line, model.id, [...new Set([model.id, ...(route.models || []).filter(item => observesFreeOpenCodeErrors(route, item)).map(item => item.id)])]);
      if (nativeFailure) {
        proc?.cancel(nativeFailure.error);
        return;
      }
    }
  } : undefined;
  proc = runProcess({ argv, cwd: task.workspace, input, extraEnv, python, timeoutMs, maxBytes: Infinity,
    retainBytes: streamed ? 2 * 1024 ** 2 : Infinity,
    onStderr,
    onLine(line) {
      if (!line.trim()) return;
      context?.onActivity?.();
      let event;
      try { event = JSON.parse(line); } catch {
        if (rawLines.length >= 50) rawLines.shift();
        rawLines.push(streamed ? line.slice(-8192) : line);
        return;
      }
      sawJsonEvent = true;
      const foundSessionId = extractSessionId(route.adapter, event);
      if (foundSessionId && foundSessionId !== reportedSessionId) {
        reportedSessionId = foundSessionId;
        progress(`session:${foundSessionId}`);
      }
      watchEvent(context, event);
      const stepInfo = summarizeEventStep(route.adapter, event);
      if (stepInfo) {
        lastStepSummary = stepInfo.summary;
        if (stepInfo.emit && stepInfo.key !== lastProgressKey) {
          lastProgressKey = stepInfo.key;
          progress(stepInfo.summary);
        }
      }
      if (route.adapter === 'agy' && event.event) {
        if (event.event === 'init') {
          progress('started');
          const model = event.init?.model;
          if (typeof model === 'string' && model.length <= 100 && !/[\u0000-\u001f]/.test(model)) progress('model:' + model);
        } else if (event.event === 'step_update') {
          const step = event.step_update;
          const message = step?.tool_info?.error?.message;
          if (step?.state === 'ERROR' && /permission check failed|permission denied|user.configured deny rule|user denied permission/i.test(message || '')) {
            permissionDenied = true;
            permissionDetail = redact(`${step.tool_info?.name || step.tool_name || 'native tool'}: ${message}`).slice(0, 600);
          }
        } else if (event.event === 'error') {
          productError = true;
          failureText = JSON.stringify(event.error || event.message || event);
          nativeFailure ??= antigravityEligibilityFailure(failureText);
          if (nativeFailure) proc?.cancel(nativeFailure.error);
        } else if (event.event === 'result') {
          const result = event.result;
          if (Array.isArray(result?.denied_actions) && result.denied_actions.length) {
            permissionDenied = true;
            permissionDetail ||= redact(`Native permission denied: ${result.denied_actions.slice(0, 5).map(action => action.display_name || action.action || 'native tool').join(', ')}. Review the CLI permission settings for this workspace.`).slice(0, 600);
          }
          sawResult = true;
          answer = typeof result?.response === 'string' ? result.response : '';
          productError ||= result?.status !== 'SUCCESS';
          if (productError) failureText = JSON.stringify(result?.error || result?.status || '');
          armPostResultExit();
        }
        return;
      }
      if (event.error || event.is_error || event.type === 'error') failureText = JSON.stringify(event.error || event.errors || event.message || event.result || '');
      if (route.adapter === 'codex') {
        if (event.type === 'item.completed' && event.item?.type === 'agent_message') answer = event.item.text || '';
        if (event.type === 'turn.completed') { sawResult = true; armPostResultExit(); }
        if (event.type === 'turn.failed') { sawResult = true; productError = true; armPostResultExit(); }
        if (event.type === 'error') productError = true;
      } else if (route.adapter === 'mcode') {
        if (event.type === 'item.completed' && event.item?.type === 'agent_message') answer = event.item.content || answer;
        if (event.type === 'exec.completed') {
          sawResult = true;
          productError ||= event.result?.status !== 'succeeded';
          if (event.result?.error) failureText = JSON.stringify(event.result.error);
          if (typeof event.result?.output === 'string' && event.result.output) answer = event.result.output;
          else if (task.mode === 'execute' && event.result?.output && typeof event.result.output === 'object' && !Array.isArray(event.result.output)) answer = JSON.stringify(event.result.output);
          armPostResultExit();
        }
        if (/.failed$/.test(event.type || '')) { productError = true; failureText = JSON.stringify(event.error || event.result?.error || ''); }
        if (event.type === 'turn.completed' && typeof event.model?.modelId === 'string') progress('model:' + event.model.modelId.slice(0, 100));
      } else if (route.adapter === 'opencode' || route.adapter === 'mimo') {
        if (event.type === 'step_start') {
          if (postResultTimer) { clearTimeout(postResultTimer); postResultTimer = null; }
          if (answer.trim()) previousStepAnswer = answer;
          answer = '';
        }
        if (event.type === 'text' && event.part?.text) answer += event.part.text;
        if (event.type === 'step_finish') {
          const hasStepText = Boolean(answer.trim());
          if (!hasStepText && previousStepAnswer) answer = previousStepAnswer;
          sawResult = true;
          if (task.kind === 'text' && event.part?.reason === 'stop' && hasStepText && !productError) armPostResultExit();
        }
        if (event.type === 'error') productError = true;
      } else {
        if (event.type === 'result') {
          if ((route.adapter === 'qoder' || route.adapter === 'claude') && Array.isArray(event.permission_denials) && event.permission_denials.length) {
            permissionDenied = true;
            const label = route.adapter === 'claude' ? 'Claude' : 'Qoder';
            permissionDetail = redact(`${label} native permission denied: ${event.permission_denials.slice(0, 5).map(item => item.tool_name || 'native tool').join(', ')}`).slice(0, 600);
          }
          answer = event.result || event.response || event.text || answer;
          productError ||= Boolean(event.is_error || event.error);
          sawResult = true;
          if (['claude', 'qoder', 'qwen'].includes(route.adapter)) armPostResultExit();
        } else if (event.type === 'text' && (event.text || event.part?.text)) {
          answer += event.text || event.part.text;
        } else if (event.type === 'assistant' && Array.isArray(event.message?.content)) {
          const textPart = event.message.content.filter(c => c.type === 'text').map(c => c.text).join('');
          if (textPart) answer = textPart;
        }
      }
      const reportedModel = event.message?.model || (['system', 'init', 'thread.started'].includes(event.type) ? event.model : null);
      if (typeof reportedModel === 'string' && reportedModel.length <= 100 && !/[\u0000-\u001f]/.test(reportedModel)) progress(`model:${reportedModel}`);
      if (['thread.started', 'turn.started', 'system', 'init', 'step_start'].includes(event.type)) progress('started');
    },
  });
  return {
    cancel: reason => {
      if (postResultTimer) { clearTimeout(postResultTimer); postResultTimer = null; }
      proc.cancel(reason);
    },
    done: proc.done.then(result => {
      if (postResultTimer) { clearTimeout(postResultTimer); postResultTimer = null; }
      if (nativeFailure && (result.stopReason === nativeFailure.error || result.stopReason === 'TIMEOUT' || !sawResult && !result.stopReason)) {
        return nativeFailure;
      }
      const postResultReclaimed = result.stopReason === 'RESULT_COMPLETE' && sawResult;
      if (result.stopReason && !postResultReclaimed) {
        return {
          error: result.stopReason,
          detail: formatStopReasonDetail(result.stopReason, { timeoutSeconds: task.timeoutSeconds, lastStepSummary, stderr: result.stderr }),
        };
      }
      const exitCode = postResultReclaimed ? 0 : result.code;
      if (route.adapter === 'mmx' && exitCode === 0) {
        try {
          const json = JSON.parse(result.output);
          const body = json.data || json;
          answer = (body.content || []).filter(block => block.type === 'text').map(block => block.text).join('\n');
          sawResult = Boolean(answer);
          productError = Boolean(json.error || body.base_resp?.status_code);
          if (productError && !failureText) failureText = JSON.stringify(json.error || body.base_resp || json);
        } catch { productError = true; }
      } else if (route.adapter === 'zcode' && exitCode === 0) {
        try {
          const body = JSON.parse(result.output);
          const zSid = extractSessionId('zcode', body);
          if (zSid && zSid !== reportedSessionId) { reportedSessionId = zSid; progress(`session:${zSid}`); }
          if (body.error || body.is_error) {
            productError = true;
            failureText = JSON.stringify(body.error || body.message || body);
          }
          answer = typeof body.response === 'string' ? body.response : '';
          sawResult = Boolean(answer);
        } catch { productError = true; }
      } else if (!sawResult && !strictJsonlAdapters.has(route.adapter) && exitCode === 0) {
        const fallback = answer.trim() || rawLines.join('\n').trim() || result.output.trim();
        if (fallback) { answer = fallback; sawResult = true; }
      }
      // Some CLIs emit a single JSON error on stdout even on a nonzero exit.
      // Never dump raw NDJSON step streams into failureText when structured JSONL events were already parsed.
      if (exitCode !== 0 && !failureText && (!strictJsonlAdapters.has(route.adapter) || !sawJsonEvent)) {
        failureText = result.output;
      }
      // Keep a short redacted vendor message so the calls screen can explain a failure.
      const cleanedStderr = cleanStderrDiagnostic(result.stderr);
      const combinedDetail = redact(`${cleanedStderr ? `${cleanedStderr} ${failureText}` : `${failureText} ${result.stderr}`} ${sawResult ? '' : rawLines.join('\n')}`.replace(/\s+/g, ' ').trim());
      let detail = cleanedStderr ? combinedDetail.slice(0, 600) : combinedDetail.slice(-600);
      if (!detail && exitCode !== 0 && lastStepSummary) {
        detail = redact(`CLI beklenmedik şekilde sonlandı (çıkış kodu ${exitCode}). Son aktif adım: ${lastStepSummary}`).slice(0, 600);
      }
      const failed = error => ({ error, ...(detail ? { detail } : {}) });
      if (permissionDenied) return { error: 'PERMISSION_REQUIRED', detail: permissionDetail || 'Native tool permission denied.', ...(answer.trim() ? { result: redact(answer) } : {}) };
      if (exitCode !== 0 || productError) {
        const diagnostic = `${failureText} ${result.stderr} ${rawLines.join('\n')}`;
        if (route.adapter === 'agy') {
          const eligibility = antigravityEligibilityFailure(diagnostic) || nativeFailure;
          if (eligibility) return eligibility;
          // Third-party / individual limits are invisible to /usage; the rejection carries the reset.
          const cooldown = parseProviderQuotaRejection(diagnostic, model.id);
          if (cooldown) return { error: 'QUOTA_EXHAUSTED', cooldown, ...(detail ? { detail } : {}) };
        }
        return failed(classifyFailure(diagnostic));
      }
      if (!sawResult && strictJsonlAdapters.has(route.adapter) && rawLines.length) {
        const classified = classifyFailure(`${rawLines.join('\n')} ${result.stderr}`);
        return failed(classified === 'CLI_FAILED' ? 'PROTOCOL_ERROR' : classified);
      }
      if (!sawResult || !answer.trim()) return failed('INVALID_RESULT');
      if (route.adapter === 'mcode' && task.mode === 'execute') {
        // MiniMax may introduce its final report with prose. Accept only one
        // trailing JSON fence containing an otherwise fully valid report.
        // Native failures above remain failures, and invalid reports stay raw.
        const delimiters = [...answer.matchAll(/`{3,}/g)];
        const fence = answer.match(/(?:^|\r?\n)```json[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*\s*$/);
        if (delimiters.length === 2 && delimiters.every(item => item[0] === '```') && fence) {
          const report = parseExecutionReport(fence[1]);
          if (report) answer = JSON.stringify(report);
        }
      }
      return { result: redact(answer) };
    }),
  };
}

export async function opencodeCatalog(route, cwd, python, directory = dataDirectory()) {
  const command = routeCommand(route, directory);
  const argv = [...command.argv, 'models', '--verbose', '--pure'];
  const result = await runProcess({ argv, cwd, python, extraEnv: command.env, timeoutMs: 25_000, maxBytes: 16_777_216 }).done;
  if (result.stopReason || result.code !== 0) throw new PoolError('DISCOVERY_FAILED', 'OpenCode model listesi alınamadı.');
  const blocks = result.output.split(/\r?\n(?=[a-zA-Z0-9_.-]+\/)/);
  const models = [];
  for (const block of blocks) {
    const brace = block.indexOf('{');
    if (brace < 0) continue;
    const id = block.slice(0, brace).trim();
    if (!id.includes('/')) continue;
    try {
      const meta = JSON.parse(block.slice(brace));
      const provider = id.slice(0, id.indexOf('/'));
      const free = meta.cost?.input === 0 && meta.cost?.output === 0 && (provider === 'opencode' || id.endsWith(':free') || /-free$/i.test(id));
      if (!free && (route.billing === 'free' || provider === 'openrouter' && route.billing !== 'paid_api')) continue;
      models.push({
        id,
        name: `${meta.name || id}${free ? ' (Ücretsiz)' : ''}`,
        free,
        provider,
        efforts: Object.keys(meta.variants || {}).slice(0, 10),
        defaultEffort: null,
      });
    } catch { /* Ignore malformed entries */ }
  }
  // Keep zero-cost options visible even when large provider catalogs exceed the
  // route limit; otherwise free OpenRouter models near the end stay mislabeled
  // as paid_api and never become eligible for the free pool.
  const prioritized = [...models.filter(model => model.free), ...models.filter(model => !model.free)];
  return { connection: route.id, models: prioritized.slice(0, MAX_ROUTE_MODELS), authoritative: prioritized.length <= MAX_ROUTE_MODELS, nextCursor: null };
}

export async function claudeCatalog(route, cwd, python, directory = dataDirectory()) {
  let response;
  const command = routeCommand(route, directory);
  const handle = runProcess({ extraEnv: command.env, argv: [...command.argv, '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--tools', '', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--settings', '{"disableAllHooks":true}', ...claudeSettingSources(route)], cwd, python, relay: true, timeoutMs: 20_000,
    onLine(line) {
      if (!line || !line.trim()) return;
      let message;
      try { message = JSON.parse(line); } catch { return; }
      if (message?.type === 'control_response' && message.response?.request_id === 'pool-catalog') {
        response = message.response;
        handle.cancel('CONTROL_COMPLETE');
      }
    },
  });
  handle.send(JSON.stringify({ type: 'control_request', request_id: 'pool-catalog', request: { subtype: 'initialize', hooks: {} } }) + '\n');
  await handle.done;
  if (!Array.isArray(response?.response?.models)) throw new PoolError('DISCOVERY_FAILED', 'Claude model kataloğu alınamadı. CLI sürümünü ve giriş durumunu kontrol edin.');
  const models = [];
  for (const row of response.response.models) {
    const id = row.resolvedModel || row.value;
    if (typeof id !== 'string' || !id || id.length > 100 || /[\u0000-\u001f]/.test(id)) continue;
    const existing = models.find(model => model.id === id);
    if (existing) { if (row.value) existing.aliases.push(row.value); continue; }
    models.push({ id, name: cleanModelDisplayName(id, row.displayName || id), aliases: [row.value].filter(Boolean), efforts: sortEfforts((row.supportedEffortLevels || []).filter(value => typeof value === 'string').slice(0, 10)), free: false });
  }
  return { connection: route.id, models: models.slice(0, MAX_ROUTE_MODELS), nextCursor: null };
}

export function migrateFilterAliases(filters, routeId, catalog) {
  for (const item of catalog?.models || []) {
    if (!item.variants) continue;
    for (const rule of filters || []) {
      if (rule.match === 'model' && (!rule.routeId || rule.routeId === routeId) && item.aliases?.includes(rule.value)) {
        rule.value = item.id;
      }
    }
  }
}

export function mergeCatalogModels(route, catalog, filters = [], options = {}) {
  const staged = structuredClone(route);
  const nextFilters = structuredClone(filters);
  migrateFilterAliases(nextFilters, route.id, catalog);
  const added = mergeCatalogModelsInto(staged, catalog, nextFilters, options);
  route.models = staged.models;
  filters.splice(0, filters.length, ...nextFilters);
  return added;
}

const authoritativeCatalogAdapters = new Set(['agy', 'codex', 'claude', 'qoder', 'mimo', 'lmstudio', 'ollama']);

function mergeCatalogModelsInto(route, catalog, filters, options = {}) {
  let added = 0;
  // A first catalog fill is not "new"; later arrivals carry isNew until the owner sees them.
  const markNew = options?.markNew ?? route.models.length > 0;
  if (route.adapter === 'opencode') {
    const catalogModels = new Map(catalog.models.map(model => [model.id, model]));
    for (const model of route.models) {
      const item = catalogModels.get(model.id);
      if (item?.free === true) model.billing = 'free';
      else if (model.billing === 'free') delete model.billing;
    }
  }
  // Only authoritative live catalogs retire models; a disappeared model is kept (with its
  // memberships) and marked unavailable. Manually added models on API/paid routes stay usable.
  if (catalog.models.length > 0 && (authoritativeCatalogAdapters.has(route.adapter) || (route.adapter === 'opencode' && !route.api && !route.argsTemplate?.length && route.billing !== 'paid_api' && catalog.authoritative !== false))) {
    const available = new Set(catalog.models.flatMap(item => [item.id, ...(item.aliases || []), ...Object.values(item.variants || {})]));
    for (const model of route.models) {
      if (!available.has(model.id)) model.catalogAvailable = false;
    }
  }
  for (const item of catalog.models) {
    if (item.variants) {
      const previous = route.models.filter(model => model.id === item.id || item.aliases?.includes(model.id));
      if (previous.length) {
        const merged = structuredClone(previous.find(model => model.id === item.id) || previous[0]);
        const members = new Map();
        for (const model of previous) {
          const inferredEffort = Object.entries(item.variants).find(([,id]) => id === model.id)?.[0];
          for (const member of model.memberships ?? (['high','medium','low'].includes(model.group) ? [{group:model.group,effort:model.defaultEffort}] : [])) {
            const value = {...member, ...(member.effort || inferredEffort ? {effort:member.effort || inferredEffort} : {})};
            if (members.has(value.group) && members.get(value.group).effort !== value.effort) throw new PoolError('MODEL_VARIANT_CONFLICT', `${item.id}: aynı havuzdaki eski varyantların eforları çakışıyor. Önce üyelikleri düzenleyin.`);
            if (value.effort && !item.efforts.includes(value.effort)) throw new PoolError('CATALOG_EFFORT_CHANGED', 'Kayıtlı havuz eforu yeni katalogda yok.');
            members.set(value.group,value);
          }
        }
        const cleanName = cleanModelDisplayName(item.id, item.name || item.id).slice(0, 100);
        const cleanEfforts = sortEfforts(item.efforts);
        Object.assign(merged,{id:item.id,alias:cleanName,variants:item.variants,efforts:cleanEfforts,memberships:[...members.values()]});
        delete merged.catalogAvailable;
        if (merged.defaultEffort && !cleanEfforts.includes(merged.defaultEffort)) delete merged.defaultEffort;
        route.models = route.models.filter(model=>!previous.includes(model)); route.models.push(merged);
        continue;
      }
    }
    const existing = route.models.find(model => model.id === item.id) || route.models.find(model => item.aliases?.includes(model.id));
    if (existing) {
      const cleanEfforts = sortEfforts(item.efforts);
      if (existing.memberships?.some(member => member.effort && !cleanEfforts.includes(member.effort))) throw new PoolError('CATALOG_EFFORT_CHANGED', 'Katalogda havuz eforu artık desteklenmiyor. Önce o modelin havuz eforunu düzenleyin.');
      existing.id = item.id;
      delete existing.catalogAvailable;
      existing.alias = cleanModelDisplayName(item.id, item.name || item.id).slice(0, 100);
      existing.efforts = cleanEfforts;
      if (item.variants) existing.variants = item.variants;
      if (!cleanEfforts.includes(existing.defaultEffort)) delete existing.defaultEffort;
    } else {
      if (modelFiltered(filters, route.id, item.id)) continue;
      if (route.models.length >= MAX_ROUTE_MODELS && (route.adapter === 'opencode' || route.adapter === 'mimo')) {
        const liveIds = new Set(catalog.models.map(m => m.id));
        const pruneIdx = route.models.findIndex(m => !liveIds.has(m.id) && !(m.memberships?.length)
          && m.enabled !== false && m.order === undefined && !modelFiltered(filters, route.id, m.id) && (!m.group || m.group === 'unassigned'));
        if (pruneIdx >= 0) route.models.splice(pruneIdx, 1);
      }
      if (route.models.length < MAX_ROUTE_MODELS) {
        route.models.push({ id: item.id, alias: cleanModelDisplayName(item.id, item.name || item.id).slice(0, 100), group: 'unassigned', memberships: [], enabled: true, ...(markNew ? { isNew: true } : {}), efforts: sortEfforts(item.efforts), ...(route.adapter === 'opencode' && item.free === true ? { billing: 'free' } : {}), ...(item.variants?{variants:item.variants}:{}), kinds: ['mmx', 'ollama', 'lmstudio', 'omniroute'].includes(route.adapter) ? ['text'] : ['text', 'read', 'write'] });
        added++;
      }
    }
  }
  if (route.adapter === 'zcode') {
    // Headless ZCode runs exactly one model. Older catalogues listed provider
    // identities such as `builtin:zai-coding-plan/GLM-5.3` that the CLI cannot
    // select, so they are retired and their pool membership moves to the model
    // that really runs.
    const runnable = route.models.find(model => model.id === 'zcode-default');
    const stale = route.models.filter(model => model.id !== 'zcode-default' && model.catalogAvailable !== false);
    for (const model of stale) model.catalogAvailable = false;
    if (runnable && stale.length) {
      const members = new Map();
      for (const model of [runnable, ...stale]) {
        const list = model.memberships ?? (['high','medium','low'].includes(model.group) ? [{group:model.group, ...(model.defaultEffort?{effort:model.defaultEffort}:{})}] : []);
        for (const member of list) if (!members.has(member.group)) members.set(member.group, { ...member });
      }
      if (members.size) {
        runnable.memberships = [...members.values()];
        runnable.group = runnable.memberships[0].group;
      }
      for (const model of stale) { model.memberships = []; model.group = 'unassigned'; }
    }
  }
  return added;
}

export async function routeCatalog(route, cwd, python, directory = dataDirectory()) {
  if (route.adapter === 'qoder') {
    const command = routeCommand(route, directory);
    const result = await capture([...command.argv, '--list-models'], cwd, python, command.env);
    if (result.code !== 0) throw new PoolError(classifyFailure(result.output + result.stderr), 'Qoder native model listesi alınamadı; CLI girişini kontrol edin.');
    return { connection: route.id, models: parseQoderModels(result.output), nextCursor: null };
  }
  if (route.adapter === 'agy' && !route.api) {
    const command = routeCommand(route, directory);
    const result = await capture([...command.argv, 'models'], cwd, python, command.env, route.runtime === 'wsl' ? 45_000 : 35_000);
    if (result.code !== 0 || result.stopReason) throw new PoolError(/sign in/i.test(result.output + result.stderr) ? 'AUTH_REQUIRED' : 'DISCOVERY_FAILED', `Antigravity model listesi alınamadı. ${route.runtime === 'wsl' ? `${route.id} bağlantısında Giriş yap ile bu hesaba giriş yapın.` : 'CLI giriş durumunu kontrol edin.'}`);
    const models = result.output.split(/\r?\n/).flatMap(line => {
      const match = line.match(/^([a-zA-Z0-9][a-zA-Z0-9._:/-]{0,99})\t+(.+)$/);
      if (!match) return [];
      const effort = match[1].match(/-(none|minimal|low|medium|high|xhigh|max|ultra)$/)?.[1];
      return [{ id: match[1], name: match[2].trim().slice(0,100), efforts: effort ? [effort] : [], free: false }];
    });
    if (!models.length) throw new PoolError('DISCOVERY_FAILED', 'Antigravity model listesi boş veya biçimi tanınmadı.');
    const grouped = new Map();
    for (const model of models) {
      const effort = model.efforts[0], id = effort ? model.id.slice(0, -effort.length - 1) : model.id;
      const cleanName = cleanModelDisplayName(id, model.name || id);
      const entry = grouped.get(id) || { id, name: cleanName, efforts: [], free: false };
      if (!entry.name || entry.name === id) entry.name = cleanName;
      if (effort) {
        entry.variants ||= {};
        entry.aliases ||= [];
        if (!entry.efforts.includes(effort)) entry.efforts.push(effort);
        entry.variants[effort] = model.id;
        if (!entry.aliases.includes(model.id)) entry.aliases.push(model.id);
      }
      grouped.set(id, entry);
    }
    for (const entry of grouped.values()) entry.efforts = sortEfforts(entry.efforts);
    return { connection: route.id, models: [...grouped.values()].slice(0, MAX_ROUTE_MODELS), nextCursor: null };
  }
  if (route.adapter === 'claude' && !route.api) return claudeCatalog(route, cwd, python, directory);
  if (['lmstudio', 'ollama'].includes(route.adapter)) {
    const result = await capture([...executableArgv(route.executable), ...(route.adapter === 'lmstudio' ? ['ls', '--json'] : ['list'])], cwd, python);
    if (result.code !== 0) throw new PoolError('DISCOVERY_FAILED', `${route.adapter === 'lmstudio' ? 'LM Studio' : 'Ollama'} model kataloğu alınamadı. Yerel uygulamanın kurulu ve çalışıyor olduğunu kontrol edin.`);
    let entries;
    if (route.adapter === 'lmstudio') {
      let parsed;
      try { parsed = JSON.parse(result.output); } catch { throw new PoolError('DISCOVERY_FAILED', 'LM Studio katalog biçimi tanınmadı.'); }
      entries = Array.isArray(parsed) ? parsed : parsed.models;
      if (!Array.isArray(entries)) throw new PoolError('DISCOVERY_FAILED', 'LM Studio model listesi tanınmadı.');
      entries = entries.map(model => ({ id: model.modelKey || model.key || model.id, name: model.modelKey || model.key || model.id }));
    } else entries = result.output.trim().split(/\r?\n/).slice(1).map(line => { const [id, digest] = line.trim().split(/\s+/); return { id, name: `${id} · ${digest}` }; });
    return { connection: route.id, models: entries.filter(model => typeof model.id === 'string' && model.id && model.id.length <= 100).slice(0, MAX_ROUTE_MODELS).map(model => ({ ...model, efforts: [], free: true })), nextCursor: null };
  }
  if (route.adapter === 'opencode' || route.adapter === 'mimo') {
    try {
      const live = await opencodeCatalog(route, cwd, python, directory);
      const local = localModelsFor(route.adapter, profileHome(route, directory)).filter(m => route.billing !== 'free' || m.free);
      const merged = [...live.models];
      for (const item of local) {
        if (!merged.some(m => m.id === item.id)) {
          merged.push({ id: item.id, name: item.alias, free: Boolean(item.free), efforts: item.efforts || [], defaultEffort: null });
        }
      }
      return { connection: route.id, models: merged.slice(0, MAX_ROUTE_MODELS), authoritative: live.authoritative !== false && merged.length <= MAX_ROUTE_MODELS, nextCursor: null };
    } catch {
      const fallback = localModelsFor(route.adapter, profileHome(route, directory));
      return { connection: route.id, models: fallback.map(m => ({ id: m.id, name: m.alias, free: Boolean(m.free), efforts: m.efforts || [], defaultEffort: null })), authoritative: false, nextCursor: null };
    }
  }
  const routeHome = route.profile && (route.adapter === 'codex' || route.adapter === 'claude') ? profileDirectory(route, directory) : profileHome(route, directory);
  const discovered = localModelsFor(route.adapter, routeHome);
  const zcode = route.adapter === 'zcode' ? zcodeSelection(routeHome) : null;
  return {
    connection: route.id,
    models: discovered.map(m => ({ id: m.id, name: m.alias, free: Boolean(m.free), efforts: m.efforts || [], defaultEffort: null })),
    ...(route.adapter === 'zcode' ? { selectedModelId: zcode?.modelId || null, selectionMode: 'native-default' } : {}),
    nextCursor: null,
  };
}

const nativeQuota = { claude: claudeQuota, zcode: zaiQuota, agy: antigravityQuota, kimi: kimiQuota, mcode: minimaxQuota };

// OpenCode 2 renamed the options this adapter relies on, so a failing 1.x command is
// explained by its version instead of looking like an empty account.
async function opencodeMajor(argv, cwd, python, env) {
  try { return Number(/(\d+)\.\d+\.\d+/.exec((await capture([...argv, '--version'], cwd, python, env, 12_000)).output)?.[1]) || 0; }
  catch { return 0; }
}

export async function quota(route, cwd, python, directory = dataDirectory()) {
  const observedAt = new Date().toISOString();
  const base = { connection: route.id, adapter: route.adapter, billing: route.billing, loginCommand: loginCommands[route.adapter], observedAt };
  if (route.api) {
    const configured = !route.api.secretRef || hasSecret(directory, route.api.secretRef);
    const fallback = { ...base, status: configured ? 'available' : 'auth_required', auth: configured ? 'api_key' : 'missing', endpoint: route.api.baseUrl, protocol: route.api.protocol, windows: [], source: 'custom-api' };
    const vendor = configured && route.api.secretRef ? await apiRouteQuota(route.api.baseUrl, loadSecret(directory, route.api.secretRef)) : null;
    return vendor ? { ...fallback, ...vendor, auth: vendor.auth || 'api_key' } : fallback;
  }
  const { argv, env } = routeCommand(route, directory);
  if (route.adapter === 'agy') {
    const isWsl = route.runtime === 'wsl';
    const agyHome = isWsl ? wslWindowsPath(route, wslProfileHome(route)) : profileHome(route, directory);
    const tokenFile = isWsl || route.profile ? agyTokenFile(agyHome) : undefined;
    const tokenOpts = { tokenFile, credentialStore: !route.profile && !isWsl, python };
    const tokenRes = await agyLogin(route, agyHome, tokenOpts, cwd, directory);
    if (!tokenRes.token && tokenRes.reason !== 'network_error') {
      // No CLI login at all: /usage cannot add anything, so it is not spawned.
      return { ...base, account: route.profile || 'default', ...(await antigravityQuota(agyHome, { ...tokenOpts, tokenRes })) };
    }
    const [result, usageRes] = await Promise.all([
      antigravityQuota(agyHome, { ...tokenOpts, tokenRes }),
      !isWsl
        ? capture([...argv, '-p', '/usage', '--output-format', 'json'], cwd, python, env, 21_000).then(parseAgyUsageResult).catch(() => ({ verificationRequired: false, windows: [] }))
        : Promise.resolve({ verificationRequired: false, windows: [] }),
    ]);
    // Cloud Code still reports model windows for an account Google holds for verification;
    // the CLI's own eligibility check is authoritative because every task would fail.
    if (usageRes.verificationRequired) {
      return {
        ...base, account: route.profile || 'default', ...(result?.email ? { email: result.email } : {}),
        status: 'verification_required', auth: 'verification_required', windows: [],
        ...(usageRes.verificationUrl ? { verificationUrl: usageRes.verificationUrl } : {}),
        note: usageRes.note, source: 'agy-usage',
      };
    }
    const windows = usageRes?.windows || [];
    if (result.status === 'auth_required' && !windows.length) {
      return { ...base, account: route.profile || 'default', ...result };
    }
    if (windows.length) {
      const status = accountQuotaState(windows) === 'quota_exhausted' ? 'rate_limited' : 'available';
      const cloudOk = result && result.status !== 'auth_required' && !result.networkError;
      const mergedExtra = cloudOk ? result : { ...(result?.email ? { email: result.email } : {}), auth: 'verified' };
      return { ...base, account: route.profile || 'default', ...mergedExtra, status, scope: 'model', windows, source: 'agy-usage' };
    }
    return { ...base, account: route.profile || 'default', ...result };
  }
  if (route.adapter === 'claude' && route.billing === 'subscription' && route.profile) {
    return { ...base, account: route.profile, ...(await claudeQuota(undefined, claudeConfigDirectory(route, directory))) };
  }
  if (route.adapter === 'qoder') {
    let result;
    try { result = await capture([...argv, 'status', '-o', 'json'], cwd, python, env, 12_000); }
    catch { return { ...base, status: 'unknown', windows: [], networkError: true, source: 'qoder-status', note: 'Qoder durum sorgusu zaman aşımına uğradı veya tamamlanamadı.' }; }
    let status;
    try { status = JSON.parse(result.output); } catch { /* Never persist account identifiers. */ }
    const loggedIn = result.code === 0 && status?.logged_in === true;
    return { ...base, status: loggedIn ? 'unknown' : 'auth_required', auth: loggedIn ? 'verified' : 'missing', windows: [], source: 'qoder-status', note: 'Qoder native login doğrulanır; kalan account credits bu komutta bildirilmez.' };
  }
  if (route.adapter === 'claude' && route.billing !== 'subscription') {
    // Token-plan Claude routes use the user's configured endpoint; claude.ai usage does not apply.
    let text;
    try { text = await capture([...argv, 'auth', 'status', '--text'], cwd, python, env, 12_000); }
    catch { return { ...base, status: 'unknown', auth: 'token_plan', windows: [], networkError: true, source: 'claude-settings', note: 'Claude ayar/durum sorgusu zaman aşımına uğradı.' }; }
    const endpoint = /base URL:\s*(\S+)/i.exec(text.output + text.stderr)?.[1] || 'https://api.anthropic.com';
    return { ...base, status: 'unknown', auth: 'token_plan', endpoint, windows: [], source: 'claude-settings', note: `Uç nokta: ${endpoint} · Bu sağlayıcı kota yüzdesi bildirmiyor.` };
  }
  if (route.adapter === 'qwen') {
    const auth = await qwenLiveAuth(profileHome(route, directory), route.profile ? {} : process.env, undefined, cwd);
    // A route contains multiple model/provider credentials. Only checkAuth for
    // the selected model may reject a task; the default model cannot log out
    // every other provider in the route.
    return { ...base, ...auth, status: auth.status === 'auth_required' ? 'unknown' : auth.status, windows: [], source: 'qwen-model-list' };
  }
  if (nativeQuota[route.adapter]) {
    const snapshot = await nativeQuota[route.adapter](profileHome(route, directory));
    if (route.adapter === 'mcode' && route.billing === 'free_credits' && snapshot.subscription === 'none') {
      return { ...base, ...snapshot, note: 'MiniMax Coding Plan kotası yok. Bu sorgu MiniMax Credits bakiyesini göstermez; MiniMax Code CLI mevcut hesap kredileriyle yine de çalışabilir.' };
    }
    return { ...base, ...snapshot };
  }
  if (route.adapter === 'opencode' || route.adapter === 'mimo') {
    const providersPromise = capture([...argv, 'providers', 'list', '--pure'], cwd, python, env, 12_000)
      .then(result => {
        const count = /(\d+)\s+credentials?/i.exec(result.output)?.[1];
        if (result.code === 0 && count !== undefined) {
          return { status: Number(count) === 0 && route.billing !== 'free' ? 'auth_required' : 'unknown', auth: Number(count) > 0 ? 'credentials_present' : 'unverified', windows: [], source: 'native-provider-list' };
        }
        if (result.code !== 0 && route.adapter === 'opencode') return opencodeMajor(argv, cwd, python, env).then(major => ({
          status: 'unknown', auth: 'unverified', windows: [], source: route.adapter, ...(major >= 2 ? { unsupportedMajor: major } : {}),
        }));
        return { status: 'unknown', auth: 'unverified', windows: [], source: route.adapter };
      })
      .catch(() => ({ status: 'unknown', auth: 'unverified', windows: [], source: route.adapter }));
    if (route.adapter === 'opencode') {
      // OpenCode mixes a pay-as-you-go Zen key, an optional Go subscription and
      // free provider models in one route. Each source is read in parallel so a
      // missing or slow one never delays or hides the others.
      const home = profileHome(route, directory);
      const freeModels = route.models.filter(model => observesFreeOpenCodeErrors(route, model)).map(model => model.id);
      const [{ unsupportedMajor, ...baseSnapshot }, goWindows, openrouter, stats, freeUsage] = await Promise.all([
        providersPromise,
        opencodeGoWindows(home),
        openrouterQuota(home),
        capture([...argv, 'stats', '--days', '1'], cwd, python, env, 12_000).then(result => parseOpenCodeStats(result.output)).catch(() => null),
        freeModels.length
          ? capture([...argv, 'db', opencodeFreeUsageQuery(), '--format', 'json'], cwd, python, env, 12_000).then(result => (result.code === 0 ? opencodeFreeUsage(result.output, freeModels) : null)).catch(() => null)
          : null,
      ]);
      if (unsupportedMajor) {
        return { ...base, ...baseSnapshot, unsupportedMajor, status: 'error', note: `OpenCode ${unsupportedMajor} henüz desteklenmiyor; havuz görevleri için OpenCode 1.x kurun.` };
      }
      const windows = [...opencodeGoRouteWindows(goWindows), ...(openrouter?.windows || [])];
      const notes = [];
      if (openrouter?.note) notes.push(openrouter.note);
      const freeNote = opencodeFreeUsageNote(freeUsage);
      if (freeNote) notes.push(freeNote);
      const statsNote = opencodeStatsNote(stats);
      if (statsNote) notes.push(statsNote);
      if (!goWindows.length) notes.push('Zen bakiyesi konsolda: opencode.ai/console');
      const nextStatus = baseSnapshot.status === 'auth_required'
        ? 'auth_required'
        : (goWindows.length || baseSnapshot.auth === 'credentials_present' || openrouter?.auth === 'api_key' || stats || route.billing === 'free') ? 'available' : 'unknown';
      const snapshot = {
        ...baseSnapshot,
        status: nextStatus,
        // Models without a window of their own (Zen, free tier) stay healthy without a percentage.
        ...(windows.length ? { scope: 'model', windows } : { windows: [] }),
        informational: true,
        ...(freeUsage ? { freeUsage } : {}),
        ...(openrouter?.balanceUsd != null ? { balanceUsd: openrouter.balanceUsd } : {}),
        note: notes.join(' · '),
      };
      if (openrouter?.auth === 'missing' && snapshot.auth !== 'credentials_present') snapshot.auth = 'missing';
      return { ...base, ...snapshot };
    }
    const snapshot = await providersPromise;
    return { ...base, ...snapshot };
  }
  if (route.adapter === 'lmstudio' || route.adapter === 'ollama') {
    return { ...base, status: 'available', auth: route.billing === 'free' ? 'builtin_free' : 'configured', windows: [], source: route.adapter };
  }
  if (route.adapter !== 'mmx') return { ...base, status: 'unknown', auth: 'unverified', windows: [], source: route.adapter, note: 'Bu CLI kota sorgusu sunmuyor.' };
  const [authRes, result] = await Promise.all([
    capture([...argv, 'auth', 'status', '--output', 'json'], cwd, python, env, 12_000).catch(() => null),
    capture([...argv, 'quota', 'show', '--output', 'json'], cwd, python, env, 12_000).catch(() => null),
  ]);
  if (!authRes && !result) {
    return { ...base, status: 'unknown', windows: [], networkError: true, source: 'mmx', note: 'mmx kota/oturum sorgusu zaman aşımına uğradı.' };
  }
  let authJson = {};
  try { authJson = JSON.parse(authRes?.output || ''); } catch {}
  const loggedIn = authRes ? (authRes.code === 0 && Boolean(authJson?.method)) : null;
  let body;
  try { body = JSON.parse(result?.output || ''); } catch { /* Unknown output never proves an active plan. */ }
  const failure = !result || result.code !== 0 || !body || body.error || body.base_resp?.status_code;
  const subscription = !failure ? 'active' : /no active (?:token )?plan/i.test(`${result?.output || ''}${result?.stderr || ''}`) ? 'none' : 'unknown';
  const windows = failure ? [] : minimaxWindows(body.data || body);
  const status = loggedIn === false ? 'auth_required' : windows.some(window => window.remainingPercent <= 0) ? 'rate_limited' : subscription === 'active' ? 'available' : 'unknown';
  return { ...base, status, auth: loggedIn ? authJson.method : (loggedIn === false ? 'missing' : 'unverified'), subscription, windows, ...(!result ? { networkError: true } : {}), source: 'mmx' };
}
