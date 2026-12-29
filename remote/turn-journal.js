import { createHash, randomUUID } from 'node:crypto';
import { PoolError } from '../src/config.js';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const conflict = () => new PoolError('IDEMPOTENCY_CONFLICT', 'Aynı anahtar farklı bir mesajla kullanıldı.');

// The HTTP layer serializes operations per chat. Never send to Pool during a
// read. A user-initiated retry may only replace a pending intent after a
// successful lookup or an authoritative NOT_FOUND from the local Pool.
export function turnJournal(store, pool, commit) {
  async function recover(chatId, pending) {
    if (!pool.findTask) throw new PoolError('CHAT_BUSY', 'Önceki gönderim henüz doğrulanamadı.');
    let task;
    try {
      task = await pool.findTask(pending.key);
    } catch (error) {
      if (error.code === 'NOT_FOUND') return null;
      throw error;
    }
    const messages = await commit(chatId, pending, task);
    return { ...messages, task };
  }

  async function prepare(chat, body) {
    const { idempotencyKey: requestKey, ...payload } = body;
    if (requestKey !== undefined && (typeof requestKey !== 'string' || !/^[a-zA-Z0-9_.:-]{8,80}$/.test(requestKey))) {
      throw new PoolError('INVALID_REQUEST', 'Geçerli bir istek anahtarı gerekli.');
    }
    const requestDigest = digest(body);
    const prior = requestKey && chat.messages.find(m =>
      m.role === 'assistant' && (m.requestKey === requestKey || m.retryKey === requestKey));
    if (prior) {
      const expected = prior.requestKey === requestKey ? prior.requestDigest : prior.retryDigest;
      if (expected !== requestDigest) throw conflict();
      return { replay: { chat, assistantMessage: prior, task: await pool.task(prior.taskId) } };
    }

    const payloadDigest = digest(payload);
    const pending = store.pendingTurn(chat.id);
    let key, retry;
    if (pending) {
      if (requestKey && pending.context.requestKey === requestKey && pending.context.requestDigest !== requestDigest) {
        throw conflict();
      }
      // The browser may have lost its in-memory key on reload. Compare only
      // the pending payload, never deduplicate ordinary repeated messages.
      const same = pending.payloadDigest === payloadDigest || pending.context.requestDigest === requestDigest;
      const alias = same && requestKey && requestKey !== pending.context.requestKey;
      const intent = alias ? { ...pending, context: { ...pending.context, retryKey: requestKey, retryDigest: requestDigest } } : pending;
      const recovered = await recover(chat.id, intent);
      if (same && recovered) return { replay: recovered };
      if (same) {
        key = pending.key;
        if (alias) retry = { retryKey: pending.context.requestKey, retryDigest: pending.context.requestDigest };
      }
    }
    return {
      key: key || `remote-${chat.id}-${requestKey || randomUUID()}`,
      payloadDigest, requestDigest, requestKey: requestKey ?? null, retry,
    };
  }

  async function submit(chatId, intent, request) {
    store.setPendingTurn(chatId, intent);
    let task;
    try {
      task = await pool.submit(request);
    } catch (error) {
      // A timeout can occur after admission. Leave the intent intact until
      // a lookup confirms the task ID or the owner explicitly retries.
      if (error instanceof PoolError && !['INTERNAL_ERROR', 'POOL_API_ERROR', 'SUBMISSION_UNKNOWN'].includes(error.code)) {
        store.setPendingTurn(chatId, null);
      }
      throw error;
    }
    const messages = await commit(chatId, intent, task);
    return { ...messages, task };
  }

  return { prepare, submit, recover };
}
