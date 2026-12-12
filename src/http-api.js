// Plain HTTP JSON surface for agents: one curl/fetch per question, no MCP
// handshake, no tool schema loading. Read-only metadata is open on loopback;
// task reads/writes and generic tool calls need the private Bearer token.
import { PoolError } from './config.js';
import { compactModel } from './catalog.js';
import { version } from './version.js';
import { importWebOutput, webTransferRequestLimit } from './web-transfer.js';

// Tools whose results are cached metadata only (no live CLI spawns or filesystem
// probing). Account emails are stripped unless the caller presents the Bearer token.
export const publicTools = new Set(['pool_help', 'pool_get_policy', 'pool_catalog', 'pool_list_models', 'pool_list_pools',
  'pool_quota_overview', 'pool_capabilities', 'pool_select', 'pool_list_connections', 'pool_web_providers']);

const numeric = new Set(['limit', 'offset', 'after', 'minRemainingPercent', 'timeoutSeconds']);
const booleans = new Set(['compact', 'force', 'activeFirst', 'freeOnly', 'includeWindows']);
const arrays = new Set(['readPaths', 'capabilities']);
const aliases = Object.assign(Object.create(null), { route: 'routeId', model: 'modelId', category: 'group', q: 'query' });
const ignored = new Set(['pretty', 'live']);

export function queryArguments(searchParams) {
  const args = {};
  for (const key of new Set(searchParams.keys())) {
    if (ignored.has(key)) continue;
    const name = Object.hasOwn(aliases, key) ? aliases[key] : key;
    const values = searchParams.getAll(key);
    if (arrays.has(name)) args[name] = values;
    else if (numeric.has(name) && /^-?\d+(?:\.\d+)?$/.test(values[0])) args[name] = Number(values[0]);
    else if (booleans.has(name) && /^(?:1|0|true|false)$/i.test(values[0])) args[name] = /^(?:1|true)$/i.test(values[0]);
    else args[name] = values[0];
  }
  return args;
}

// Without the Bearer token no account identifier leaves the service: e-mails, an account label
// that is an e-mail, and Google verification links are removed.
const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function stripEmails(value) {
  if (Array.isArray(value)) return value.map(stripEmails);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key, item]) => key !== 'email' && key !== 'verificationUrl' && !(key === 'accountLabel' && typeof item === 'string' && EMAIL_LIKE.test(item.replace(/ · API$/, ''))))
    .map(([key, item]) => [key, stripEmails(item)]));
}

export const apiIndex = port => ({
  service: 'cli-agent-pool', version, base: `http://127.0.0.1:${port}/api`,
  open: {
    'GET /api/health': 'service up + counts',
    'GET /api/pools': 'primary discovery: categories; /api/pools/<id> -> category model page',
    'GET /api/catalog': 'pool-only sources (owner-assigned categories only); ?billing=free|subscription|... &adapter= &q= &kind=text|read|write &route= &limit= &offset= -> model page',
    'GET /api/model?route=R&model=M': 'one pooled model with cached quota',
    'GET /api/quotas': 'cached quota per connection; /api/quotas/<routeId> windows; ?live=1 asks the CLI',
    'GET /api/select?kind=write&mode=execute[&group=]': 'recommend a pooled model without starting (explicit group strictly enforces category)',
    'GET /api/help[?code=X]': 'service map or recovery for one error code',
    'GET /api/capabilities': 'optional task contracts',
    'GET /api/connections': 'enabled connections',
    'GET /api/web/providers': 'human browser handoff services and import formats',
  },
  token: {
    header: 'Authorization: Bearer <access-token file in data directory>; or use the cli-agent-pool CLI (handles it)',
    'POST /api/tasks': 'pool_submit with prompt, workspace, kind, clientLabel, submitterDescription and idempotencyKey',
    'GET /api/tasks/by-key?idempotencyKey=KEY': 'recover a submission',
    'POST /api/conversations/<id>/follow-up': 'send only the new prompt to the latest retained turn of a conversation',
    'POST /api/tasks/<id>/follow-up': 'queue a turn in the same session with prompt, clientLabel, submitterDescription and idempotencyKey',
    'GET /api/tasks/<id>': 'compact task state/result (?compact=0 full)',
    'GET /api/tasks': 'history (?limit=&offset=)',
    'POST /api/tasks/<id>/cancel': 'cancel',
    'DELETE /api/tasks/<id>': 'close any active process and delete the task record and its output',
    'POST /api/tools/pool_resources': 'local capacity and history totals (empty JSON object)',
    'GET /api/tasks/<id>/file?file=PATH': 'read a file listed in the task report',
    'POST /api/tools/<tool>': 'any pool tool, JSON body = arguments',
  },
  owner: {
    header: 'Authorization: Bearer <management-token file in data directory>; or use cli-agent-pool web import',
    'POST /api/web/import': 'save human-selected output in an existing workspace',
  },
  notes: 'Responses are compact JSON; errors are {error:{code,message,help}}. Pages: limit<=40 (default 12), nextOffset -> offset.',
});

function route(method, segments, url) {
  if (segments.length > 3) return null;
  const [head, id, action] = segments;
  const get = method === 'GET', post = method === 'POST';
  const args = queryArguments(url.searchParams);
  if (!head && get) return { index: true };
  if (head === 'health' && get && !id) return { health: true };
  if (head === 'catalog' && get && !id) return { tool: 'pool_catalog', args };
  if (head === 'models' && get && !id) return { tool: 'pool_catalog', args: { view: 'models', ...args } };
  if (head === 'pools' && get && !action) return { tool: 'pool_list_pools', args: id ? { ...args, group: id } : args };
  if (head === 'model' && get && !id) return { model: args };
  if (head === 'quotas' && get && !action) {
    if (id && url.searchParams.get('live') === '1') return { tool: 'pool_get_quotas', args: { routeId: id }, token: true };
    return { tool: 'pool_quota_overview', args: id ? { routeId: id } : { includeWindows: args.includeWindows } };
  }
  if (head === 'select' && get && !id) return { tool: 'pool_select', args: { kind: 'read', ...args } };
  if (head === 'help' && get && !action) return { tool: 'pool_help', args: id ? { code: id } : args };
  if (head === 'capabilities' && get && !id) return { tool: 'pool_capabilities', args: {} };
  if (head === 'connections' && get && !id) return { tool: 'pool_list_connections', args: {} };
  if (head === 'web' && id === 'providers' && !action && get) return { tool: 'pool_web_providers', args: {} };
  if (head === 'web' && id === 'import' && !action && post) return { webImport: true, token: true };
  if (head === 'conversations' && id && action === 'follow-up' && post)
    return { tool: 'pool_follow_up', body: true, args: { conversationId: id }, token: true };
  if (head === 'tasks') {
    if (!id && get) return { tool: 'pool_list_tasks', args, token: true };
    if (!id && post) return { tool: 'pool_submit', body: true, token: true };
    if (id === 'by-key' && !action && get) return { tool: 'pool_find_task', args, token: true };
    if (id && !action && get) return { tool: 'pool_get_task', args: { ...args, taskId: id }, token: true };
    if (id && action === 'cancel' && post) return { tool: 'pool_cancel_task', args: { taskId: id }, token: true };
    if (id && action === 'follow-up' && post) return { tool: 'pool_follow_up', body: true, args: { taskId: id }, token: true };
    if (id && action === 'file' && get) return { tool: 'pool_read_artifact', args: { taskId: id, file: args.file }, token: true };
    if (id && !action && method === 'DELETE') return { tool: 'pool_delete_task', args: { taskId: id }, token: true };
  }
  if (head === 'tools' && id && !action) {
    if (post) return { tool: id, body: true, token: true };
    if (get && publicTools.has(id)) return { tool: id, args };
  }
  return null;
}

// Returns {status, body}. `tools` is the shared poolTools() table for this caller.
export async function handleApi({ pool, tools, invoke, method, url, authorized, readBody, port, allowWebImport = false }) {
  let segments;
  try { segments = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent); }
  catch { throw new PoolError('INVALID_URL', 'Geçersiz adres kodlaması.'); }
  const target = route(method, segments, url);
  if (!target) return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Bilinmeyen API yolu. GET /api uç noktaları listeler.' } } };
  if (target.index) return { status: 200, body: apiIndex(port) };
  if (target.health) {
    const enabled = pool.config.routes.filter(r => r.enabled);
    return { status: 200, body: { status: 'ok', version, connections: enabled.length, models: pool.pooledModels().filter(m => m.enabled).length, active: pool.active.size } };
  }
  if (target.webImport && !authorized)
    return { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'Bu uç nokta yönetim anahtarı ister; cli-agent-pool web import komutunu kullanabilirsiniz.' } } };
  if ((target.token || (target.tool && !publicTools.has(target.tool))) && !authorized)
    return { status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'Bu uç nokta Bearer access-token ister; görevler için cli-agent-pool CLI kullanılabilir.' } } };
  if (target.webImport) {
    if (!allowWebImport) throw new PoolError('OWNER_ONLY', 'Web çıktısını çalışma alanına yalnızca yerel operatör aktarabilir.');
    const roots = pool.config.workspaceRoots;
    return { status: 201, body: importWebOutput(await readBody(webTransferRequestLimit), { directory: pool.directory, roots: roots?.length ? roots : undefined }) };
  }
  if (target.model) {
    const { routeId, modelId } = target.model;
    if (!routeId || !modelId) throw new PoolError('INVALID_REQUEST', 'route ve model sorgu alanları gerekli (örn. /api/model?route=codex-local&model=gpt-5; arama için /api/pools veya /api/catalog?q=...).');
    const model = pool.pooledModels().find(m => m.enabled && m.routeId === routeId && m.id === modelId);
    if (!model) {
      const inCatalog = pool.catalogModels().some(m => m.enabled && m.routeId === routeId && m.id === modelId);
      if (inCatalog) {
        throw new PoolError('MODEL_NOT_IN_POOL', 'Model hiçbir havuz kategorisine eklenmemiş. Dış ajanlar yalnızca havuzdaki modelleri sorgulayabilir ve çağırabilir.');
      }
      throw new PoolError('MODEL_NOT_FOUND', 'Model havuzda bulunamadı, kapalı veya gizli.');
    }
    const value = compactModel(pool, model);
    return { status: 200, body: authorized ? value : stripEmails(value) };
  }
  const body = target.body ? await readBody() : null;
  if (target.body && (!body || typeof body !== 'object' || Array.isArray(body))) {
    throw new PoolError('INVALID_REQUEST', 'JSON nesnesi gerekli.');
  }
  const args = target.body ? { ...body, ...target.args } : target.args;
  const value = await invoke(tools, target.tool, args);
  return { status: 200, body: authorized ? value : stripEmails(value) };
}
