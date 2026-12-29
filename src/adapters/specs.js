import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { agyTokenFile } from '../agy-token.js';
import { dataDirectory } from '../config.js';
import { profileDirectory, profileHome, wslProfileHome, wslWindowsPath } from '../profiles.js';
import { antigravityAccountEmail, claudeAccountEmail, codexAccountEmail } from '../quotas.js';
import { zcodePlanConfig } from '../zcode-plan.js';
import { applyDiscoveredModels } from './catalog-merge.js';
import { MAX_ROUTE_MODELS } from './diagnostics.js';

export function readJsonSafe(filePath) {
  try {
    const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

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
  const { modelId, selected, key } = qwenProviderContext(home, env, requestedModelId, cwd);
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
    } catch { /* ignore */ }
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
    } catch { /* ignore */ }
  }
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.ps1'] : [''];
  for (const directory of pathDirs) {
    if (!path.isAbsolute(directory)) continue;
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
    } catch { /* ignore */ }
    add('minimax/MiniMax-M3', 'MiniMax-M3 (MiniMax Code)', 'minimax', [], ['text', 'write']);
    add('minimax/MiniMax-M2.7', 'MiniMax-M2.7 (MiniMax Code)', 'minimax', [], ['text', 'write']);
  } else if (adapter === 'mmx') {
    add('MiniMax-M2.7', 'MiniMax-M2.7', 'minimax', [], ['text']);
  } else if (adapter === 'kimi') {
    try {
      const toml = readFileSync(path.join(home, '.kimi-code', 'config.toml'), 'utf8');
      const m = /^default_model\s*=\s*"([^"\r\n]+)"/m.exec(toml);
      if (m?.[1]?.trim()) add(m[1].trim(), `${m[1].trim()} (Kimi Code)`, 'kimi');
    } catch { /* ignore */ }
    if (!models.length) add('kimi-code/k3-256k', 'Kimi K3 256k', 'kimi');
  } else if (adapter === 'omniroute') {
    add('default', 'OmniRoute Varsayılan', 'omniroute', ['low', 'medium', 'high']);
  } else if (adapter === 'hermes' || adapter === 'aider' || adapter === 'kilocode') {
    add('default', `${adapter} Varsayılan`, adapter, [], ['text', 'read']);
  }
  return models.slice(0, MAX_ROUTE_MODELS);
}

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
