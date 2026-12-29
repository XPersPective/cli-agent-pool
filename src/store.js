import { DatabaseSync } from 'node:sqlite';

// One writer per state file, independent of the port it listens on. SQLite
// automatically drops the exclusive lock if the owning process is killed.
export function acquireOwner(filename, conflict) {
  const owner = new DatabaseSync(filename === ':memory:' ? ':memory:' : `${filename}.owner`);
  try {
    owner.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; CREATE TABLE IF NOT EXISTS owner_lock(id INTEGER);');
    return owner;
  } catch (error) {
    owner.close();
    if (error.errcode === 5 || error.errcode === 6) throw conflict;
    throw error;
  }
}

export class Store {
  constructor(filename) {
    this.owner = acquireOwner(filename, new Error('POOL_ALREADY_RUNNING'));
    try {
      this.db = new DatabaseSync(filename);
      this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
      const version = this.db.prepare('PRAGMA user_version').get().user_version;
      if (version > 2) throw new Error('Unsupported database version');
      this.db.exec(`CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, fingerprint TEXT NOT NULL,
        state TEXT NOT NULL, workspace TEXT NOT NULL, request TEXT NOT NULL,
        created TEXT NOT NULL, updated TEXT NOT NULL, result TEXT, error TEXT
      );
      CREATE INDEX IF NOT EXISTS task_state ON tasks(state, created);
      CREATE INDEX IF NOT EXISTS task_conversation ON tasks(COALESCE(json_extract(request,'$.conversationId'),id));
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL,
        time TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS events_task_seq ON events(task_id, seq);
      CREATE INDEX IF NOT EXISTS events_task_kind_seq ON events(task_id, kind, seq);
      CREATE TABLE IF NOT EXISTS quotas (route_id TEXT PRIMARY KEY, snapshot TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS preflight (scope TEXT PRIMARY KEY, entry TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS exit_hooks (
        task_id TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0
      );
      PRAGMA user_version=2;`);
      this.startupInterrupted = this.db.prepare("SELECT * FROM tasks WHERE state IN ('starting','running','cancelling') OR (state='needs_review' AND error='INTERRUPTED') ORDER BY rowid").all();
      const interruptedAt = new Date().toISOString();
      this.db.prepare("UPDATE tasks SET state='failed', error='INTERRUPTED', updated=? WHERE state IN ('starting','running','cancelling')").run(interruptedAt);
      this.db.prepare("UPDATE tasks SET state='failed', error=COALESCE(NULLIF(error,''), 'MANUALLY_RESOLVED'), updated=? WHERE state='needs_review'").run(interruptedAt);
      this.recoverHooks();
      // Independent of the paged event tail. A state change is not CLI output.
      this.readTiming = this.db.prepare(`SELECT
        MIN(time) FILTER (WHERE kind='received') AS receivedAt,
        MIN(time) FILTER (WHERE kind='state' AND detail='starting') AS startingAt,
        MIN(time) FILTER (WHERE kind='state' AND detail='running') AS runningAt,
        MIN(time) FILTER (WHERE kind='first_output') AS firstOutputAt,
        MIN(time) FILTER (WHERE kind IN ('session','progress')) AS firstEventAt,
        MAX(time) FILTER (WHERE kind='activity') AS lastOutputAt,
        MAX(time) FILTER (WHERE kind IN ('activity','session','progress') OR (kind='state' AND detail='running')) AS lastActivity
        FROM events WHERE task_id=? AND kind IN ('received','state','first_output','session','progress','activity')`);
    } catch (error) {
      try { this.db?.close(); } catch { /* ignore */ }
      try { this.owner.close(); } catch { /* ignore */ }
      throw error;
    }
  }
  byKey(key) { return this.db.prepare('SELECT * FROM tasks WHERE key=?').get(key); }
  get(id) { return this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id); }
  list(limit = 50, offset = 0, activeFirst = false) { return this.db.prepare("SELECT id,state,created,updated,error,COALESCE(json_extract(request,'$.conversationId'),id) AS conversationId,json_extract(request,'$.afterTaskId') AS afterTaskId,(SELECT detail FROM events e WHERE e.task_id=tasks.id AND e.kind='original_error' ORDER BY e.seq DESC LIMIT 1) AS originalError,workspace,json_extract(request,'$.routeId') AS routeId,json_extract(request,'$.modelId') AS modelId,json_extract(request,'$.kind') AS kind,json_extract(request,'$.mode') AS mode,json_extract(request,'$.group') AS 'group',json_extract(request,'$.effort') AS effort,json_extract(request,'$.clientLabel') AS clientLabel,COALESCE(json_extract(request,'$.timeoutSeconds'),0) AS timeoutSeconds,json_extract(request,'$.idleTimeoutSeconds') AS idleTimeoutSeconds FROM tasks ORDER BY "+(activeFirst?"state IN ('queued','starting','running','cancelling') DESC, ":'')+"created DESC, rowid DESC LIMIT ? OFFSET ?").all(limit, offset); }
  touch(id, time = new Date().toISOString()) { this.db.prepare('UPDATE tasks SET updated=? WHERE id=?').run(time, id); }
  recordActivity(id, time) {
    const changed = this.db.prepare("UPDATE events SET time=? WHERE task_id=? AND kind='activity'").run(time, id).changes;
    if (!changed) this.db.prepare("INSERT INTO events(task_id,time,kind,detail) VALUES(?,?,'first_output','CLI'),(?,?,'activity','CLI output')").run(id, time, id, time);
    this.touch(id, time);
  }
  timing(id) { return this.readTiming.get(id); }
  queued() { return this.db.prepare("SELECT * FROM tasks WHERE state='queued' ORDER BY created, rowid").all(); }
  resourceUsage() {
    const pageSize = this.db.prepare('PRAGMA page_size').get().page_size;
    const pages = this.db.prepare('PRAGMA page_count').get().page_count;
    const free = this.db.prepare('PRAGMA freelist_count').get().freelist_count;
    return { records: this.db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n,
      allocatedBytes: pages * pageSize, usedBytes: (pages - free) * pageSize };
  }
  hasWaitingFollowup(id) {
    return Boolean(this.db.prepare("SELECT 1 FROM tasks WHERE state='queued' AND json_extract(request,'$.afterTaskId')=? LIMIT 1").get(id));
  }
  held() { return this.db.prepare("SELECT id,state,workspace,json_extract(request,'$.kind') AS kind FROM tasks WHERE state IN ('starting','running','cancelling')").all(); }
  insert(task) {
    const now = new Date().toISOString();
    this.db.exec('SAVEPOINT insert_task');
    try {
      this.db.prepare('INSERT INTO tasks(id,key,fingerprint,state,workspace,request,created,updated) VALUES(?,?,?,?,?,?,?,?)')
        .run(task.id, task.key, task.fingerprint, 'queued', task.workspace, JSON.stringify(task.request), now, now);
      if (task.receivedAt) this.db.prepare("INSERT INTO events(task_id,time,kind,detail) VALUES(?,?,'received','Pool')").run(task.id, task.receivedAt);
      if (task.request.onExit) this.db.prepare('INSERT INTO exit_hooks(task_id) VALUES(?)').run(task.id);
      this.db.exec('RELEASE insert_task');
    } catch (error) { this.db.exec('ROLLBACK TO insert_task; RELEASE insert_task'); throw error; }
  }

  update(id, state, result = null, error = null) {
    const time = new Date().toISOString();
    this.db.prepare('UPDATE tasks SET state=?,result=?,error=?,updated=? WHERE id=?').run(state, result, error, time, id);
    this.event(id, 'state', state, time);
  }
  event(id, kind, detail, time = new Date().toISOString()) {
    this.db.prepare('INSERT INTO events(task_id,time,kind,detail) VALUES(?,?,?,?)').run(id, time, kind, detail);
    if (kind === 'progress' || kind === 'activity') this.touch(id, time);
  }
  events(id, after = 0) {
    if (!after) {
      return this.db.prepare('SELECT seq,time,kind,detail FROM (SELECT seq,time,kind,detail FROM events WHERE task_id=? ORDER BY seq DESC LIMIT 100) ORDER BY seq ASC').all(id);
    }
    return this.db.prepare('SELECT seq,time,kind,detail FROM events WHERE task_id=? AND seq>? ORDER BY seq LIMIT 100').all(id, after);
  }
  notifications(id) { return this.db.prepare("SELECT detail FROM events WHERE task_id=? AND kind='notification' ORDER BY seq DESC LIMIT 10").all(id).map(row => row.detail); }
  reportedModel(id) { return this.db.prepare("SELECT detail FROM events WHERE task_id=? AND kind='progress' AND detail LIKE 'model:%' ORDER BY seq DESC LIMIT 1").get(id)?.detail.slice(6) || null; }
  lastTurn(conversationId) {
    return this.db.prepare("SELECT id, request FROM tasks WHERE COALESCE(json_extract(request,'$.conversationId'),id)=? ORDER BY rowid DESC LIMIT 1").get(conversationId);
  }
  sessionId(id) { return this.db.prepare("SELECT detail FROM events WHERE task_id=? AND kind='session' ORDER BY seq DESC LIMIT 1").get(id)?.detail || null; }
  bindSession(id, request) {
    this.db.prepare('UPDATE tasks SET request=? WHERE id=?').run(JSON.stringify(request), id);
  }
  errorDetail(id) { return this.db.prepare("SELECT detail FROM events WHERE task_id=? AND kind='error_detail' ORDER BY seq DESC LIMIT 1").get(id)?.detail || null; }
  originalError(id) { return this.db.prepare("SELECT detail FROM events WHERE task_id=? AND kind='original_error' ORDER BY seq DESC LIMIT 1").get(id)?.detail || null; }
  interrupted() { return this.db.prepare("SELECT * FROM tasks WHERE state='needs_review' AND error='INTERRUPTED' ORDER BY rowid").all(); }
  snapshot(id) { return this.db.prepare("SELECT detail FROM events WHERE task_id=? AND kind='workspace_snapshot' ORDER BY seq DESC LIMIT 1").get(id)?.detail || null; }
  quota(routeId) { const row = this.db.prepare('SELECT snapshot FROM quotas WHERE route_id=?').get(routeId); return row ? JSON.parse(row.snapshot) : null; }
  saveQuota(routeId, snapshot) { this.db.prepare('INSERT INTO quotas(route_id,snapshot) VALUES(?,?) ON CONFLICT(route_id) DO UPDATE SET snapshot=excluded.snapshot').run(routeId, JSON.stringify(snapshot)); }
  deleteQuota(routeId) { this.db.prepare('DELETE FROM quotas WHERE route_id=?').run(routeId); }
  deleteTask(id) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare("SELECT id FROM tasks WHERE id=? AND state IN ('succeeded','failed','timed_out','cancelled') AND id NOT IN (SELECT task_id FROM exit_hooks WHERE state!='done') AND id NOT IN (SELECT json_extract(request,'$.afterTaskId') FROM tasks WHERE state='queued' AND json_extract(request,'$.afterTaskId') IS NOT NULL)").get(id);
      if (!row) { this.db.exec('ROLLBACK'); return { removed: 0 }; }
      this.db.prepare('DELETE FROM events WHERE task_id=?').run(id);
      this.db.prepare('DELETE FROM exit_hooks WHERE task_id=?').run(id);
      const removed = this.db.prepare('DELETE FROM tasks WHERE id=?').run(id).changes;
      this.db.exec('COMMIT');
      return { removed };
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  clearHistory(category = 'all') {
    const terminal = {
      all: "'succeeded','failed','timed_out','cancelled'",
      succeeded: "'succeeded'",
      failed: "'failed','timed_out','cancelled'",
    };
    if (!Object.hasOwn(terminal, category)) throw new TypeError('Unknown history category');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const selected = `SELECT id FROM tasks WHERE state IN (${terminal[category]}) AND id NOT IN (SELECT task_id FROM exit_hooks WHERE state!='done') AND id NOT IN (SELECT json_extract(request,'$.afterTaskId') FROM tasks WHERE state='queued' AND json_extract(request,'$.afterTaskId') IS NOT NULL)`;
      const removed = this.db.prepare(`DELETE FROM tasks WHERE id IN (${selected}) RETURNING id`).all();
      if (removed.length) {
        this.db.exec('DELETE FROM events WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE tasks.id=events.task_id); DELETE FROM exit_hooks WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE tasks.id=exit_hooks.task_id);');
      }
      this.db.exec('COMMIT');
      return { removed: removed.length };
    } catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  preflightForTask(id) {
    const event = this.db.prepare("SELECT detail FROM events WHERE task_id=? AND kind='preflight' ORDER BY seq DESC LIMIT 1").get(id);
    return event ? JSON.parse(event.detail) : null;
  }
  // Preflight results, one current entry per route/model/workspace/capability scope.
  preflight(scope) { const row = this.db.prepare('SELECT entry FROM preflight WHERE scope=?').get(scope); return row ? JSON.parse(row.entry) : null; }
  savePreflight(scope, entry) { this.db.prepare('INSERT INTO preflight(scope,entry) VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET entry=excluded.entry').run(scope, JSON.stringify(entry)); }
  hook(id) { return this.db.prepare('SELECT * FROM exit_hooks WHERE task_id=?').get(id); }
  pendingHooks(now = Date.now()) { return this.db.prepare("SELECT h.*,t.request FROM exit_hooks h JOIN tasks t ON t.id=h.task_id WHERE h.state='pending' AND h.next_at<=? AND t.state IN ('succeeded','failed','timed_out','cancelled','needs_review')").all(now); }
  claimHook(id) { return this.db.prepare("UPDATE exit_hooks SET state='running',attempts=attempts+1 WHERE task_id=? AND state='pending'").run(id).changes; }
  finishHook(id, retryAt = null) { this.db.prepare('UPDATE exit_hooks SET state=?,next_at=? WHERE task_id=?').run(retryAt === null ? 'done' : 'pending', retryAt || 0, id); }
  recoverHooks() {
    // An uncertain launch cannot be replayed safely; PB recover is idempotent and can be invoked manually.
    this.db.exec("UPDATE exit_hooks SET state='done' WHERE state='running'");
  }
  children(parentId) { return this.db.prepare("SELECT id,state,error,created FROM tasks WHERE json_extract(request,'$.parentTaskId')=? ORDER BY rowid").all(parentId); }
  close() { this.db.close(); this.owner.close(); }
}
