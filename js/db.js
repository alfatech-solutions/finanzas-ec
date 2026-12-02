// Almacenamiento local (IndexedDB). Nada sale del teléfono salvo lo que el usuario exporte.
const DB_NAME = 'finanzas-ec';
const VERSION = 1;
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      const m = db.createObjectStore('movimientos', { keyPath: 'id' });
      m.createIndex('fecha', 'fecha');
      m.createIndex('hash', 'hash');
      db.createObjectStore('metas', { keyPath: 'id' });
      db.createObjectStore('config', { keyPath: 'k' });
      db.createObjectStore('importados', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const db = {
  all: (store) => tx(store, 'readonly', (s) => s.getAll()),
  get: (store, key) => tx(store, 'readonly', (s) => s.get(key)),
  put: (store, val) => tx(store, 'readwrite', (s) => s.put(val)),
  putMany: (store, vals) => tx(store, 'readwrite', (s) => vals.forEach((v) => s.put(v))),
  del: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
  clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
  async getConfig(k, def) { const r = await this.get('config', k); return r ? r.v : def; },
  setConfig(k, v) { return this.put('config', { k, v }); },
  async exportAll() {
    const out = {};
    for (const s of ['movimientos', 'metas', 'config', 'importados']) out[s] = await this.all(s);
    return { app: 'finanzas-ec', version: 1, exportado: new Date().toISOString(), ...out };
  },
  async importAll(data) {
    if (data.app !== 'finanzas-ec') throw new Error('Archivo no reconocido');
    for (const s of ['movimientos', 'metas', 'config', 'importados']) {
      await this.clear(s);
      if (data[s]?.length) await this.putMany(s, data[s]);
    }
  },
  async wipe() { for (const s of ['movimientos', 'metas', 'config', 'importados']) await this.clear(s); },
};
