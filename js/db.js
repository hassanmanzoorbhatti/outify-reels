// Tiny IndexedDB wrapper: projects (business + files) and reels (generated mp4 blobs)
let _db = null;
const open = () => _db ? Promise.resolve(_db) : new Promise((res, rej) => {
  const r = indexedDB.open("reelmaker", 2);
  r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("projects")) d.createObjectStore("projects", { keyPath: "id" }); if (!d.objectStoreNames.contains("reels")) { const s = d.createObjectStore("reels", { keyPath: "id" }); s.createIndex("project", "projectId"); } if (!d.objectStoreNames.contains("queue")) d.createObjectStore("queue", { keyPath: "id" }); };
  r.onsuccess = () => { _db = r.result; _db.onversionchange = () => { _db.close(); _db = null; }; _db.onclose = () => { _db = null; }; res(_db); }; r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("Storage is blocked by another tab"));
});
const run = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store), q = fn(s); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error("Could not save (storage full?)")); setTimeout(() => rej(new Error("Save timed out")), 20000); }); };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const putProject = (p) => run("projects", "readwrite", (s) => s.put(p));
export const getProject = (id) => run("projects", "readonly", (s) => s.get(id));
export const listProjects = async () => (await run("projects", "readonly", (s) => s.getAll())).sort((a, b) => b.updated - a.updated);
export const putReel = (r) => run("reels", "readwrite", (s) => s.put(r));
export const listReels = (projectId) => run("reels", "readonly", (s) => s.index("project").getAll(projectId));
export const delReel = (id) => run("reels", "readwrite", (s) => s.delete(id));
export async function delProject(id) { for (const r of await listReels(id)) await delReel(r.id); return run("projects", "readwrite", (s) => s.delete(id)); }
export const putJob = (j) => run("queue", "readwrite", (s) => s.put(j));
export const delJob = (id) => run("queue", "readwrite", (s) => s.delete(id));
export const listJobs = async () => (await run("queue", "readonly", (s) => s.getAll())).sort((a, b) => a.created - b.created);
