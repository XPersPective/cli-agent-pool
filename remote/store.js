import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const MAX_RECENT_FOLDERS = 16;
const MAX_CONTEXT_CHARS = 3200;
const DEVICE_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;

const sha = value => createHash('sha256').update(String(value)).digest('hex');

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function emptyState() {
  return {
    version: 1,
    cookieKey: randomBytes(32).toString('hex'),
    pendingTurns: [],
    devices: [],
    sharedFolders: [],
    favoriteFolders: [],
    recentFolders: [],
    chats: [],
  };
}

function sanitizeParsedState(parsed) {
  const base = emptyState();
  const cleanPaths = list => (Array.isArray(list) ? list : []).filter(p => typeof p === 'string' && p.trim() && p.trim() !== '[object Object]');
  const cleanSession = s => (s && typeof s === 'object' && typeof s.sessionId === 'string' && s.sessionId.trim()
    ? {
        sessionId: s.sessionId.trim(),
        routeId: typeof s.routeId === 'string' ? s.routeId : '',
        modelId: typeof s.modelId === 'string' ? s.modelId : '',
        adapter: typeof s.adapter === 'string' ? s.adapter : '',
        group: typeof s.group === 'string' ? s.group : '',
        workspace: (typeof s.workspace === 'string' && s.workspace.trim() !== '[object Object]') ? s.workspace.trim() : '',
        updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : '',
      }
    : null);
  const cleanChats = (Array.isArray(parsed?.chats) ? parsed.chats : []).map(c => ({
    ...c,
    workspace: (typeof c?.workspace === 'string' && c.workspace.trim() !== '[object Object]') ? c.workspace.trim() : '',
    nativeSession: cleanSession(c?.nativeSession),
  }));
  return {
    version: 1,
    cookieKey: typeof parsed?.cookieKey === 'string' && /^[a-f0-9]{64}$/i.test(parsed.cookieKey) ? parsed.cookieKey : base.cookieKey,
    devices: Array.isArray(parsed?.devices) ? parsed.devices : [],
    sharedFolders: cleanPaths(parsed?.sharedFolders),
    favoriteFolders: cleanPaths(parsed?.favoriteFolders),
    recentFolders: cleanPaths(parsed?.recentFolders),
    chats: cleanChats,
    pendingTurns: Array.isArray(parsed?.pendingTurns) ? parsed.pendingTurns : [],
  };
}

export function buildCompactPrompt(chat, userPrompt, includeContext = true) {
  const prompt = String(userPrompt || '').trim();
  if (!includeContext || !chat?.messages?.length) return prompt;
  const turns = [];
  let current = null;
  for (const msg of chat.messages) {
    if (msg.role === 'user') {
      if (current) turns.push(current);
      current = { user: String(msg.text || '').trim(), assistant: null };
    } else if (msg.role === 'assistant' && current) {
      const filePaths = Array.isArray(msg.report?.files)
        ? msg.report.files.slice(0, 8).map(f => (typeof f === 'string' ? f : f?.path)).filter(Boolean)
        : [];
      const files = filePaths.length ? ` [Dosyalar: ${filePaths.join(', ')}]` : '';
      const summary = msg.report?.summary || msg.result || msg.text || '';
      const clean = String(summary).replace(/\s+/g, ' ').trim();
      if (clean) current.assistant = { text: clean.slice(0, 620), files: files.slice(0, 260) };
    }
  }
  if (current) turns.push(current);
  const recent = turns.filter(t => t.user && t.assistant).slice(-3);
  if (!recent.length) return prompt;

  const header = '[Önceki konuşma özeti — kısa bağlam]';
  let used = header.length;
  const blocks = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    const turn = recent[i];
    const u = turn.user.replace(/\s+/g, ' ').slice(0, 380);
    const a = `${turn.assistant.text}${turn.assistant.files}`;
    const block = `- Kullanıcı: ${u}\n  Yanıt: ${a}`;
    if (used + block.length + 2 > MAX_CONTEXT_CHARS) break;
    blocks.unshift(block);
    used += block.length + 1;
  }
  if (!blocks.length) return prompt;
  return `${header}\n${blocks.join('\n')}\n\n[Güncel istek]\n${prompt}`;
}

const LIVE_WRITE_DELAY_MS = 1000;
const LIVE_STATES = new Set(['queued', 'starting', 'running', 'cancelling']);

export class RemoteStore {
  constructor(directory) {
    this.directory = directory;
    this.legacyFile = path.join(directory, 'remote-state.json');
    this.file = path.join(directory, 'remote.sqlite');
    this.pendingWrite = null;
    this.dirty = false;
    this.dirtyChatIds = new Set();
    this.db = null;
    this.state = this.load();
  }

  openDb() {
    if (this.db) return this.db;
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(this.file);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_chats_updated ON chats(updated_at DESC);
      CREATE TABLE IF NOT EXISTS pending_turns (chat_id TEXT PRIMARY KEY, data TEXT NOT NULL);
    `);
    this.db = db;
    return db;
  }

  close() {
    clearTimeout(this.pendingWrite);
    this.pendingWrite = null;
    if (this.db) {
      try { this.db.close(); } catch { /* ignore */ }
      this.db = null;
    }
  }

  load() {
    const db = this.openDb();
    const metaRows = db.prepare('SELECT key, value FROM meta').all();
    if (metaRows.length > 0) {
      const meta = Object.fromEntries(metaRows.map(r => [r.key, r.value]));
      const parseJson = (raw, fallback) => {
        try { return JSON.parse(raw); } catch { return fallback; }
      };
      return sanitizeParsedState({
        version: 1,
        cookieKey: meta.cookieKey,
        sharedFolders: parseJson(meta.sharedFolders, []),
        favoriteFolders: parseJson(meta.favoriteFolders, []),
        recentFolders: parseJson(meta.recentFolders, []),
        devices: db.prepare('SELECT data FROM devices').all().map(r => parseJson(r.data, null)).filter(Boolean),
        chats: db.prepare('SELECT data FROM chats ORDER BY updated_at DESC').all().map(r => parseJson(r.data, null)).filter(Boolean),
        pendingTurns: db.prepare('SELECT data FROM pending_turns').all().map(r => parseJson(r.data, null)).filter(Boolean),
      });
    }

    // Automatic zero-data-loss migration from legacy remote-state.json
    if (existsSync(this.legacyFile)) {
      let migrated;
      try {
        migrated = sanitizeParsedState(JSON.parse(readFileSync(this.legacyFile, 'utf8')));
      } catch (error) {
        if (error instanceof SyntaxError) {
          try { renameSync(this.legacyFile, `${this.legacyFile}.corrupt.${Date.now()}`); } catch { /* ignore */ }
          migrated = emptyState();
        } else {
          throw error;
        }
      }
      this.writeState(migrated);
      try { renameSync(this.legacyFile, `${this.legacyFile}.migrated`); } catch { /* ignore if already moved */ }
      return migrated;
    }

    const initial = emptyState();
    this.writeState(initial);
    return initial;
  }

  // Live output changes a chat several times a second; one write per second is enough for it,
  // because the Pool keeps the task itself. Any other change still reaches the disk at once.
  scheduleWrite(delayMs = LIVE_WRITE_DELAY_MS, retry = 0, chatId = null) {
    this.dirty = true;
    if (chatId) this.dirtyChatIds.add(chatId);
    if (this.pendingWrite) return;
    this.pendingWrite = setTimeout(() => {
      this.pendingWrite = null;
      const singleChatId = this.dirtyChatIds.size === 1 ? [...this.dirtyChatIds][0] : null;
      try {
        this.writeState(this.state, singleChatId ? { chatId: singleChatId } : undefined);
      } catch {
        if (retry < 2) this.scheduleWrite(LIVE_WRITE_DELAY_MS * (retry + 1), retry + 1, singleChatId);
        else process.emitWarning('Remote live state is still pending after three write attempts.');
      }
    }, delayMs);
    this.pendingWrite.unref?.();
  }

  flush() {
    clearTimeout(this.pendingWrite);
    this.pendingWrite = null;
    if (this.dirty) {
      const singleChatId = this.dirtyChatIds.size === 1 ? [...this.dirtyChatIds][0] : null;
      this.writeState(this.state, singleChatId ? { chatId: singleChatId } : undefined);
    }
  }

  writeState(state = this.state, options = {}) {
    if (state === this.state) this.dirty = true;
    const db = this.openDb();

    // Fast O(1) incremental single-chat update when only one chat's messages changed
    if (options?.chatId && state === this.state) {
      const chat = state.chats.find(c => c.id === options.chatId);
      if (chat) {
        db.prepare('INSERT OR REPLACE INTO chats (id, updated_at, data) VALUES (?, ?, ?)')
          .run(chat.id, chat.updatedAt || '', JSON.stringify(chat));
        this.dirtyChatIds.delete(options.chatId);
        if (this.dirtyChatIds.size === 0) {
          clearTimeout(this.pendingWrite);
          this.pendingWrite = null;
          this.dirty = false;
        }
        return;
      }
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const upsertMeta = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)');
      upsertMeta.run('version', String(state.version || 1));
      upsertMeta.run('cookieKey', String(state.cookieKey));
      upsertMeta.run('sharedFolders', JSON.stringify(state.sharedFolders || []));
      upsertMeta.run('favoriteFolders', JSON.stringify(state.favoriteFolders || []));
      upsertMeta.run('recentFolders', JSON.stringify(state.recentFolders || []));

      db.exec('DELETE FROM devices');
      const insDevice = db.prepare('INSERT INTO devices (id, data) VALUES (?, ?)');
      for (const dev of state.devices || []) insDevice.run(dev.id, JSON.stringify(dev));

      db.exec('DELETE FROM chats');
      const insChat = db.prepare('INSERT INTO chats (id, updated_at, data) VALUES (?, ?, ?)');
      for (const chat of state.chats || []) insChat.run(chat.id, chat.updatedAt || '', JSON.stringify(chat));

      db.exec('DELETE FROM pending_turns');
      const insTurn = db.prepare('INSERT INTO pending_turns (chat_id, data) VALUES (?, ?)');
      for (const turn of state.pendingTurns || []) insTurn.run(turn.chatId, JSON.stringify(turn));

      db.exec('COMMIT');
      clearTimeout(this.pendingWrite);
      this.pendingWrite = null;
      this.dirty = false;
      this.dirtyChatIds.clear();
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  signSession(deviceId, secret) {
    return createHmac('sha256', Buffer.from(this.state.cookieKey, 'hex'))
      .update(`${deviceId}:${secret}`)
      .digest('hex');
  }

  pairDevice(label = 'Cihaz') {
    const id = randomUUID();
    const secret = randomBytes(24).toString('hex');
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + DEVICE_SESSION_TTL_MS).toISOString();
    const cleanLabel = String(label || 'Cihaz').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'Cihaz';
    this.state.devices.push({
      id,
      label: cleanLabel,
      secretHash: sha(secret),
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
    });
    if (this.state.devices.length > 30) {
      this.state.devices = [this.state.devices[0], ...this.state.devices.slice(-29)];
    }
    this.writeState();
    const cookieValue = `${id}.${secret}.${this.signSession(id, secret)}`;
    return { id, label: cleanLabel, cookieValue };
  }

  verifyCookie(cookieValue) {
    if (typeof cookieValue !== 'string') return null;
    const parts = cookieValue.split('.');
    if (parts.length !== 3) return null;
    const [id, secret, mac] = parts;
    const device = this.state.devices.find(d => d.id === id);
    if (!device) return null;
    if (device.expiresAt && Date.parse(device.expiresAt) <= Date.now()) return null;
    if (!safeEqual(sha(secret), device.secretHash)) return null;
    if (!safeEqual(mac, this.signSession(id, secret))) return null;
    const now = Date.now();
    if (!device.lastSeenAt || now - Date.parse(device.lastSeenAt) > 60_000) {
      device.lastSeenAt = new Date(now).toISOString();
      try { this.writeState(); } catch { /* non-fatal lastSeen update */ }
    }
    return { id: device.id, label: device.label, createdAt: device.createdAt, lastSeenAt: device.lastSeenAt };
  }

  listDevices() {
    return this.state.devices.map(({ id, label, createdAt, lastSeenAt }) => ({ id, label, createdAt, lastSeenAt }));
  }

  revokeDevice(deviceId) {
    const before = this.state.devices.length;
    this.state.devices = this.state.devices.filter(d => d.id !== deviceId);
    if (this.state.devices.length !== before) {
      this.writeState();
      return true;
    }
    return false;
  }

  recordRecentFolder(folder) {
    if (typeof folder !== 'string' || !folder.trim()) return;
    const clean = folder.trim();
    this.state.recentFolders = [clean, ...this.state.recentFolders.filter(f => f !== clean)].slice(0, MAX_RECENT_FOLDERS);
    this.writeState();
  }

  toggleFavoriteFolder(folder) {
    const clean = String(folder || '').trim();
    if (!clean) return this.state.favoriteFolders;
    if (this.state.favoriteFolders.includes(clean)) {
      this.state.favoriteFolders = this.state.favoriteFolders.filter(f => f !== clean);
    } else {
      this.state.favoriteFolders = [clean, ...this.state.favoriteFolders].slice(0, 24);
    }
    this.writeState();
    return this.state.favoriteFolders;
  }

  addSharedFolder(folder) {
    const clean = String(folder || '').trim();
    if (!clean) return this.state.sharedFolders;
    if (!this.state.sharedFolders.includes(clean)) {
      this.state.sharedFolders = [clean, ...this.state.sharedFolders].slice(0, 32);
      this.writeState();
    }
    return this.state.sharedFolders;
  }

  removeSharedFolder(folder) {
    const clean = String(folder || '').trim();
    const before = this.state.sharedFolders.length;
    this.state.sharedFolders = this.state.sharedFolders.filter(f => f !== clean);
    if (this.state.sharedFolders.length !== before) this.writeState();
    return this.state.sharedFolders;
  }

  listChats() {
    return [...this.state.chats]
      .sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0))
      .map(c => ({
        id: c.id,
        title: c.title,
        workspace: c.workspace || '',
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        messageCount: (c.messages || []).length,
        lastMessage: (c.messages || []).at(-1)?.text?.slice(0, 100) || '',
      }));
  }

  getChat(chatId) {
    return this.state.chats.find(c => c.id === chatId) || null;
  }

  createChat({ title = 'Yeni sohbet', workspace = '' } = {}) {
    const now = new Date().toISOString();
    const chat = {
      id: randomUUID(),
      title: String(title || 'Yeni sohbet').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'Yeni sohbet',
      workspace: String(workspace || '').trim(),
      nativeSession: null,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    this.state.chats.unshift(chat);
    if (chat.workspace) this.recordRecentFolder(chat.workspace);
    else this.writeState(this.state, { chatId: chat.id });
    return chat;
  }

  updateChat(chatId, patch = {}) {
    const chat = this.getChat(chatId);
    if (!chat) return null;
    if (typeof patch.title === 'string' && patch.title.trim()) {
      chat.title = patch.title.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
    }
    if (typeof patch.workspace === 'string') {
      const nextWs = patch.workspace.trim();
      if (nextWs !== (chat.workspace || '')) chat.nativeSession = null;
      chat.workspace = nextWs;
      if (chat.workspace) this.recordRecentFolder(chat.workspace);
    }
    chat.updatedAt = new Date().toISOString();
    this.writeState(this.state, { chatId });
    return chat;
  }

  recordTaskSession(chatId, taskId, sessionId) {
    const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
    if (!cleanId) return null;
    const chat = this.getChat(chatId);
    if (!chat) return null;
    const msg = chat.messages.find(m => m.taskId === taskId);
    if (!msg) return null;
    const latestAssistant = [...chat.messages].reverse().find(m => m.role === 'assistant');
    const changedMsg = msg.sessionId !== cleanId;
    msg.sessionId = cleanId;
    const shouldPromote = !latestAssistant || latestAssistant.taskId === taskId;
    const prev = chat.nativeSession;
    const nextSession = {
      sessionId: cleanId,
      routeId: msg.routeId || '',
      modelId: msg.modelId || '',
      adapter: msg.adapter || '',
      group: msg.group || '',
      workspace: msg.workspace || '',
      updatedAt: new Date().toISOString(),
    };
    const changedChat = shouldPromote && (
      !prev ||
      prev.sessionId !== nextSession.sessionId ||
      prev.routeId !== nextSession.routeId ||
      prev.modelId !== nextSession.modelId ||
      prev.workspace !== nextSession.workspace
    );
    if (shouldPromote) chat.nativeSession = nextSession;
    if (changedMsg || changedChat) {
      chat.updatedAt = new Date().toISOString();
      this.writeState(this.state, { chatId });
    }
    return chat.nativeSession;
  }

  clearChatNativeSession(chatId, onlyIfSessionId = '') {
    const chat = this.getChat(chatId);
    if (!chat || !chat.nativeSession) return false;
    if (onlyIfSessionId && chat.nativeSession.sessionId !== onlyIfSessionId) return false;
    chat.nativeSession = null;
    chat.updatedAt = new Date().toISOString();
    this.writeState(this.state, { chatId });
    return true;
  }

  deleteChat(chatId) {
    const before = this.state.chats.length;
    this.state.chats = this.state.chats.filter(c => c.id !== chatId);
    if (this.state.chats.length !== before) {
      this.state.pendingTurns = this.state.pendingTurns.filter(item => item.chatId !== chatId);
      this.writeState();
      return true;
    }
    return false;
  }

  pendingTurn(chatId) {
    return this.state.pendingTurns.find(item => item.chatId === chatId);
  }

  // Persist the intent separately. A failed commit must not leave either half
  // of the new conversation visible, even to another request in this process.
  setPendingTurn(chatId, intent) {
    const pendingTurns = this.state.pendingTurns.filter(item => item.chatId !== chatId);
    if (intent) pendingTurns.push({ ...intent, chatId });
    this.writeState({ ...this.state, pendingTurns });
    this.state.pendingTurns = pendingTurns;
  }

  commitTurn(chatId, user, assistant) {
    const chat = this.getChat(chatId);
    if (!chat || !assistant.taskId) throw new Error('Missing chat or submitted task');
    const now = new Date().toISOString();
    const userMessage = { id: randomUUID(), createdAt: now, ...user };
    const assistantMessage = { id: randomUUID(), createdAt: now, ...assistant };
    const workspace = user.workspace || '';
    const next = { ...chat, workspace, updatedAt: now, messages: [...chat.messages, userMessage, assistantMessage] };
    if (!chat.messages.length && chat.title === 'Yeni sohbet') {
      next.title = String(user.text || '').replace(/\s+/g, ' ').trim().slice(0, 52) || chat.title;
    }
    if (assistant.sessionId) {
      next.nativeSession = {
        sessionId: assistant.sessionId,
        routeId: assistant.routeId,
        modelId: assistant.modelId,
        adapter: assistant.adapter || '',
        group: assistant.group || '',
        workspace,
        updatedAt: now,
      };
    } else if (workspace !== chat.workspace || !assistant.resumedSession) {
      next.nativeSession = null;
    }
    const recentFolders = workspace
      ? [workspace, ...this.state.recentFolders.filter(f => f !== workspace)].slice(0, MAX_RECENT_FOLDERS)
      : this.state.recentFolders;
    const pendingTurns = this.state.pendingTurns.filter(item => item.chatId !== chatId);
    const chats = this.state.chats.map(item => item === chat ? next : item);
    this.writeState({ ...this.state, recentFolders, pendingTurns, chats });
    Object.assign(chat, next);
    Object.assign(this.state, { recentFolders, pendingTurns });
    return { chat, userMessage, assistantMessage };
  }

  appendMessage(chatId, message) {
    const chat = this.getChat(chatId);
    if (!chat) return null;
    const now = new Date().toISOString();
    const entry = { id: randomUUID(), createdAt: now, ...message };
    chat.messages.push(entry);
    if (chat.messages.length === 1 && entry.role === 'user' && chat.title === 'Yeni sohbet') {
      chat.title = String(entry.text || 'Yeni sohbet').replace(/\s+/g, ' ').trim().slice(0, 52) || 'Yeni sohbet';
    }
    chat.updatedAt = now;
    this.writeState(this.state, { chatId });
    return entry;
  }

  updateTaskMessage(chatId, taskId, patch) {
    const chat = this.getChat(chatId);
    if (!chat) return null;
    const msg = chat.messages.find(m => m.taskId === taskId);
    if (!msg) return null;
    Object.assign(msg, patch);
    chat.updatedAt = new Date().toISOString();
    if (LIVE_STATES.has(msg.state)) this.scheduleWrite(LIVE_WRITE_DELAY_MS, 0, chatId);
    else this.writeState(this.state, { chatId });
    return msg;
  }
}
