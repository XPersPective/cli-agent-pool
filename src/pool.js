import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, lstatSync, rmSync } from 'node:fs';
import path from 'node:path';
import { freemem, totalmem } from 'node:os';
import { readWorkspaceArtifact } from './artifacts.js';
import { z } from 'zod';
import { allowedWorkspace, PoolError, nonMeteredBillings, dataDirectory, redact, configView, saveConfig } from './config.js';
import { loadSecret } from './secrets-store.js';
import { checkAuth, execute, quota, loginCommands, routeAccountEmail } from './adapters.js';
import { accountLabel, accountQuotaState, isEmailLike, matchingQuotaWindows, modelFiltered, quotaApplies } from '../web/pool-state.js';
import { mergeCooldownWindows } from './quotas.js';
import { categoryPage } from './catalog.js';
import { codexControl } from './codex-control.js';
import { supportsExecution, validateMode, parseExecutionReport } from './task-protocol.js';
import { rejectionReason, noRouteMessage } from './routing.js';
import { taskKinds, toolSupport } from '../web/capabilities.js';
import { CAPABILITIES, assertDirectorRoute } from './preflight.js';
import * as director from './director.js';
import { lifecycleShape, hasLifecycle, validateHook, TaskWatchdog, terminal } from './lifecycle.js';

// CLI execution has no hard wall-clock limit; lifecycle idle timeout protects against stuck workers.
export const PROBE_TIMEOUT_SECONDS = 0;

export const taskSchema = z.object({
  prompt: z.string().trim().min(1),
  workspace: z.string().min(1).max(4096),
  kind: z.enum(['text', 'read', 'write']),
  mode: z.enum(['response', 'execute']).optional(),
  routeId: z.string().max(100).optional(),
  modelId: z.string().max(100).optional(),
  group: z.string().max(100).optional(),
  freeOnly: z.boolean().optional(),
  effort: z.string().max(100).optional(),
  clientLabel: z.string().trim().min(1).max(100).refine(value=>!/[\u0000-\u001f]/.test(value)).optional(),
  submitterDescription: z.string().trim().min(1).max(300).refine(value => !/[\u0000-\u001f]/.test(value)).optional(),
  conversationId: z.string().uuid().optional(),
  afterTaskId: z.string().uuid().optional(),
  minRemainingPercent: z.number().min(0).max(100).optional(),
  timeoutSeconds: z.number().int().min(0).max(Math.floor(2147483647 / 1000)).default(0),
  idleTimeoutSeconds: lifecycleShape.idleTimeoutSeconds.optional(),
  sessionId: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/, 'sessionId alfanümerik başlamalı ve geçerli karakterler içermeli.').optional(),
  persistSession: z.boolean().optional(),
  idempotencyKey: z.string().min(8).max(128).regex(/^[a-zA-Z0-9_.:-]+$/),
  // Director profile (owner surface only) and its declared capabilities.
  profile: z.enum(['worker', 'director']).optional(),
  capabilities: z.array(z.enum(CAPABILITIES)).max(6).optional(),
  readPaths: z.array(z.string().min(1).max(4096)).max(8).optional(),
  ...lifecycleShape,
}).strict();

// Provider cooldown windows survive a fresh quota read until their reset.
export function withCooldowns(snapshot, cached, now = Date.now()) {
  if (!snapshot || !cached?.windows?.length) return snapshot;
  const windows = mergeCooldownWindows(snapshot.windows || [], cached.windows, now);
  if (windows.length === (snapshot.windows || []).length && windows.every((window, index) => window === snapshot.windows[index])) return snapshot;
  const next = { ...snapshot, windows };
  if (['available', 'rate_limited'].includes(next.status)) {
    next.scope = next.scope || 'model';
    if (next.scope === 'model') next.status = accountQuotaState(windows, now) === 'quota_exhausted' ? 'rate_limited' : 'available';
  }
  return next;
}

export function suggestGroup(name) {
  // ponytail: model names only give starting suggestions; unknown families need owner/agent judgement or measured capability data.
  return /\b(astra|opus)\b/i.test(name) ? 'high' : /\b(luna|haiku|flash|mini)\b/i.test(name) ? 'low' : /\b(sol|sonnet)\b/i.test(name) ? 'medium' : null;
}

const sessionAdapters = new Set(['codex', 'claude', 'agy', 'opencode', 'mimo', 'zcode', 'mcode', 'qwen', 'qoder']);
const sessionKey = (routeId, sessionId) => sessionId ? JSON.stringify([routeId, sessionId]) : null;

export class Pool {
  constructor(config, store, dependencies = {}) {
    this.config = config;
    this.store = store;
    this.directory = dependencies.directory || dataDirectory();
    this.execute = dependencies.execute || execute;
    this.checkAuth = dependencies.checkAuth || checkAuth;
    this.quotaReader = dependencies.quota || quota;
    this.quotaTimeoutMs = dependencies.quotaTimeoutMs ?? 25_000;
    // Only the serving process writes learned account e-mails back to config.json.
    this.persistIdentity = dependencies.persistIdentity === true;
    this.defaultIdleTimeoutSeconds = dependencies.defaultIdleTimeoutSeconds ?? 0;
    if (!Number.isInteger(this.defaultIdleTimeoutSeconds) || this.defaultIdleTimeoutSeconds < 0 || this.defaultIdleTimeoutSeconds > 86400) throw new TypeError('defaultIdleTimeoutSeconds must be between 0 and 86400');
    this.authCacheTtlMs = dependencies.authCacheTtlMs ?? (dependencies.checkAuth ? 0 : 300_000);
    this.verifiedAuth = new Map();
    this.active = new Map();
    this.freeMemory = dependencies.freeMemory || freemem;
    this.totalMemory = dependencies.totalMemory || totalmem;
    this.queueWait = new Map();
    this.capacityTimer = null;
    this.quotaRequests = new Map();
    this.taskTokens = new Map(); // sha256(token) -> running director/preflight run
    this.probes = new Map(); // preflight task id -> in-memory probe secrets
    this.nonces = new Map(); // preflight nonce -> { probe, capability }
    this.secrets = new Map();
    this.watchdog = new TaskWatchdog(this, dependencies.watchdog);
    this.reconciliationComplete = false;
    this.closed = false;
    this.pumping = false;
    this.reconciled = this.reconcileInterrupted().catch(() => {}).finally(() => { this.reconciliationComplete = true; void this.watchdog.tick().catch(() => {}); });
  }
  // Director context configures MCP; every native task also receives its own run token.
  taskContext(request) {
    return request.profile === 'director' ? { profile: 'director', port: this.config.port, directory: this.directory, readPaths: request.readPaths || [] } : null;
  }
  preflight(input) { return director.preflight(this, input); }
  preflightStatus(input) { return director.preflightStatus(this, input); }
  preflightAck(nonce, token) { return director.preflightAck(this, nonce, token); }
  serviceAck(nonce, secret) { return director.serviceAck(this, nonce, secret); }
  submitDirector(input) { return director.submitDirector(this, input); }
  directorIdentity(input) {
    const request = taskSchema.parse({ ...input, profile: 'director', kind: 'write', mode: 'execute' });
    delete request.secretEnv;
    request.workspace = allowedWorkspace(request.workspace);
    request.readPaths = [...new Set((request.readPaths || []).map(item => allowedWorkspace(item)))].sort();
    request.capabilities = [...new Set(request.capabilities?.length ? request.capabilities : CAPABILITIES)].sort();
    return createHash('sha256').update(JSON.stringify(request)).digest('hex');
  }
  // Detect enabled routes on the same adapter that resolve to the same account email.
  // An isolated profile route always takes precedence over a shared default desktop route
  // (e.g. agy-local drifting when the user switches accounts in the Antigravity desktop app).
  duplicateRouteMap() {
    const duplicates = new Map();
    const byAdapter = new Map();
    for (const route of this.config.routes) {
      if (!route.enabled || route.api) continue;
      const rawEmail = this.store.quota(route.id)?.email || route.email;
      const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
      if (!email) continue;
      const key = `${route.adapter}\0${email}`;
      if (!byAdapter.has(key)) byAdapter.set(key, []);
      byAdapter.get(key).push(route);
    }
    for (const routes of byAdapter.values()) {
      if (routes.length < 2) continue;
      const canonical = routes.find(r => Boolean(r.profile)) || routes[0];
      for (const route of routes) {
        if (route.id !== canonical.id) duplicates.set(route.id, canonical.id);
      }
    }
    return duplicates;
  }
  models() {
    return this.config.routes.flatMap(route => route.models.filter(model => !modelFiltered(this.config.modelFilters, route.id, model.id)).flatMap(model => {
      const billing = model.billing || route.billing;
      const memberships = model.memberships ? [...model.memberships] : [{ group: model.group, effort: model.defaultEffort }];
      const activeMemberships = memberships.filter(member => this.config.categories.some(category => category.id === member.group));
      return (activeMemberships.length ? activeMemberships : [{ group: 'unassigned' }]).map(member => ({
      ...model,
      kinds: taskKinds(route, model),
      configuredKinds: model.kinds,
      toolSupport: toolSupport(route),
      toolPolicy: route.toolPolicy || 'native',
      permissionAuthority: 'native-cli',
      group: member.group,
      defaultEffort: member.effort,
      ...(member.order !== undefined ? { order: member.order } : model.order !== undefined ? { order: model.order } : {}),

      suggestedGroup: suggestGroup(`${model.id} ${model.alias}`),
      routeId: route.id,
      adapter: route.adapter,
      account: route.profile || 'default',
      enabled: route.enabled && model.enabled && model.catalogAvailable !== false,
      billing,
      autoSelect: billing === 'paid_api' ? (route.billing === 'paid_api' && route.autoSelect === true) : (route.autoSelect ?? true),
      priority: route.priority,
      protocol: route.api?.protocol || null,
      executionModes: supportsExecution(route) && taskKinds(route, model).includes('write') ? ['execute'] : [],
      baseUrl: route.api?.baseUrl || null,
    })); }));
  }
  catalogModels() {
    const activeCategoryIds = new Set(this.config.categories.map(category => category.id));
    const unique = new Map();
    for (const model of this.models()) {
      const key = JSON.stringify([model.routeId, model.id]);
      if (unique.has(key)) continue;
      const source = this.config.routes.find(route => route.id === model.routeId).models.find(item => item.id === model.id);
      unique.set(key, { ...model, group: undefined, defaultEffort: source.defaultEffort, order: source.order,
        categories: (source.memberships || []).map(member => member.group).filter(group => activeCategoryIds.has(group)) });
    }
    return [...unique.values()];
  }
  pooledModels() {
    return this.catalogModels().filter(model => model.categories.length > 0);
  }
  pools(input = {}) { return categoryPage(this, input); }
  select(request, options = {}) {
    validateMode(request);
    if (request.group && !this.config.categories.some(category => category.id === request.group))
      throw new PoolError('CATEGORY_NOT_FOUND', 'Kategori bulunamadı. pool_list_pools ile kategorileri sorgulayın.');
    const activeByRoute = new Map();
    for (const [taskId, handle] of this.active) {
      if (options.excludeTaskId && taskId === options.excludeTaskId) continue;
      if (handle?.routeId) activeByRoute.set(handle.routeId, (activeByRoute.get(handle.routeId) || 0) + 1);
    }
    const quotaBucket = model => {
      const snap = this.store.quota(model.routeId);
      const observed = snap ? Date.parse(snap.observedAt) : NaN;
      // Ranking uses the last known quota (up to 6h old) so a route whose cache aged past 60s is not
      // pushed behind every fresh route (this starved codex behind agy alphabetically). Admission
      // (rejectionReason) still trusts only fresh snapshots.
      if (!snap || !Number.isFinite(observed) || Date.now() - observed >= 6 * 3600_000) return 0;
      if (snap.status === 'auth_required' || snap.status === 'verification_required') return -2;
      const wins = matchingQuotaWindows(snap, model.id, Date.now(), model.billing, { ranking: true }).filter(w => Number.isFinite(w.remainingPercent));
      if (!wins.length) {
        return snap.status === 'rate_limited' && snap.scope !== 'model' ? -1 : 0;
      }
      const left = w => {
        const reset = typeof w.resetsAt === 'number' ? (w.resetsAt < 1e12 ? w.resetsAt * 1000 : w.resetsAt) : Date.parse(w.resetsAt);
        return Number.isFinite(reset) && reset <= Date.now() ? 100 : w.remainingPercent; // window already reset
      };
      const minLeft = Math.min(...wins.map(left));
      // Known exhausted (0%) must rank strictly below available/unknown routes (0), while
      // any positive remaining quota (including sub-1% such as 0.84%) stays in 1..100.
      if (minLeft <= 0) return -1;
      const adjusted = minLeft - (activeByRoute.get(model.routeId) || 0) * 3;
      return Math.max(1, Math.floor(adjusted));
    };
    const rejected = new Map();
    const duplicateRoutes = this.duplicateRouteMap();
    const rawSourceModels = request.group
      ? this.models().filter(model => model.group === request.group)
      : options.allowCatalog
        ? this.catalogModels()
        : this.pooledModels();
    const sourceModels = options.allowCatalog
      ? rawSourceModels
      : rawSourceModels.filter(model => model.enabled);
    const matches = sourceModels.filter(model => {
      if ((request.routeId && model.routeId !== request.routeId) || (request.modelId && model.id !== request.modelId) || (request.group && model.group !== request.group)) return false;
      if (!request.routeId && duplicateRoutes.has(model.routeId)) return false;
      const snapshot = options.ignoreQuota ? null : this.store.quota(model.routeId);
      const route = this.config.routes.find(r => r.id === model.routeId);
      const reason = rejectionReason(model, route, snapshot, request, activeByRoute.get(model.routeId) || 0, Boolean(options.allowCatalog));
      if (reason) rejected.set(reason, (rejected.get(reason) || 0) + 1);
      return !reason; })
      .map(model => ({
        model,
        tier: nonMeteredBillings.has(model.billing) ? 0 : 1,
        remBucket: quotaBucket(model),
        load: activeByRoute.get(model.routeId) || 0,
        order: Number.isInteger(model.order) ? model.order : 999999,
      }))
      .sort((a, b) => {
        if (a.tier !== b.tier) return a.tier - b.tier;
        if (a.model.priority !== b.model.priority) return a.model.priority - b.model.priority;
        if (a.remBucket !== b.remBucket) return b.remBucket - a.remBucket;
        if (a.load !== b.load) return a.load - b.load;
        if (a.order !== b.order) return a.order - b.order;
        return a.model.routeId.localeCompare(b.model.routeId) || a.model.id.localeCompare(b.model.id);
      })
      .map(entry => entry.model);
    if (!matches.length) {
      if (!rejected.size && !options.allowCatalog && (request.modelId || (request.routeId && !request.group))) {
        const inCatalog = this.catalogModels().some(model => model.enabled &&
          (!request.routeId || model.routeId === request.routeId) &&
          (!request.modelId || model.id === request.modelId) &&
          (request.routeId || !duplicateRoutes.has(model.routeId)));
        if (inCatalog) {
          throw new PoolError(
            'MODEL_NOT_IN_POOL',
            request.group
              ? `İstenen model "${request.group}" havuz kategorisinde değil. İstenen kategori kuralı geçerlidir; pool_list_pools ile "${request.group}" üyelerini sorgulayın.`
              : 'İstenen model hiçbir havuz kategorisine eklenmemiş. Dış ajanlar yalnızca havuzdaki modelleri kullanabilir; pool_list_pools ile havuzları sorgulayın.',
          );
        }
      }
      throw new PoolError('NO_ROUTE', noRouteMessage(request, rejected));
    }
    return { selected: matches[0], alternatives: matches.slice(1), reason: 'Önce abonelik, token planı ve ücretsiz modeller tercih edilir; ücretli API yalnızca açıkça seçildiğinde veya otomatik seçime izin verildiğinde kullanılır.' };
  }
  async getQuota(routeId, force = false) {
    const route = this.config.routes.find(r => r.id === routeId);
    if (!route) throw new PoolError('NOT_FOUND', 'Bağlantı bulunamadı.');
    const cached = this.store.quota(routeId);
    if (!force && cached && Date.now() - Date.parse(cached.observedAt) < 15_000) return cached;
    if (this.quotaRequests.has(routeId)) return this.quotaRequests.get(routeId);
    const request = (async () => {
      const cwd = this.directory;
      const probe = (async () => {
        if (route.adapter === 'codex' && !route.api) {
          const email = routeAccountEmail(route, this.directory);
          const emailExtra = email ? { email } : {};
          try { return { ...(await codexControl(route, cwd, this.config.python, 'quotas', this.directory)), adapter: route.adapter, billing: route.billing, loginCommand: loginCommands.codex, ...emailExtra }; }
          catch {
            let authSnap = null;
            try { await this.checkAuth(route, cwd, this.config.python, this.directory); }
            catch (error) {
              if (error.code !== 'AUTH_REQUIRED') throw error;
              authSnap = { connection: route.id, status: 'auth_required', windows: [], observedAt: new Date().toISOString(), loginCommand: loginCommands.codex, ...emailExtra };
            }
            return authSnap || (cached?.windows?.length ? { ...cached, ...emailExtra } : { connection: route.id, status: 'unknown', windows: [], observedAt: new Date().toISOString(), loginCommand: loginCommands.codex, ...emailExtra });
          }
        }
        return this.quotaReader(route, cwd, this.config.python, this.directory);
      })();
      let snapshot;
      if (this.quotaTimeoutMs > 0) {
        let timer;
        const timedOut = Symbol('quota_timeout');
        // Referenced on purpose: a caller is awaiting this race; an unreferenced
        // timer lets the event loop drain first and orphans the awaiter forever
        // (single-shot CLI runs without a listening server).
        const winner = await Promise.race([
          probe,
          new Promise(resolve => { timer = setTimeout(() => resolve(timedOut), this.quotaTimeoutMs); }),
        ]).finally(() => clearTimeout(timer));
        if (winner === timedOut) {
          // Expired probes have no write authority. Promise.race handles late failures.
          snapshot = cached?.windows?.length
            ? { ...cached, observedAt: cached.observedAt, stale: true, networkError: true, note: 'Canlı kota sorgusu zaman aşımına uğradı; önbellekteki son değer döndürüldü.' }
            : { connection: route.id, adapter: route.adapter, billing: route.billing, status: 'unknown', windows: [], observedAt: cached?.observedAt || new Date().toISOString(), stale: true, networkError: true, loginCommand: loginCommands[route.adapter], note: 'Canlı kota sorgusu zaman aşımına uğradı.' };
          return snapshot;
        }
        snapshot = winner;
      } else {
        snapshot = await probe;
      }
      // A real run, login or route replacement can supersede a pending probe.
      const current = this.store.quota(routeId);
      if (this.routeFor({ routeId }) !== route || JSON.stringify(current) !== JSON.stringify(cached)) {
        return current || { connection: routeId, status: 'unknown', stale: true, windows: [] };
      }
      if (snapshot.networkError && !snapshot.windows?.length && cached?.windows?.length) {
        snapshot = {
          ...cached,
          observedAt: cached.observedAt,
          stale: true,
          networkError: true,
          note: snapshot.note || cached.note,
        };
      }
      if (route.adapter === 'qwen' && snapshot.auth === 'verified' && cached?.source === 'cli-run-rejection' &&
          Date.now() - Date.parse(cached.observedAt) < 5 * 60_000) {
        snapshot = { ...snapshot, status: 'unknown', lastRejectedAt: cached.observedAt, lastRejectedModel: cached.modelId,
          note: `${snapshot.note || ''} Son CLI çağrısı${cached.modelId ? ` (${cached.modelId})` : ''} kota nedeniyle reddedildi; bu geçmiş sonuç kalan kotayı ölçmez.`.trim() };
      }
      snapshot = withCooldowns(snapshot, cached);
      this.store.saveQuota(routeId, snapshot);
      this.rememberIdentity(route, snapshot.email);
      return snapshot;
    })();
    this.quotaRequests.set(routeId, request);
    try { return await request; } finally { this.quotaRequests.delete(routeId); }
  }
  async selectLive(request, { allowStaleRefresh = false, maxWaitMs = 0, allowCatalog = false } = {}) {
    validateMode(request);
    const duplicates = request.routeId ? null : this.duplicateRouteMap();
    const candidates = this.models().filter(model => !duplicates?.has(model.routeId) &&
      (allowCatalog || model.group !== 'unassigned') &&
      (!request.group || model.group === request.group) && (!request.routeId || model.routeId === request.routeId) &&
      (!request.modelId || model.id === request.modelId) &&
      !rejectionReason(model, this.routeFor(model), null, request));
    const routes = new Set(candidates.map(model => model.routeId));
    // Unsupported/offline quota probes stay unknown; never invent a balance.
    const now = Date.now();
    const toAwait = [];
    for (const id of routes) {
      const cached = this.store.quota(id);
      const age = cached?.observedAt ? now - Date.parse(cached.observedAt) : Infinity;
      const pinned = Boolean(request.routeId && request.modelId);
      const blockedCache = ['auth_required', 'verification_required', 'rate_limited'].includes(cached?.status);
      if (blockedCache) {
        // Re-probe pinned routes immediately (e.g. right after login/reset); for unpinned
        // selection honor the 15s cache so logged-out/rate-limited routes do not stall every call.
        if (pinned || !allowStaleRefresh || age >= 15_000) {
          toAwait.push(this.getQuota(id, true));
        }
        continue;
      }
      if (allowStaleRefresh && cached) {
        // Free/local informational routes carry no numeric quota windows; background maintenance
        // owns their inventory refresh so task admission never spawns extra subprocesses.
        const isFreshInformational = Boolean(
          cached.informational
          && ['available', 'unknown'].includes(cached.status)
          && !cached.windows?.length
          && !cached.stale
          && !cached.networkError
          && age < 600_000,
        );
        // Use any non-blocked cached snapshot immediately (0 ms admission wait); refresh numeric
        // quotas asynchronously in the background when aged >= 60s (or >= 15s for pinned routes).
        if (!isFreshInformational && age >= (pinned ? 15_000 : 60_000)) {
          void this.getQuota(id).catch(() => {});
        }
        continue;
      }
      toAwait.push(this.getQuota(id));
    }
    if (toAwait.length) {
      const work = Promise.allSettled(toAwait);
      if (maxWaitMs > 0) {
        let timer;
        // Referenced like getQuota's race timer: submission awaits this race.
        await Promise.race([
          work,
          new Promise(resolve => { timer = setTimeout(resolve, maxWaitMs); }),
        ]);
        clearTimeout(timer);
      } else {
        await work;
      }
    }
    return this.select(request, { allowCatalog });
  }
  async probeModel(input) {
    if (!input || typeof input.routeId!=='string' || typeof input.modelId!=='string' || Object.keys(input).some(key=>!['routeId','modelId','group','effort'].includes(key))) throw new PoolError('INVALID_REQUEST','Geçerli bir model seçin.');
    const root=path.join(this.directory,'probes');mkdirSync(root,{recursive:true});
    if(lstatSync(root).isSymbolicLink())throw new PoolError('UNSAFE_DATA_DIRECTORY','Test klasörü bağlantı olamaz.');
    const workspace=mkdtempSync(path.join(root,'model-'));
    return this.submitLive({...input,prompt:'Reply with exactly OK. Do not use tools or modify files.',workspace,kind:'text',timeoutSeconds:PROBE_TIMEOUT_SECONDS,clientLabel:'Model testi',idempotencyKey:`probe-${randomUUID()}`},true);
  }
  async submitLive(input, probe = false, options = {}) {
    const receivedAt = new Date().toISOString();
    const request = taskSchema.parse({ ...input, idleTimeoutSeconds: input.idleTimeoutSeconds ?? this.defaultIdleTimeoutSeconds });
    if (request.profile === 'director' && !options.owner) throw new PoolError('OWNER_ONLY', 'Director tasks require the owner surface.');
    allowedWorkspace(request.workspace, probe?[path.join(this.directory,'probes')]:undefined);
    if (!request.afterTaskId && !request.conversationId && !this.store.byKey(request.idempotencyKey)) {
      await this.selectLive(request, { allowStaleRefresh: true, maxWaitMs: 2500, allowCatalog: Boolean(probe) });
    }
    return this.submit(input, probe, { ...options, receivedAt });
  }
  sessionStatus(task, request, reported, detail) {
    if (task.state === 'cancelled' && request.afterTaskId && !request.sessionId && !reported) return 'skipped';
    if (task.error === 'SESSION_UNAVAILABLE' ||
        (task.state === 'failed' && task.error !== 'AUTH_REQUIRED' &&
          /(?:session|conversation|thread).{0,32}(expired|not found|invalid|no longer exists)/i.test(detail || ''))) return 'unavailable';
    if (request.sessionId && reported) return request.sessionId === reported ? 'confirmed' : 'changed';
    if (reported) return 'created';
    if (!terminal(task.state)) return request.afterTaskId || request.sessionId ? 'pending' : 'starting';
    return request.sessionId ? 'unconfirmed' : 'unavailable';
  }
  resumeAnchor(task) {
    // A cancelled queued turn never reached the CLI. Its predecessor may
    // still be running and may not have announced a session ID yet.
    while (task?.state === 'cancelled') {
      const request = JSON.parse(task.request);
      if (!request.afterTaskId || request.sessionId || this.store.sessionId(task.id)) break;
      task = this.store.get(request.afterTaskId);
    }
    return task;
  }
  priorSession(task) {
    while (task) {
      const request = JSON.parse(task.request);
      const reported = this.store.sessionId(task.id);
      const status = this.sessionStatus(task, request, reported, this.store.errorDetail(task.id));
      if (status === 'changed' || (status === 'unavailable' && (reported || request.sessionId || task.error === 'SESSION_UNAVAILABLE'))) return null;
      const id = reported || request.sessionId;
      if (id) return id;
      task = request.afterTaskId && this.store.get(request.afterTaskId);
    }
    return null;
  }
  prepareFollowup(request, parent) {
    const previous = this.store.get(request.afterTaskId);
    if (!previous) throw new PoolError('NOT_FOUND', 'Önceki görev bulunamadı.');
    const prior = JSON.parse(previous.request);
    if (parent && prior.parentTaskId !== parent.taskId) {
      throw new PoolError('OWNER_ONLY', 'Çalışan ajan yalnızca kendi oluşturduğu görevleri devam ettirebilir.');
    }
    const route = this.routeFor(prior);
    if (!route || !sessionAdapters.has(route.adapter) || route.argsTemplate || prior.probe || prior.preflight
        || prior.profile === 'director' || request.profile === 'director') {
      throw new PoolError('SESSION_UNSUPPORTED', 'Bu görev native oturum devamını desteklemiyor.');
    }
    if (request.workspace !== prior.workspace || request.kind !== prior.kind
        || (request.mode || '') !== (prior.mode || '') || request.sessionId
        || (request.group && prior.group && request.group !== prior.group)
        || (request.routeId && request.routeId !== prior.routeId)
        || (request.modelId && request.modelId !== prior.modelId)) {
      throw new PoolError('SESSION_SCOPE_CHANGED', 'Takip mesajı önceki görevin projesini, çalışma türünü, bağlantısını ve modelini kullanır.');
    }
    const anchor = this.resumeAnchor(previous);
    if (!anchor || (terminal(anchor.state) && !this.priorSession(anchor))) {
      throw new PoolError('SESSION_UNAVAILABLE', 'Önceki CLI oturumu bulunamadı veya değişti. Yeni bir sohbet açın.');
    }
    request.routeId = prior.routeId;
    request.modelId = prior.modelId;
    if (prior.group) request.group = prior.group;
    if (prior.effort && !request.effort) request.effort = prior.effort;
    if (prior.freeOnly) request.freeOnly = true;
    request.conversationId = prior.conversationId || previous.id;
    return prior.billing;
  }
  submit(input, probe = false, options = {}) {
    const receivedAt = options.receivedAt || new Date().toISOString();
    if (this.closed) throw new PoolError('SHUTTING_DOWN', 'Havuz kapanıyor. Yeniden bağlanın.');
    const request = taskSchema.parse({ ...input, idleTimeoutSeconds: input.idleTimeoutSeconds ?? this.defaultIdleTimeoutSeconds });
    const secretEnv = request.secretEnv;
    delete request.secretEnv;
    if (hasLifecycle(input) && request.profile !== 'director') throw new PoolError('INVALID_REQUEST', 'Lifecycle options require profile: director.');
    if (hasLifecycle(input) && !options.owner) throw new PoolError('OWNER_ONLY', 'Director lifecycle options require the owner surface.');
    validateHook(request.onExit);
    if (secretEnv && Object.keys(secretEnv).length) request.requiresSecrets = true;
    if (request.profile === 'director') {
      if (!options.owner) throw new PoolError('OWNER_ONLY', 'Director tasks require the owner surface.');
      if (request.kind !== 'write' || request.mode !== 'execute') throw new PoolError('INVALID_REQUEST', 'A director task needs kind: write and mode: execute.');
    } else if (request.capabilities || request.readPaths) throw new PoolError('INVALID_REQUEST', 'capabilities/readPaths apply only to director tasks.');
    request.workspace = allowedWorkspace(request.workspace, probe?[path.join(this.directory,'probes')]:undefined);
    const parent = director.linkedDirector(this, options.taskToken);
    const fingerprint = createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(request).filter(([key]) => key !== 'requiresSecrets')))).digest('hex');
    const existing = this.store.byKey(request.idempotencyKey);
    if (existing) {
      if (existing.fingerprint !== fingerprint) throw new PoolError('IDEMPOTENCY_CONFLICT', 'Aynı istek anahtarı farklı içerikle kullanıldı. Yeni bir anahtar seçin.');
      return this.get(existing.id);
    }
    // Resolve only after the idempotency check. A retry must not follow itself.
    // No await between choosing the latest turn and inserting its successor.
    if (request.conversationId) {
      if (request.afterTaskId || request.sessionId) throw new PoolError('INVALID_REQUEST', 'Sohbet kimliği tek başına kullanılmalıdır.');
      const last = this.store.lastTurn(request.conversationId);
      if (!last) throw new PoolError('NOT_FOUND', 'Sohbet kaydı bulunamadı. Yeni bir sohbet başlatın.');
      request.afterTaskId = last.id;
    }
    const previousBilling = request.afterTaskId ? this.prepareFollowup(request, parent) : null;
    const model = this.select(request, { allowCatalog: Boolean(probe) }).selected;
    if (request.afterTaskId && model.billing === 'paid_api' && previousBilling !== 'paid_api') {
      throw new PoolError('PAID_ROUTE_DENIED', 'Takip mesajı ücretli API rotasına kendiliğinden geçemez.');
    }
    if (request.profile === 'director') assertDirectorRoute(this.routeFor({ routeId: model.routeId }));
    if (parent) director.checkLinkedWorker(this, parent, request, model);
    request.routeId = model.routeId;
    request.modelId = model.id;
    request.billing = model.billing;
    if (request.group) request.group = model.group;
    request.effort = request.effort || model.defaultEffort;
    if(probe)request.probe=true;
    if (parent) request.parentTaskId = parent.taskId;
    if (options.preflight) request.preflight = true;
    if (options.directorIdentity) request.directorIdentity = options.directorIdentity;
    const id = randomUUID();
    request.conversationId ||= id;
    request.persistSession ??= !probe && !options.preflight;
    const row = { id, receivedAt, key: request.idempotencyKey, fingerprint, workspace: request.workspace, request };
    this.store.insert(row);
    if (request.requiresSecrets) this.secrets.set(row.id, secretEnv);
    this.schedule();
    return this.get(row.id);
  }
  taskTimes(task) {
    const { lastActivity, ...marks } = this.store.timing(task.id);
    const completedAt = terminal(task.state) ? task.updated : null;
    const handle = !completedAt ? this.active.get(task.id) : null;
    const liveOutputAt = handle?.lastOutput != null ? new Date(handle.lastOutput).toISOString() : null;
    const lastOutputAt = liveOutputAt && (!marks.lastOutputAt || liveOutputAt > marks.lastOutputAt) ? liveOutputAt : marks.lastOutputAt;
    const effectiveLastActivity = liveOutputAt && (!lastActivity || liveOutputAt > lastActivity) ? liveOutputAt : (lastActivity || task.created);
    const nowIso = !completedAt ? new Date().toISOString() : null;
    const delta = (from, to) => {
      const ms = Date.parse(to) - Date.parse(from);
      return Number.isFinite(ms) && ms >= 0 ? ms : null;
    };
    return { completedAt, lastActivity: effectiveLastActivity, timing: {
      ...marks,
      lastOutputAt,
      admissionMs: delta(marks.receivedAt, task.created),
      queueMs: delta(task.created, marks.startingAt),
      setupMs: delta(marks.startingAt, marks.runningAt),
      firstOutputMs: delta(marks.runningAt, marks.firstOutputAt),
      runMs: delta(marks.runningAt, completedAt),
      ...(!completedAt ? { elapsedMs: delta(marks.receivedAt || task.created, nowIso), silentMs: delta(effectiveLastActivity, nowIso) } : {}),
      totalMs: delta(marks.receivedAt || task.created, completedAt),
    } };
  }
  get(id, after = 0) {
    const task = this.store.get(id);
    if (!task) throw new PoolError('NOT_FOUND', 'Görev bulunamadı. Görev kimliğini kontrol edin.');
    const request = JSON.parse(task.request);
    const events = this.store.events(id, after);
    const reportedModel = this.store.reportedModel(id);
    const reportedSession = this.store.sessionId(id);
    const sessionId = reportedSession || request.sessionId || null;
    const errorDetail = this.store.errorDetail(id);
    const sessionStatus = this.sessionStatus(task, request, reportedSession, errorDetail);
    const report = request.mode === 'execute' && task.result ? parseExecutionReport(task.result) : null;
    const originalError = this.store.originalError(id);
    const times = this.taskTimes(task);
    const handle = this.active.get(id);
    const queue = this.queueWait.get(id);
    const settled = terminal(task.state);
    return { notifications: this.store.notifications(task.id), profile: request.profile || 'worker', parentTaskId: request.parentTaskId || null, preflight: request.preflight ? this.store.preflightForTask(task.id) : undefined, id: task.id, conversationId: request.conversationId || task.id, afterTaskId: request.afterTaskId || null, state: task.state, mode: request.mode || null, report, billing: request.billing, routeId: request.routeId, ...(request.routeId ? { accountLabel: this.accountLabel(request.routeId) } : {}), modelId: request.modelId, reportedModel, sessionId, sessionStatus, queueReason: queue?.reason || null, blockedBy: queue?.taskId || null, group: request.group, effort: request.effort || null, clientLabel: request.clientLabel || null, submitterDescription: request.submitterDescription || null, historyExpired:Boolean(request.historyExpired), kind: request.kind, workspace: request.workspace, prompt: request.prompt || null, created: task.created, updated: task.updated, ...times, timeoutSeconds: request.timeoutSeconds ?? 0, idleTimeoutSeconds: request.idleTimeoutSeconds ?? this.defaultIdleTimeoutSeconds, result: task.result, error: task.error, ...(originalError ? { originalError } : {}), errorDetail, events, processState: handle?.run ? (handle.cancelled ? 'cancelling' : 'supervised') : handle ? 'starting' : 'none', outcomeVerified: settled && !['INTERRUPTED', 'INVALID_RESULT', 'PROTOCOL_ERROR'].includes(task.error), progressUnknown: task.state === 'running' && this.watchdog.now() - Date.parse(times.lastActivity) >= 300_000 };
  }
  findByKey(key) {
    const task = this.store.byKey(key);
    if (!task) throw new PoolError('NOT_FOUND', 'Bu istek anahtarına ait kayıtlı görev yok.');
    return this.get(task.id);
  }
  followUp(id, input, options = {}) {
    if (Boolean(id) === Boolean(input.conversationId)) throw new PoolError('INVALID_REQUEST', 'taskId veya conversationId alanlarından yalnız birini belirtin.');
    const row = id ? this.store.get(id) : this.store.lastTurn(input.conversationId);
    if (!row) throw new PoolError('NOT_FOUND', 'Sohbet veya önceki görev bulunamadı.');
    const prior = JSON.parse(row.request);
    return this.submitLive({ ...input, ...(id ? { afterTaskId: id } : {}), workspace: prior.workspace, kind: prior.kind,
      ...(prior.mode ? { mode: prior.mode } : {}), ...(prior.group ? { group: prior.group } : {}),
    }, false, options);
  }
  async deleteTask(id) {
    const task = this.store.get(id);
    if (!task) throw new PoolError('NOT_FOUND', 'Görev bulunamadı.');
    if (this.store.hasWaitingFollowup(id)) throw new PoolError('TASK_IN_USE', 'Önce sıradaki takip mesajlarını iptal edin.');
    if (!terminal(task.state)) this.cancel(id);
    await this.active.get(id)?.done;
    const result = this.store.deleteTask(id);
    if (!result.removed) throw new PoolError('TASK_IN_USE', 'Görev, bekleyen bir takip mesajı veya devam eden işlem tarafından kullanılıyor.');
    return result;
  }
  resourceStatus() {
    return { active: this.active.size, waiting: this.store.queued().length,
      freeMemoryMiB: Math.round(this.freeMemory() / 1024 ** 2),
      maxActiveTasks: this.config.maxActiveTasks ?? 500, minFreeMemoryMiB: this.config.minFreeMemoryMiB ?? 1024,
      estimatedTaskMemoryMiB: this.config.estimatedTaskMemoryMiB ?? 128,
      history: this.store.resourceUsage() };
  }
  artifact(id, file) {
    const task = this.get(id);
    if (!task.report?.files.some(item => item.path === file)) {
      throw new PoolError('NOT_FOUND', 'Dosya bu görevin raporunda yer almıyor.');
    }
    return readWorkspaceArtifact(task.workspace, file, this.directory);
  }
  list(limit = 50, offset = 0, activeFirst = false) {
    return this.store.list(limit, offset, activeFirst).map(task => ({ ...task, ...this.taskTimes(task),
      ...(task.routeId ? { accountLabel: this.accountLabel(task.routeId) } : {}),
      queueReason: this.queueWait.get(task.id)?.reason || null,
      blockedBy: this.queueWait.get(task.id)?.taskId || null,
    }));
  }
  cancel(id, reason = 'CANCELLED') {
    const task = this.store.get(id);
    if (!task) throw new PoolError('NOT_FOUND', 'Görev bulunamadı.');
    if (task.state === 'queued') { director.failQueuedPreflight(this, id, reason); this.store.update(id, 'cancelled', null, reason); this.queueWait.delete(id); this.secrets.delete(id); void this.watchdog.tick().catch(() => {}); this.schedule(); }
    else if (['starting', 'running', 'cancelling'].includes(task.state)) {
      const handle = this.active.get(id);
      if (!handle) {
        director.failQueuedPreflight(this, id, reason);
        this.store.update(id, 'cancelled', null, reason);
        this.queueWait.delete(id);
        this.secrets.delete(id);
        void this.watchdog.tick().catch(() => {});
        this.schedule();
      } else {
        if (task.state !== 'cancelling') this.store.update(id, 'cancelling');
        handle.cancelled = true;
        handle.cancelReason ||= reason;
        handle.abort?.abort();
        handle.run?.cancel(handle.cancelReason);
      }
    }
    return this.get(id);
  }
  resolveInspected(input) {
    const { taskId, note } = z.object({ taskId: z.string().uuid(), reviewed: z.literal(true), note: z.string().trim().min(1).max(600) }).strict().parse(input);
    const task = this.store.get(taskId);
    if (!task) throw new PoolError('NOT_FOUND', 'Görev bulunamadı.');
    if (task.state !== 'needs_review' || this.active.has(taskId)) throw new PoolError('INVALID_STATE', 'Yalnızca durmuş ve dosyaları incelenmiş görev çözümlenebilir.');
    if (task.error && task.error !== 'MANUALLY_RESOLVED') this.store.event(taskId, 'original_error', task.error);
    this.store.event(taskId, 'review_resolution', note);
    this.store.update(taskId, 'failed', task.result, 'MANUALLY_RESOLVED');
    this.schedule();
    return this.get(taskId);
  }
  schedule() {
    if (this.closed || this.pumping) return;
    this.pumping = true;
    queueMicrotask(() => {
      this.pumping = false;
      if (this.closed) return;
      let queued;
      try { queued = this.store.queued(); } catch {
        this.closed = true; // A storage fault stops admission; never claim an unpersisted success.
        for (const handle of this.active.values()) handle.run?.cancel('STORAGE_FAILED');
        return;
      }
      for (const task of queued) {
        let request;
        try { request = JSON.parse(task.request); } catch {
          try { this.store.update(task.id, 'failed', null, 'INVALID_REQUEST'); } catch { /* ignore */ }
          continue;
        }
        try {
          this.queueWait.delete(task.id);
          const previous = request.afterTaskId && this.resumeAnchor(this.store.get(request.afterTaskId));
          if (previous && (!terminal(previous.state) || this.active.has(previous.id))) {
            this.queueWait.set(task.id, { reason: 'SESSION_BUSY', taskId: previous.id });
            continue;
          }
          if (request.afterTaskId) {
            request.sessionId = previous && this.priorSession(previous);
            if (!request.sessionId) { this.store.update(task.id, 'failed', null, 'SESSION_UNAVAILABLE'); continue; }
          }
          const key = sessionKey(request.routeId, request.sessionId);
          const conversationId = request.conversationId || task.id;
          const blocker = [...this.active.entries()].find(([, handle]) =>
            handle.conversationId === conversationId || (key && handle.sessionKey === key));
          if (blocker) {
            this.queueWait.set(task.id, { reason: 'SESSION_BUSY', taskId: blocker[0] });
            continue;
          }
          const limit = this.config.maxActiveTasks ?? 500;
          const reserve = (this.config.minFreeMemoryMiB ?? 1024) * 1024 ** 2;
          const footprint = (this.config.estimatedTaskMemoryMiB ?? 128) * 1024 ** 2;
          const memoryLimit = footprint ? Math.max(1, Math.floor((this.totalMemory() - reserve) / footprint)) : limit;
          if (this.active.size >= limit || (this.active.size > 0 && (this.active.size >= memoryLimit || this.freeMemory() < reserve))) {
            this.queueWait.set(task.id, { reason: this.active.size >= limit ? 'CAPACITY_LIMIT' : 'MEMORY_PRESSURE' });
            if (this.active.size < limit && !this.capacityTimer) {
              this.capacityTimer = setTimeout(() => { this.capacityTimer = null; this.schedule(); }, 2000);
              this.capacityTimer.unref();
            }
            continue;
          }
          const route = this.config.routes.find(r => r.id === request.routeId);
          if (!route || !route.enabled) { director.failQueuedPreflight(this, task.id, 'ROUTE_DISABLED'); this.store.update(task.id, 'failed', null, 'ROUTE_DISABLED'); void this.watchdog.tick().catch(() => {}); continue; }
          if (request.startDeadlineSeconds && this.watchdog.now() - Date.parse(task.created) >= request.startDeadlineSeconds * 1000) { this.cancel(task.id, 'START_TIMEOUT'); continue; }
          if (request.requiresSecrets && !this.secrets.has(task.id)) { this.store.update(task.id, 'failed', null, 'SECRET_LOST'); void this.watchdog.tick().catch(() => {}); continue; }
          if (request.afterTaskId) this.store.bindSession(task.id, request);
          this.store.update(task.id, 'starting');
          const handle = { routeId: route.id, conversationId, sessionKey: key, cancelled: false, run: null, abort: new AbortController() };
          this.active.set(task.id, handle);
          handle.done = this.run(task, request, route, handle);
        } catch {
          this.closed = true; // A storage fault stops admission; never claim an unpersisted success.
          for (const handle of this.active.values()) handle.run?.cancel('STORAGE_FAILED');
          break;
        }
      }
    });
  }
  authCacheKey(route, model) {
    return `${route.id}|${route.billing}|${route.trustedSettings ? 1 : 0}|${route.profile || ''}|${route.runtime || ''}|${route.api?.secretRef || ''}|${route.adapter === 'qwen' ? (model?.id || '') : ''}`;
  }
  async verifyRouteAuth(route, workspace, model) {
    const key = this.authCacheKey(route, model);
    if (this.authCacheTtlMs > 0) {
      const verifiedAt = this.verifiedAuth.get(key);
      if (verifiedAt && Date.now() - verifiedAt < this.authCacheTtlMs) return;
    }
    await this.checkAuth(route, workspace, this.config.python, this.directory, model);
    if (this.authCacheTtlMs > 0) this.verifiedAuth.set(key, Date.now());
    if (this.store.quota(route.id)?.status === 'auth_required') {
      try { this.store.deleteQuota(route.id); } catch { /* best-effort */ }
      void this.getQuota(route.id, true).catch(() => {});
    }
  }
  async run(task, request, route, handle) {
    try {
      request.workspace = allowedWorkspace(request.workspace, request.probe?[path.join(this.directory,'probes')]:undefined);
      const model = this.select(request, { excludeTaskId: task.id, allowCatalog: Boolean(request.probe) }).selected;
      if (model.billing === 'paid_api' && request.billing !== 'paid_api') {
        throw new PoolError('PAID_ROUTE_DENIED', 'Bekleyen görev ücretli API rotasına kendiliğinden geçemez.');
      }
      const authCheck = this.verifyRouteAuth(route, request.workspace, model);
      if (handle.abort && !handle.cancelled) {
        let onAbort;
        try {
          await Promise.race([
            authCheck,
            new Promise(resolve => {
              onAbort = resolve;
              handle.abort.signal.addEventListener('abort', onAbort, { once: true });
            }),
          ]);
        } finally {
          if (onAbort) handle.abort.signal.removeEventListener('abort', onAbort);
          if (handle.cancelled) void authCheck.catch(() => {});
        }
      } else if (!handle.cancelled) {
        await authCheck;
      }
      if (handle.cancelled || this.closed) { director.failQueuedPreflight(this, task.id, handle.cancelReason || 'CANCELLED'); this.store.update(task.id, 'cancelled', null, handle.cancelReason || 'CANCELLED'); return; }
      const context = this.taskContext(request) || { directory: this.directory };
      context.secretEnv = this.secrets.get(task.id) || {};
      if (request.requiresSecrets && !this.secrets.has(task.id)) throw new PoolError('SECRET_LOST', 'Task secrets were lost on service restart.');
      context.onActivity = () => {
        handle.activity = this.watchdog.now();
        handle.lastOutput = handle.activity;
        if (handle.lastActivityWrite == null || handle.activity - handle.lastActivityWrite >= 1000) {
          this.store.recordActivity(task.id, new Date(handle.activity).toISOString());
          handle.lastActivityWrite = handle.activity;
        }
      };
      await director.beforeRun(this, task.id, request, context, handle);
      const redactToken = handle.redact;
      const secrets = Object.values(context.secretEnv).filter(secret => typeof secret === 'string' && secret.length >= 6);
      if (route.api?.secretRef) {
        try { const apiKey = loadSecret(this.directory, route.api.secretRef); if (apiKey && apiKey.length >= 6) secrets.push(apiKey); } catch { /* validated later by adapter */ }
      }
      handle.redact = text => typeof text === 'string' ? redact(secrets.reduce((value, secret) => value.split(secret).join('[SECRET]'), redactToken(text))) : text;
      if (handle.cancelled || this.closed) throw new PoolError(handle.cancelReason || 'CANCELLED', 'Görev başlamadan iptal edildi.');
      this.store.update(task.id, 'running');
      handle.startedAt = this.watchdog.now();
      handle.activity = handle.startedAt;
      let events = 0;
      handle.run = this.execute(route, model, request, this.config.python, detail => {
        handle.activity = this.watchdog.now();
        if (typeof detail === 'string' && detail.startsWith('session:')) {
          const sid = detail.slice(8).trim();
          if (sid && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(sid)) {
            handle.sessionKey = sessionKey(route.id, sid);
            this.store.event(task.id, 'session', handle.redact ? handle.redact(sid) : sid);
          }
          return;
        }
        if (events++ < 400) this.store.event(task.id, 'progress', handle.redact ? handle.redact(detail) : detail);
      }, this.directory, context);
      const outcome = await handle.run.done;
      // Flush the last line even when it arrived within the same throttling window.
      if (handle.lastOutput != null && handle.lastOutput !== handle.lastActivityWrite)
        this.store.recordActivity(task.id, new Date(handle.lastOutput).toISOString());
      if (handle.redact) { if (outcome.result) outcome.result = handle.redact(outcome.result); if (outcome.detail) outcome.detail = handle.redact(outcome.detail); }
      if (outcome.detail) this.store.event(task.id, 'error_detail', outcome.detail);
      if (outcome.error === 'QUOTA_EXHAUSTED') {
        const previous = this.store.quota(route.id);
        if (route.adapter === 'qwen') {
          this.store.saveQuota(route.id, {
            connection: route.id, adapter: route.adapter, billing: route.billing,
            status: 'unknown', auth: previous?.auth || 'credentials_present', windows: [],
            source: 'cli-run-rejection', observedAt: new Date().toISOString(), modelId: model.id,
            note: 'Son gerçek CLI çağrısı sağlayıcı tarafından kota/kredi nedeniyle reddedildi; kalan kota yüzdesi bilinmiyor.',
          });
        } else if (outcome.cooldown) {
          // Third-party / individual limit: hold the model family until the provider's reset.
          const updatedWindows = mergeCooldownWindows(previous?.windows || [], [outcome.cooldown]);
          const cooldown = outcome.cooldown.cooldownKind === 'opencode-free'
            ? updatedWindows.find(window => window.cooldownKind === 'opencode-free') || outcome.cooldown
            : outcome.cooldown;
          this.store.saveQuota(route.id, {
            ...(previous || {}),
            connection: route.id, adapter: route.adapter, billing: route.billing,
            status: accountQuotaState(updatedWindows) === 'quota_exhausted' ? 'rate_limited' : (previous?.status === 'rate_limited' ? 'available' : previous?.status || 'available'),
            scope: 'model', auth: previous?.auth || 'credentials_present', windows: updatedWindows,
            source: 'cli-run-rejection', observedAt: new Date().toISOString(), modelId: model.id,
            note: `${cooldown.name} doldu; ${cooldown.resetsAt} zamanına kadar bu model ailesi atlanır.`,
          });
          delete outcome.cooldown;
        } else {
          let matched = false;
          const updatedWindows = (previous?.windows || []).map(window => {
            if (quotaApplies(window, model.id, model.billing)) {
              matched = true;
              return { ...window, remainingPercent: 0 };
            }
            return window;
          });
          if (!matched) updatedWindows.push({ name: `${model.id}:exhausted`, remainingPercent: 0, models: [model.id] });
          const scope = previous?.scope || ((route.adapter === 'agy' || route.adapter === 'opencode') ? 'model' : 'account');
          const status = scope === 'model'
            ? (accountQuotaState(updatedWindows) === 'quota_exhausted' ? 'rate_limited' : 'available')
            : 'rate_limited';
          this.store.saveQuota(route.id, {
            connection: route.id, adapter: route.adapter, billing: route.billing,
            ...(previous?.email ? { email: previous.email } : {}),
            status, scope, auth: previous?.auth || 'credentials_present', windows: updatedWindows,
            source: 'cli-run-rejection', observedAt: new Date().toISOString(), modelId: model.id,
            note: 'Son gerçek CLI çağrısı sağlayıcı tarafından kota/kredi nedeniyle reddedildi.',
          });
        }
      } else if (outcome.error === 'VERIFICATION_REQUIRED') {
        this.verifiedAuth.clear();
        const previous = this.store.quota(route.id);
        this.store.saveQuota(route.id, {
          connection: route.id, adapter: route.adapter, billing: route.billing,
          ...(previous?.email ? { email: previous.email } : {}),
          status: 'verification_required', auth: 'verification_required',
          windows: mergeCooldownWindows([], previous?.windows || []),
          ...(outcome.verificationUrl ? { verificationUrl: outcome.verificationUrl } : {}),
          source: 'cli-run-verification', observedAt: new Date().toISOString(),
          note: 'Google bu Antigravity hesabı için tarayıcıda hesap doğrulaması istiyor.',
        });
      } else if (outcome.error === 'AUTH_REQUIRED') {
        this.verifiedAuth.clear();
        const previous = this.store.quota(route.id);
        this.store.saveQuota(route.id, {
          connection: route.id, adapter: route.adapter, billing: route.billing,
          ...(previous?.email ? { email: previous.email } : {}),
          status: 'auth_required', auth: 'missing', windows: [],
          source: 'cli-run-auth-error', observedAt: new Date().toISOString(),
          note: 'Son CLI çağrısı oturum/yetki hatası döndürdü; yeniden giriş yapın.',
        });
      }
      if (!outcome.error) {
        const previous = this.store.quota(route.id);
        if (route.adapter === 'qwen' && previous?.source === 'cli-run-rejection') {
          this.store.saveQuota(route.id, {
            connection: route.id, adapter: route.adapter, billing: route.billing,
            status: 'unknown', auth: previous.auth, windows: [], source: 'cli-run-success',
            observedAt: new Date().toISOString(), note: 'Son gerçek CLI çağrısı başarılı; Qwen kalan kota yüzdesi bildirmiyor.',
          });
        } else if ((previous?.source === 'cli-run-rejection' || previous?.windows?.some(window => window.cooldownKind === 'opencode-free')) && previous.scope === 'model' && Array.isArray(previous.windows)) {
          const remainingWindows = previous.windows.filter(window => window.name !== `${model.id}:exhausted` && !(window.cooldownKind === 'opencode-free' && quotaApplies(window, model.id, model.billing)));
          if (remainingWindows.length !== previous.windows.length) {
            this.store.saveQuota(route.id, {
              ...previous,
              status: remainingWindows.length && accountQuotaState(remainingWindows) === 'quota_exhausted' ? 'rate_limited' : 'available',
              windows: remainingWindows,
              ...(previous.source === 'cli-run-rejection' ? { note: undefined, modelId: undefined } : {}),
              source: 'cli-run-success',
              observedAt: new Date().toISOString(),
            });
          }
        }
      }
      await handle.beforeSettle?.({ ...outcome, cancelled: handle.cancelled });
      if (handle.cancelled) this.store.update(task.id, 'cancelled', null, handle.cancelReason || 'CANCELLED');
      else if (outcome.error) this.store.update(task.id, outcome.error === 'TIMEOUT' ? 'timed_out' : 'failed', outcome.result || null, outcome.error);
      else if (request.mode === 'execute') {
        const report = parseExecutionReport(outcome.result);
        const error = !report ? 'INVALID_REPORT' : report.status !== 'completed' ? 'WORK_INCOMPLETE' : null;
        this.store.update(task.id, !error ? 'succeeded' : 'failed', outcome.result, error);
      } else this.store.update(task.id, 'succeeded', outcome.result);
    } catch (error) {
      try {
        if (error instanceof PoolError && error.code === 'AUTH_REQUIRED') {
          this.verifiedAuth.clear();
          const previous = this.store.quota(route.id);
          this.store.saveQuota(route.id, {
            connection: route.id, adapter: route.adapter, billing: route.billing,
            ...(previous?.email ? { email: previous.email } : {}),
            status: 'auth_required', auth: 'missing', windows: [],
            source: 'cli-auth-check', observedAt: new Date().toISOString(),
            note: error.message || 'CLI oturumu gerekli.',
          });
        }
        await director.settlePreflight(this, task.id, { cancelled: handle.cancelled, error: error instanceof PoolError ? error.code : 'INTERNAL_ERROR', message: error instanceof PoolError ? error.message : null }).catch(() => {});
        const finalCode = handle.cancelled ? (handle.cancelReason || 'CANCELLED') : (error instanceof PoolError ? error.code : 'INTERNAL_ERROR');
        this.store.update(task.id, handle.cancelled ? 'cancelled' : 'failed', null, finalCode);
        if (error instanceof PoolError && error.message) this.store.event(task.id, 'error_detail', (handle.redact ? handle.redact(error.message) : error.message).slice(0, 600));
      }
      catch { this.closed = true; handle.run?.cancel('STORAGE_FAILED'); }
    } finally {
      handle.release?.();
      this.active.delete(task.id);
      this.secrets.delete(task.id);
      if (request.probe && request.workspace) { try { rmSync(request.workspace, { recursive: true, force: true }); } catch { /* best-effort */ } }
      void this.watchdog.tick().catch(() => {});
      this.schedule();
    }
  }
  // The owner-facing identity of a connection; routeId stays the internal key.
  accountLabel(routeId) {
    const route = this.config.routes.find(item => item.id === routeId);
    if (!route) return null;
    const email = this.store.quota(route.id)?.email || route.email || (route.api ? '' : routeAccountEmail(route, this.directory));
    return accountLabel(route, email);
  }
  rememberIdentity(route, email) {
    if (!this.persistIdentity || route.api || !isEmailLike(email)) return false;
    const clean = email.trim();
    if (route.email === clean) return false;
    try {
      const view = configView(this.directory);
      const target = view.config.routes.find(item => item.id === route.id);
      if (!target) return false;
      if (target.email !== clean) {
        target.email = clean;
        this.config = saveConfig(this.directory, view.config, view.revision);
        return true;
      }
      route.email = clean;
      return false;
    } catch { return false; } // A concurrent owner save wins; the next observation retries.
  }
  // Startup migration: routes saved before e-mails were persisted take them from the last snapshot.
  rememberIdentities() {
    let changed = 0;
    for (const route of [...this.config.routes]) {
      const current = this.config.routes.find(item => item.id === route.id);
      if (current && !current.email && this.rememberIdentity(current, this.store.quota(current.id)?.email || routeAccountEmail(current, this.directory))) changed++;
    }
    return changed;
  }
  // Background refresh covers every enabled route, including auth_required, verification_required
  // and unknown ones, so a fixed login or verification shows up without a manual live check.
  async refreshAllQuotas({ concurrency = 2 } = {}) {
    const routes = this.config.routes.filter(route => route.enabled);
    const result = { refreshed: 0, failed: 0 };
    const probe = async route => {
      try { await this.getQuota(route.id, true); result.refreshed++; } catch { result.failed++; }
    };
    const spawning = routes.filter(route => route.adapter === 'agy');
    let index = 0;
    await Promise.all([
      Promise.all(routes.filter(route => route.adapter !== 'agy').map(probe)),
      Promise.all(Array.from({ length: Math.min(concurrency, spawning.length) }, async () => {
        while (index < spawning.length && !this.closed) await probe(spawning[index++]);
      })),
    ]);
    return result;
  }
  routeFor(request) { return this.config.routes.find(route => route.id === request.routeId); }
  async reconcileInterrupted() {
    const startup = this.store.startupInterrupted || [];
    this.store.startupInterrupted = [];
    const seen = new Set();
    for (const task of [...startup, ...this.store.interrupted()]) {
      if (seen.has(task.id)) continue;
      seen.add(task.id);
      try {
        const request = JSON.parse(task.request);
        director.cleanupInterrupted(request, task.id);
        if (task.state === 'needs_review') this.store.update(task.id, 'failed', task.result, 'INTERRUPTED');
      } catch { /* ignore cleanup error */ }
    }
    this.schedule();
    this.onReconciled?.();
  }
  async close() {
    this.closed = true;
    clearTimeout(this.capacityTimer);
    await this.watchdog.close();
    const pending = [...this.active.values()];
    for (const handle of pending) { handle.cancelled = true; handle.cancelReason = 'CANCELLED'; handle.abort?.abort(); handle.run?.cancel('CANCELLED'); }
    await Promise.allSettled(pending.map(handle => handle.done));
    await Promise.allSettled(this.quotaRequests.values());
  }
}
