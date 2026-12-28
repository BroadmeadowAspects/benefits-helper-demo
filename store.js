/* Where locked files are kept on this device: the browser's own storage (IndexedDB).
 * Only locked bytes are stored. If the browser refuses storage (some private modes), the app keeps
 * the file in memory for this visit and says so.
 */
(function (root) {
  const DB = "mrs-app", STORE = "files";
  let dbp = null, memory = null;

  function openDb() {
    if (dbp) return dbp;
    dbp = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbp;
  }

  async function tx(mode, fn) {
    const db = await openDb();
    if (!db) {
      memory = memory || new Map();
      return fn(null);
    }
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      let out;
      Promise.resolve(fn(s)).then((v) => { out = v; });
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
    });
  }

  function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  const Store = {
    async persistent() { return !!(await openDb()); },
    async list() {
      return tx("readonly", (s) => s ? req(s.getAll()) : [...memory.values()]).then((rows) =>
        (rows || []).filter((r) => r.keys).map((r) => ({ id: r.id, label: r.label, created: r.created, updated: r.updated, keys: r.keys.map((k) => ({ kind: k.kind, label: k.label })) })));
    },
    async get(id) { return tx("readonly", (s) => s ? req(s.get(id)) : memory.get(id)); },
    async put(row) { return tx("readwrite", (s) => s ? req(s.put(row)) : memory.set(row.id, row)); },
    async remove(id) { return tx("readwrite", (s) => s ? req(s.delete(id)) : memory.delete(id)); },
    async removeAll(prefix) {
      const db = await openDb();
      if (!db) { for (const k of [...memory.keys()]) if (String(k).startsWith(prefix)) memory.delete(k); return; }
      const keys = await tx("readonly", (s) => req(s.getAllKeys()));
      for (const k of keys) if (String(k).startsWith(prefix)) await this.remove(k);
    },
    async askToKeep() {
      try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* not offered */ }
      return false;
    },
  };
  root.Store = Store;
})(self);
