// Tiny IndexedDB wrapper: projects (business + files) and reels (generated mp4 blobs)
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open("reelmaker", 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("projects", { keyPath: "id" }); const s = d.createObjectStore("reels", { keyPath: "id" }); s.createIndex("project", "projectId"); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const run = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store), q = fn(s); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const putProject = (p) => run("projects", "readwrite", (s) => s.put(p));
export const getProject = (id) => run("projects", "readonly", (s) => s.get(id));
export const listProjects = async () => (await run("projects", "readonly", (s) => s.getAll())).sort((a, b) => b.updated - a.updated);
export const putReel = (r) => run("reels", "readwrite", (s) => s.put(r));
export const listReels = (projectId) => run("reels", "readonly", (s) => s.index("project").getAll(projectId));
export const delReel = (id) => run("reels", "readwrite", (s) => s.delete(id));
export async function delProject(id) { for (const r of await listReels(id)) await delReel(r.id); return run("projects", "readwrite", (s) => s.delete(id)); }
