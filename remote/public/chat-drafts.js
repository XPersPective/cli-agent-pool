// Keep drafts in memory only. File reads and send completions can outlive a
// chat switch. They must update the draft they started on, never the active one.
export class ChatDrafts {
  #byChat = new Map();

  forChat(chatId) {
    if (!this.#byChat.has(chatId)) {
      this.#byChat.set(chatId, { text: '', revision: 0, attachments: [], reading: 0 });
    }
    return this.#byChat.get(chatId);
  }

  edit(chatId, text) {
    const draft = this.forChat(chatId);
    draft.text = text;
    draft.revision++;
  }

  adopt(chatId) {
    if (this.#byChat.has(null)) this.#byChat.set(chatId, this.#byChat.get(null));
    this.#byChat.delete(null);
  }

  discard(chatId) {
    this.#byChat.delete(chatId);
  }

  snapshot(chatId) {
    const draft = this.forChat(chatId);
    return { draft, revision: draft.revision, sent: new Set(draft.attachments) };
  }

  acknowledge({ draft, revision, sent }) {
    if (revision === draft.revision) draft.text = '';
    draft.attachments = draft.attachments.filter(file => !sent.has(file));
  }

  busy() {
    for (const draft of this.#byChat.values()) {
      if (draft.text || draft.attachments.length || draft.reading) return true;
    }
    return false;
  }
}
