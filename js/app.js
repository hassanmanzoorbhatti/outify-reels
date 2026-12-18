import { TEMPLATES, baseOf } from "../templates/index.js";
import { decodeMono, buildVoiceover, SR } from "./audio.js";
import { prepareLogo, autoLogoW } from "./logoprep.js?v=4";
import { encodeReel, supported } from "./encode.js?v=5";
import { renderInWorker, workerOk } from "./render.js?v=1";
import { icon, hydrate } from "./icons.js";
import * as DB from "./db.js?v=6";
import { pickMessage } from "./messages.js?v=7";
import * as PWA from "./pwa.js";
import { makeWhatsAppSafe, closeRemux } from "./remux.js?v=1";

const $ = (id) => document.getElementById(id);
const S = { assets: {}, tplSamples: {}, sel: new Set([TEMPLATES[0].id]), logoImg: null, logoBlob: null, logoName: "", logoCanvas: null, mode: "asis", logoW: 400, autoW: true,
  clip: null, clipBlob: null, clipName: "", reel: null, k: 0.6667, busy: false, abort: null, ready: {}, tSet: false,
  queue: [], paused: false, cur: null, mem: [], msgs: {}, open: new Set(), rurls: [] };

function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2800); }
const fmtPhone = (p) => { const d = p.replace(/\D/g, ""); return /^07\d{9}$/.test(d) ? d.slice(0, 5) + " " + d.slice(5) : p.trim(); };
const intlPhone = (p) => { let d = p.replace(/\D/g, ""); if (d.startsWith("0044")) d = d.slice(2); if (d.startsWith("0")) d = "44" + d.slice(1); return d ? "+" + d : ""; };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "business";
const rawName = () => $("name").value.trim().replace(/\s+/g, " ");
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tplById = (id) => TEMPLATES.find((t) => t.id === id);
const firstTpl = () => tplById([...S.sel][0]);
const ago = (t) => { const d = (Date.now() - t) / 60000; return d < 1 ? "just now" : d < 60 ? Math.floor(d) + " min ago" : d < 1440 ? Math.floor(d / 60) + " h ago" : Math.floor(d / 1440) + " d ago"; };
const uid = () => DB.uid();
// With the worker doing the rendering the page can keep its own assets loaded (so the preview works while rendering), except on low-memory devices.
const keepAssets = () => workerOk() && (navigator.deviceMemory || 8) > 4;
const logoPct = () => (S.logoCanvas ? Math.round((S.logoW / (S.logoCanvas.width / S.logoCanvas.height)) / 1920 * 100) : Math.round(S.logoW / 3 / 19.2)) + "%";
const setLogoLbl = () => { $("logoW").value = S.logoW; $("logoWv").textContent = logoPct(); };
const dummyClip = () => S.dummy || (S.dummy = Float32Array.from({ length: SR }, (_, i) => 0.3 * Math.sin(i * 0.05)));

// ------------------------------------------------ boot
window.addEventListener("error", (e) => toast("Error: " + (e.message || "unknown")));
window.addEventListener("unhandledrejection", (e) => toast("Error: " + (e.reason && e.reason.message || e.reason)));
async function boot() {
  hydrate(); renderTemplates(); renderQueue(); PWA.registerSW();
  if (!supported()) { $("goHint").textContent = "This browser can't encode video. Open in Chrome, Edge or Safari 16.4+."; $("goHint").classList.add("warn"); }
  try { await ensureTemplate(TEMPLATES[0], (p) => { $("loadfill").style.width = p * 100 + "%"; }); }
  catch (e) { toast("Could not load assets: " + e.message); console.error(e); }
  $("loadbar").style.opacity = 0; refresh(); renderReady();
  $("optNotify").checked = localStorage.getItem("notify") === "1" && "Notification" in window && Notification.permission === "granted";
  $("optAuto").checked = localStorage.getItem("auto") !== "0";
  const bar = () => $("installBtn").classList.toggle("hide", PWA.isStandalone() || !(PWA.canPrompt() || PWA.isIOS()));
  PWA.onInstallable(bar); bar();
  restoreQueue();
}
function freeAssets(o, seen = new Set()) {
  if (!o || typeof o !== "object" || seen.has(o)) return; seen.add(o);
  if (typeof ImageBitmap !== "undefined" && o instanceof ImageBitmap) { try { o.close(); } catch (e) {} return; }
  if (o instanceof ArrayBuffer || ArrayBuffer.isView(o)) return;
  for (const k of Object.keys(o)) freeAssets(o[k], seen);
}
function releaseAll() { for (const id of Object.keys(S.ready)) { freeAssets(S.assets[id]); delete S.assets[id]; delete S.ready[id]; } S.reel = null; }
async function ensureTemplate(t, onP) {
  if (S.ready[t.id]) return;
  S.assets[t.id] = await t.load(baseOf(t), onP);
  S.tplSamples[t.id] = await decodeMono(S.assets[t.id].tpl);
  S.ready[t.id] = true;
}

// ------------------------------------------------ tabs (mobile)
function showPanel(id) { document.body.dataset.tab = id; document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("on", p.id === id)); document.querySelectorAll(".ft").forEach((t) => t.classList.toggle("on", t.dataset.p === id)); window.scrollTo({ top: 0 }); }
$("ftabs").addEventListener("click", (e) => { const b = e.target.closest(".ft"); if (b) showPanel(b.dataset.p); });

// ------------------------------------------------ reel picker
function renderTemplates() {
  const box = $("tplList"); box.innerHTML = "";
  for (const t of TEMPLATES) {
    const d = document.createElement("div"); d.className = "tpl" + (S.sel.has(t.id) ? " on" : ""); d.dataset.id = t.id;
    d.innerHTML = `<img src="${baseOf(t)}${t.poster}" alt=""><div class="tb"><b>${esc(t.title)}</b><p>${esc(t.blurb)}</p><div class="meta"><span class="pill">${esc(t.duration)}</span></div></div><div class="chk">${icon("check", 13)}</div>`;
    box.appendChild(d);
  }
  $("selInfo").textContent = S.sel.size + " selected";
}
$("tplList").addEventListener("click", async (e) => {
  const c = e.target.closest(".tpl"); if (!c) return; const id = c.dataset.id;
  if (S.sel.has(id)) { if (S.sel.size === 1) return toast("Keep at least one reel selected"); S.sel.delete(id); } else { S.sel.add(id); }
  renderTemplates();
  if (!S.busy) {
    const f = firstTpl();
    for (const rid of Object.keys(S.ready)) if (rid !== f.id) { freeAssets(S.assets[rid]); delete S.assets[rid]; delete S.ready[rid]; }
    if (!S.ready[f.id]) { S.reel = null; try { await ensureTemplate(f); } catch (er) { toast("Template failed to load"); } }
  }
  refresh();
});

// ------------------------------------------------ inputs
function dropWire(drop, input, onFile) { drop.addEventListener("click", () => input.click()); input.addEventListener("change", () => { if (input.files[0]) onFile(input.files[0]); input.value = ""; }); }
async function onLogo(file) {
  try { S.logoImg = await createImageBitmap(file); S.logoBlob = file; S.logoName = file.name || "logo"; }
  catch (e) { return toast("Could not read that image"); }
  $("logoDrop").classList.add("ok"); $("logoInfo").textContent = S.logoName; $("logoOpts").classList.remove("hide"); buildLogo();
}
function buildLogo() {
  if (!S.logoImg) return;
  try { S.logoCanvas = prepareLogo(S.logoImg, S.mode); } catch (e) { return toast(e.message); }
  const th = $("logoThumb"); th.innerHTML = ""; const im = document.createElement("img"); im.src = S.logoCanvas.toDataURL("image/png"); th.appendChild(im);
  if (S.autoW) S.logoW = autoLogoW(S.logoCanvas);
  setLogoLbl(); refresh();
}
async function onClip(file) {
  try {
    const samples = await decodeMono(await file.arrayBuffer());
    S.clip = samples; S.clipBlob = file; S.clipName = file.name || "name clip";
    $("clipDrop").classList.add("ok"); $("clipInfo").textContent = `${(samples.length / SR).toFixed(1)}s · ${S.clipName}`;
    const a = $("clipAudio"); if (S.clipUrl) URL.revokeObjectURL(S.clipUrl); S.clipUrl = URL.createObjectURL(file); a.src = S.clipUrl; a.classList.remove("hide"); refresh();
  } catch (e) { toast("Could not read that audio"); console.error(e); }
}
function resetForm() {
  $("name").value = ""; $("phone").value = ""; S.logoImg = null; S.logoBlob = null; S.logoCanvas = null; S.clip = null; S.clipBlob = null; S.tSet = false; S.reel = null; S.autoW = true;
  $("logoThumb").innerHTML = icon("image", 20); $("logoInfo").textContent = "PNG or JPG"; $("logoDrop").classList.remove("ok");
  $("clipInfo").textContent = "ElevenLabs mp3"; $("clipDrop").classList.remove("ok"); $("clipAudio").classList.add("hide"); $("clipAudio").removeAttribute("src");
  $("logoMore").classList.add("hide"); $("logoOpts").classList.add("hide"); $("logoMore").classList.remove("open"); $("prevCard").classList.add("hide"); refresh();
}

// ------------------------------------------------ preview (left panel)
let rebuildT = 0;
const readyToAdd = () => !!(rawName() && $("phone").value.trim() && S.logoCanvas && (S.clip || $("optVoice").checked));
function refresh() {
  const ok = readyToAdd(), n = S.sel.size;
  $("go").disabled = !ok || !supported(); $("goTxt").textContent = n > 1 ? `Add to queue · ${n} reels` : "Add to queue";
  $("selInfo").textContent = n + " selected";
  if (supported()) { $("goHint").classList.remove("warn"); $("goHint").textContent = ok ? (S.busy ? "Rendering now. This one will wait in the queue." : "Ready to add.") : "Add name, phone and logo, plus a voice clip."; }
  const filled = [rawName(), $("phone").value.trim(), S.logoCanvas, S.clip || $("optVoice").checked].filter(Boolean).length;
  $("cCount").classList.toggle("hide", !filled); $("cCount").textContent = filled + "/4";
  clearTimeout(rebuildT); rebuildT = setTimeout(rebuild, 200);
}
function rebuild() {
  const pc = $("prevCard");
  if (S.busy && !keepAssets()) { if (S.logoCanvas) { pc.classList.remove("hide"); $("prevNote").classList.remove("hide"); } return; }
  $("prevNote").classList.add("hide");
  if (!S.logoCanvas || !S.ready[firstTpl().id]) { pc.classList.add("hide"); return; }
  const t = firstTpl(), A = S.assets[t.id], phone = fmtPhone($("phone").value) || "07XXX XXXXXX";
  try {
    const vo = buildVoiceover(S.tplSamples[t.id], A.words, S.clip || dummyClip());
    S.reel = t.create(A, { name: (rawName() || "YOUR BUSINESS").toUpperCase(), phone, logo: S.logoCanvas, logoW: S.logoW, logoBox: $("optBox").checked, edits: vo.edits, dur: vo.samples.length / SR, k: 0.5 }); S.vo = vo;
  } catch (e) { return toast(e.message); }
  pc.classList.remove("hide");
  $("durInfo").textContent = S.clip ? `${S.reel.DUR.toFixed(1)}s · name clip ${S.vo.nameLen.toFixed(1)}s` : "how the logo will look";
  const sc = $("scrub"); sc.max = (S.reel.DUR - 0.1).toFixed(1);
  $("marks").innerHTML = Object.keys(S.reel.marks).map((k, i) => `<button data-t="${k}" class="${i === 0 ? "on" : ""}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("");
  if (!S.tSet) { sc.value = Object.values(S.reel.marks)[0]; S.tSet = true; }
  drawPrev();
}
function drawPrev() {
  if (!S.reel) return; const t = Math.min(parseFloat($("scrub").value), S.reel.DUR - 0.05), cv = $("prev"), src = S.reel.frame(t);
  cv.width = src.width; cv.height = src.height; cv.getContext("2d").drawImage(src, 0, 0);
}

// ------------------------------------------------ queue
async function genVoice(text) {
  const r = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voiceId: localStorage.getItem("voiceId") || "", pin: localStorage.getItem("appPin") || "" }) });
  if (!r.ok) { let m = "Voice failed"; try { m = (await r.json()).error || m; } catch (e) {} throw new Error(m); }
  return await r.blob();
}
const persistJob = (j) => { DB.putJob({ id: j.id, name: j.name, phone: j.phone, logoBlob: j.logoBlob, logoName: j.logoName, clipBlob: j.clipBlob, clipName: j.clipName, mode: j.mode, logoW: j.logoW, autoW: j.autoW, box: j.box, tpls: j.tpls, k: j.k, created: j.created || Date.now() }).catch((e) => console.warn("queue save", e)); };
const unpersistJob = (id) => DB.delJob(id).catch(() => {});
async function restoreQueue() {
  try {
    if (navigator.locks && navigator.locks.query) { const q = await navigator.locks.query(); if ((q.held || []).some((l) => l.name === "reelmaker-render")) return; }
    const saved = await DB.listJobs(); if (!saved.length) return;
    for (const r of saved) {
      if (S.queue.some((j) => j.id === r.id)) continue;
      try {
        const bmp = await createImageBitmap(r.logoBlob); const logoCanvas = prepareLogo(bmp, r.mode || "asis");
        const clip = await decodeMono(await r.clipBlob.arrayBuffer());
        S.queue.push({ ...r, logoUrl: URL.createObjectURL(r.logoBlob), logoCanvas, clip, status: "queued", reels: r.tpls.map((id) => ({ id, status: "wait" })), p: 0 });
      } catch (e) { console.warn("restore failed", e); unpersistJob(r.id); }
    }
    renderQueue();
    if (S.queue.length) { toast(`${S.queue.length} unfinished reel${S.queue.length > 1 ? "s" : ""} restored`); if ($("optAuto").checked && !S.busy) runQueue(); }
  } catch (e) { console.warn("restore", e); }
}
async function addToQueue() {
  if (!readyToAdd()) return;
  if (!S.clip) {
    $("go").disabled = true; $("goTxt").textContent = "Making voice…";
    try { const blob = await genVoice(rawName()); await onClip(new File([blob], rawName() + " voice.mp3", { type: "audio/mpeg" })); }
    catch (e) { refresh(); if (/PIN/i.test(e.message)) $("voiceSheet").classList.remove("hide"); return toast(e.message); }
  }
  const job = { id: uid(), name: rawName(), phone: fmtPhone($("phone").value), logoBlob: S.logoBlob, logoName: S.logoName, logoUrl: URL.createObjectURL(S.logoBlob),
    logoCanvas: S.logoCanvas, clip: S.clip, clipBlob: S.clipBlob, clipName: S.clipName, mode: S.mode, logoW: S.logoW, autoW: S.autoW, box: $("optBox").checked,
    tpls: [...S.sel], k: S.k, created: Date.now(), status: "queued", reels: [...S.sel].map((id) => ({ id, status: "wait" })), p: 0 };
  S.queue.push(job); persistJob(job); resetForm(); renderQueue();
  toast(`${job.name} added · ${S.queue.filter((j) => j.status === "queued" || j.status === "rendering").length} in queue`);
  if ($("optAuto").checked && !S.busy) runQueue();
}
function renderQueue() {
  const list = $("queueList"); list.innerHTML = "";
  const active = S.queue.filter((j) => j.status === "queued" || j.status === "rendering").length, waiting = S.queue.filter((j) => j.status === "queued").length;
  const mk = (j) => {
    const st = j.status === "rendering" ? `<span class="st run">Rendering</span>` : j.status === "queued" ? `<span class="st">Waiting</span>` : j.status === "cancelled" ? `<span class="st fail">Cancelled</span>` : `<span class="st fail">Failed</span>`;
    const chips = j.reels.map((r) => { const t = tplById(r.id); return `<span class="jr ${r.status === "done" ? "done" : r.status === "run" ? "run" : r.status === "fail" ? "fail" : ""}">${esc(t.title)}</span>`; }).join("");
    const act = j.status === "queued" ? `<button class="btn danger" data-a="rm" title="Remove">${icon("x", 14)}</button>` : j.status === "rendering" ? "" : `<button class="btn ghost" data-a="retry" title="Retry">${icon("rotate-ccw", 14)}</button><button class="btn danger" data-a="rm" title="Remove">${icon("x", 14)}</button>`;
    return `<div class="job" data-id="${j.id}"><div class="thumb"><img src="${j.logoUrl}" alt=""></div><div class="jt"><b>${esc(j.name)}</b><small>${esc(j.phone)} · ${j.reels.length} reel${j.reels.length > 1 ? "s" : ""}${j.err ? " · " + esc(j.err) : ""}</small><div class="jrs">${chips}</div><div class="jp"><i id="jp_${j.id}" style="width:${Math.round(j.p * 100)}%"></i></div></div>${st}${act}</div>`;
  };
  if (S.queue.length) list.innerHTML = `<div class="qhead">Queue · ${S.queue.length}</div>` + S.queue.map(mk).join("");
  $("qEmpty").classList.toggle("hide", !!S.queue.length || !!S.cur);
  $("qCount").textContent = active; $("qCount").classList.toggle("hide", !active);
  $("qSub").textContent = S.cur ? `Rendering ${S.cur.name}` : active ? `${active} waiting` : S.queue.length ? "Needs attention" : "Queue is empty";
  $("startQ").classList.toggle("hide", S.busy || !waiting);
  const pill = $("statPill"); pill.classList.toggle("hide", !S.busy); if (S.busy) $("statTxt").textContent = `Rendering${active > 1 ? " · " + (active - 1) + " waiting" : ""}`;
}
$("queueList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]"); if (!b) return; const id = b.closest(".job").dataset.id, j = S.queue.find((x) => x.id === id); if (!j) return;
  if (b.dataset.a === "rm") { URL.revokeObjectURL(j.logoUrl); S.queue = S.queue.filter((x) => x !== j); unpersistJob(j.id); }
  if (b.dataset.a === "retry") { j.status = "queued"; j.err = ""; j.p = 0; j.reels.forEach((r) => (r.status = "wait")); S.paused = false; if (!S.busy && $("optAuto").checked) { renderQueue(); runQueue(); return; } }
  renderQueue();
});
$("startQ").addEventListener("click", () => runQueue());
$("cancel").addEventListener("click", () => S.abort && S.abort.abort());

async function runQueue() {
  if (S.busy) return; S.paused = false;
  if (!S.queue.some((j) => j.status === "queued")) return;
  S.busy = true; if (!keepAssets()) releaseAll(); renderQueue(); refresh();
  // hold a Web Lock while rendering: tells the browser this tab is busy (not safe to freeze) and lets other tabs see it
  let relLock = null, wantRel = false;
  try { navigator.locks && navigator.locks.request("reelmaker-render", () => new Promise((r) => { relLock = r; if (wantRel) r(); })); } catch (e) {}
  if ($("optNotify").checked) { const p = await PWA.askNotify(); if (p !== "granted") { $("optNotify").checked = false; localStorage.setItem("notify", "0"); } }
  let lock = null; const getLock = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch (e) {} };
  await getLock(); const onVis = () => { if (document.visibilityState === "visible" && S.busy) getLock(); }; document.addEventListener("visibilitychange", onVis);
  let made = 0;
  try {
    while (!S.paused) { const job = S.queue.find((j) => j.status === "queued"); if (!job) break; made += await runJob(job); }
  } finally {
    S.busy = false; S.cur = null; document.removeEventListener("visibilitychange", onVis); lock && lock.release().catch(() => {}); releaseAll(); closeRemux();
    wantRel = true; relLock && relLock();
    $("nowCard").classList.add("hide"); renderQueue();
    if (made) toast(`${made} reel${made > 1 ? "s" : ""} ready`);
    try { await ensureTemplate(firstTpl()); } catch (e) {}
    refresh();
  }
}

async function runJob(job) {
  job.status = "rendering"; job.err = ""; S.cur = job; S.abort = new AbortController();
  const now = $("nowCard"); now.classList.remove("hide"); $("nowName").textContent = job.name; $("pct").textContent = "0%"; $("eta").textContent = "starting…"; $("ringArc").style.strokeDashoffset = 103.7;
  const live = $("live"); live.width = 144; live.height = 256; const lx = live.getContext("2d"); lx.fillStyle = "#12162a"; lx.fillRect(0, 0, 144, 256);
  renderQueue(); let ok = 0, cancelled = false; const n = job.tpls.length;
  for (let i = 0; i < n && !cancelled; i++) {
    const t = tplById(job.tpls[i]), rs = job.reels[i]; rs.status = "run"; let done = false, lastErr = "";
    for (let attempt = 1; attempt <= 2 && !done; attempt++) {
      $("which").textContent = `Reel ${i + 1} of ${n} · ${t.title}${attempt > 1 ? " (retry)" : ""}`;
      try {
        await ensureTemplate(t);
        const A = S.assets[t.id], vo = buildVoiceover(S.tplSamples[t.id], A.words, job.clip), dur = vo.samples.length / SR, bitrate = job.k === 1 ? 2_200_000 : 1_200_000;
        const prog = (p, sec) => {
          const tot = (i + p) / n; job.p = tot; $("pct").textContent = Math.round(tot * 100) + "%"; $("ringArc").style.strokeDashoffset = 103.7 * (1 - tot);
          const jp = $("jp_" + job.id); if (jp) jp.style.width = Math.round(tot * 100) + "%";
          if (p > 0.02 && p < 1) { const left = (sec / p - sec) + (n - i - 1) * (sec / p); $("eta").textContent = left > 90 ? Math.ceil(left / 60) + " min left" : Math.ceil(left) + " s left"; }
        };
        const opts = { name: job.name.toUpperCase(), phone: job.phone, logoW: job.logoW, logoBox: job.box, edits: vo.edits, dur, k: job.k };
        let res = null;
        if (workerOk() && !S.noWorker) {
          try {
            const logo = await createImageBitmap(job.logoCanvas);
            res = await renderInWorker({ tpl: t.id, opts, logo, samples: vo.samples.slice(), bitrate, signal: S.abort.signal, onProgress: prog,
              onThumb: (b) => { try { lx.drawImage(b, 0, 0, 144, 256); } catch (e) {} b.close(); } });
          } catch (e) { if (e.noWorker) { S.noWorker = true; console.warn("worker unavailable, using page", e); } else throw e; }
        }
        if (!res) {
          const reel = t.create(A, { ...opts, logo: job.logoCanvas });
          res = await encodeReel(reel, vo.samples, { bitrate, signal: S.abort.signal, onProgress: (p, sec, cv) => { prog(p, sec); if (cv) lx.drawImage(cv, 0, 0, 144, 256); } });
        }
        try { $("eta").textContent = "Finishing for WhatsApp…"; res.blob = await makeWhatsAppSafe(res.blob); res.audioCodec = "aac"; }
        catch (e) { console.warn("remux failed", e); toast("Could not optimise for WhatsApp, saved as is"); }
        await saveReel(job, t, res, dur); rs.status = "done"; ok++; done = true;
      } catch (e) {
        if (e.message === "Cancelled") { cancelled = true; break; }
        console.error(e); lastErr = e.message; releaseAll();
      }
      if (!keepAssets()) releaseAll();
    }
    if (!done && !cancelled) { rs.status = "fail"; job.err = lastErr; }
    renderQueue();
  }
  const failed = job.reels.some((r) => r.status === "fail");
  if (cancelled) { job.status = "cancelled"; S.paused = true; job.reels.forEach((r) => { if (r.status === "run") r.status = "wait"; }); }
  else if (ok === 0) job.status = "failed";
  else { S.queue = S.queue.filter((j) => j !== job); URL.revokeObjectURL(job.logoUrl); unpersistJob(job.id); if (failed) toast(`${job.name}: some reels failed`); }
  if (ok && document.hidden && $("optNotify").checked) PWA.notify("Your reels are ready 🎬", `${job.name} · ${ok} reel${ok > 1 ? "s" : ""}`);
  S.cur = null; renderQueue(); return ok;
}

// ------------------------------------------------ save + ready panel
async function saveReel(job, t, res, dur) {
  const rec = { title: t.title, templateId: t.id, size: res.blob.size, dur, audio: res.audioCodec, created: Date.now(), blob: res.blob };
  try {
    const key = slug(job.name) + "|" + job.phone.replace(/\D/g, "");
    const all = await DB.listProjects(); const ex = all.find((p) => p.key === key); const pid = ex ? ex.id : uid();
    await DB.putProject({ id: pid, key, name: job.name, phone: job.phone, logoBlob: job.logoBlob, logoName: job.logoName, mode: job.mode, logoW: job.logoW, autoW: job.autoW, box: job.box,
      clipBlob: job.clipBlob, clipName: job.clipName, created: ex ? ex.created : Date.now(), updated: Date.now() });
    await DB.putReel({ id: uid(), projectId: pid, ...rec });
  } catch (e) {
    console.warn("save failed", e); toast("Reel is ready, but could not be saved to history");
    const pid = "mem_" + slug(job.name); S.mem.push({ p: { id: pid, name: job.name, phone: job.phone, logoBlob: job.logoBlob, updated: Date.now() }, r: { id: uid(), projectId: pid, ...rec } });
  }
  renderReady();
}
async function renderReady() {
  let projects = [], reelsBy = {};
  try { projects = await DB.listProjects(); for (const p of projects) reelsBy[p.id] = await DB.listReels(p.id); } catch (e) { console.warn(e); }
  for (const m of S.mem) { let p = projects.find((x) => x.id === m.p.id); if (!p) { p = m.p; projects.push(p); reelsBy[p.id] = []; } reelsBy[p.id].push(m.r); }
  projects = projects.filter((p) => (reelsBy[p.id] || []).length || !String(p.id).startsWith("mem_"));
  projects.sort((a, b) => Math.max(0, ...(reelsBy[b.id] || []).map((r) => r.created)) - Math.max(0, ...(reelsBy[a.id] || []).map((r) => r.created)) || b.updated - a.updated);
  S.rurls.forEach((u) => URL.revokeObjectURL(u)); S.rurls = [];
  const box = $("readyList"), total = projects.reduce((n, p) => n + (reelsBy[p.id] || []).length, 0);
  $("rCount").textContent = total; $("rCount").classList.toggle("hide", !total); $("rSub").textContent = total ? `${total} reel${total > 1 ? "s" : ""} · ${projects.length} business${projects.length > 1 ? "es" : ""}` : "Finished reels appear here";
  if (!projects.length) { box.innerHTML = `<div class="empty">${icon("inbox", 34)}<p>No reels yet.<br>Finished reels land here, ready to download.</p></div>`; return; }
  if (!S.openInit) { S.openInit = true; projects.slice(0, 2).forEach((p) => S.open.add(p.id)); }
  box.innerHTML = "";
  projects.forEach((p, idx) => {
    const reels = (reelsBy[p.id] || []).sort((a, b) => b.created - a.created), open = S.open.has(p.id);
    const th = p.logoBlob ? (() => { const u = URL.createObjectURL(p.logoBlob); S.rurls.push(u); return `<img src="${u}" alt="">`; })() : icon("building-2", 18);
    const g = document.createElement("div"); g.className = "grp"; g.dataset.id = p.id;
    g.innerHTML = `<div class="gh"><div class="thumb">${th}</div><div class="tt"><b>${esc(p.name)}</b><small>${esc(p.phone)} · ${ago(reels[0] ? reels[0].created : p.updated)}</small></div><div class="cnt2">${icon("film", 13)}${reels.length}${icon(open ? "chevron-up" : "chevron-down", 15)}</div></div>`;
    if (open) {
      const gb = document.createElement("div"); gb.className = "gb";
      gb.innerHTML = reels.map((r) => { const t = tplById(r.templateId); const poster = t ? `<img class="pz" src="${baseOf(t)}${t.poster}" alt="">` : "";
        return `<div class="rrow" data-r="${r.id}">${poster}<div class="rt"><b>${esc(r.title)}</b><small>${mb(r.size)} · ${r.dur.toFixed(0)}s · ${ago(r.created)}</small></div>
        <button class="btn ghost" data-a="play" title="Play">${icon("play", 14)}</button><a class="btn main2 ghost" data-a="dl" title="Download">${icon("download", 14)}</a><button class="btn ghost" data-a="sh" title="Share">${icon("share-2", 14)}</button><button class="btn danger" data-a="rm" title="Delete">${icon("trash-2", 13)}</button></div>`; }).join("");
      const msg = S.msgs[p.id] || (S.msgs[p.id] = pickMessage(p.name));
      gb.insertAdjacentHTML("beforeend", `<div class="msgbox"><em><span>WhatsApp message</span><small id="ml_${p.id}">${msg.length} chars</small></em><textarea rows="3" readonly id="mt_${p.id}">${esc(msg)}</textarea>
        <div class="row"><button class="btn ghost" data-a="shuf">${icon("shuffle", 13)}New</button><button class="btn ghost" data-a="cpm">${icon("copy", 13)}Message</button><button class="btn ghost" data-a="cpt">${icon("phone", 13)}${esc(intlPhone(p.phone) || "Number")}</button></div></div>
        <div class="row"><button class="btn ghost" data-a="more">${icon("wand-sparkles", 14)}Make more reels</button><button class="btn danger" data-a="del" style="flex:.4">${icon("trash-2", 13)}</button></div>`);
      g.appendChild(gb);
      reels.forEach((r) => { const a = gb.querySelector(`[data-r="${r.id}"] [data-a="dl"]`); if (a) { const u = URL.createObjectURL(r.blob); S.rurls.push(u); a.href = u; a.download = `${slug(p.name)}_${r.templateId}.mp4`; } });
      g._p = p; g._reels = reels;
    }
    g.querySelector(".gh").addEventListener("click", () => { S.open.has(p.id) ? S.open.delete(p.id) : S.open.add(p.id); renderReady(); });
    box.appendChild(g);
  });
}
$("readyList").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-a]"); if (!b || b.dataset.a === "dl") return; const g = b.closest(".grp"); if (!g || !g._p) return; const p = g._p, a = b.dataset.a;
  const row = b.closest(".rrow"), r = row && g._reels.find((x) => x.id === row.dataset.r), file = r && `${slug(p.name)}_${r.templateId}.mp4`;
  if (a === "play") { let v = row.nextElementSibling; if (v && v.tagName === "VIDEO") { v.remove(); return; } v = document.createElement("video"); v.className = "rvid"; v.controls = true; v.playsInline = true; const u = URL.createObjectURL(r.blob); S.rurls.push(u); v.src = u; row.after(v); v.play().catch(() => {}); }
  else if (a === "sh") shareBlob(r.blob, file);
  else if (a === "rm") { if (String(p.id).startsWith("mem_")) S.mem = S.mem.filter((m) => m.r.id !== r.id); else await DB.delReel(r.id); renderReady(); }
  else if (a === "del") { if (confirm(`Delete "${p.name}" and its reels?`)) { S.mem = S.mem.filter((m) => m.p.id !== p.id); if (!String(p.id).startsWith("mem_")) await DB.delProject(p.id); renderReady(); } }
  else if (a === "shuf") { const m = (S.msgs[p.id] = pickMessage(p.name)); $("mt_" + p.id).value = m; $("ml_" + p.id).textContent = m.length + " chars"; }
  else if (a === "cpm") copy($("mt_" + p.id).value, "Message copied");
  else if (a === "cpt") copy(intlPhone(p.phone), "Number copied");
  else if (a === "more") loadProject(p);
});
async function shareBlob(blob, file) {
  try { const f = new File([blob], file, { type: "video/mp4" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: file });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; a.click(); toast("Sharing isn't supported here, downloading instead"); }
  } catch (e) { if (e.name !== "AbortError") toast("Share failed"); }
}
async function copy(txt, ok) { try { await navigator.clipboard.writeText(txt); } catch (e) { const t = document.createElement("textarea"); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); } toast(ok); }
async function loadProject(p) {
  $("name").value = p.name; $("phone").value = p.phone; S.mode = p.mode || "asis"; S.autoW = p.autoW !== false; S.logoW = p.logoW || 400; S.tSet = false; $("optBox").checked = !!p.box;
  [...$("modeChips").children].forEach((c) => c.classList.toggle("on", c.dataset.m === S.mode));
  if (p.logoBlob) { await onLogo(new File([p.logoBlob], p.logoName || "logo", { type: p.logoBlob.type })); if (!S.autoW) { S.logoW = p.logoW; setLogoLbl(); refresh(); } }
  if (p.clipBlob) await onClip(new File([p.clipBlob], p.clipName || "name clip", { type: p.clipBlob.type }));
  showPanel("pCreate"); toast("Loaded. Pick reels and add to queue.");
}

// ------------------------------------------------ wiring
dropWire($("logoDrop"), $("logoFile"), onLogo); dropWire($("clipDrop"), $("clipFile"), onClip);
$("name").addEventListener("input", refresh); $("phone").addEventListener("input", refresh);
$("phone").addEventListener("blur", () => { $("phone").value = fmtPhone($("phone").value); refresh(); });
$("logoMore").addEventListener("click", () => { $("logoOpts").classList.toggle("hide"); $("logoMore").classList.toggle("open"); });
$("modeChips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.mode = b.dataset.m; [...$("modeChips").children].forEach((c) => c.classList.toggle("on", c === b)); S.autoW = true; buildLogo(); });
$("optBox").addEventListener("change", refresh);
$("logoW").addEventListener("input", () => { S.autoW = false; S.logoW = +$("logoW").value; setLogoLbl(); refresh(); });
$("logoAuto").addEventListener("click", () => { S.autoW = true; buildLogo(); });
$("qChips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.k = +b.dataset.k; [...$("qChips").children].forEach((c) => c.classList.toggle("on", c === b)); });
$("scrub").addEventListener("input", () => { [...$("marks").children].forEach((c) => c.classList.remove("on")); drawPrev(); });
$("marks").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b || !S.reel) return; $("scrub").value = S.reel.marks[b.dataset.t]; [...$("marks").children].forEach((c) => c.classList.toggle("on", c === b)); drawPrev(); });
$("go").addEventListener("click", addToQueue);
$("optVoice").addEventListener("change", () => { localStorage.setItem("autoVoice", $("optVoice").checked ? "1" : "0"); refresh(); });
$("optVoice").checked = localStorage.getItem("autoVoice") !== "0";
$("voiceBtn").addEventListener("click", () => { $("voiceId").value = localStorage.getItem("voiceId") || ""; $("appPin").value = localStorage.getItem("appPin") || ""; $("voiceSheet").classList.remove("hide"); });
const saveVoice = () => { localStorage.setItem("voiceId", $("voiceId").value.trim()); localStorage.setItem("appPin", $("appPin").value.trim()); };
$("voiceSave").addEventListener("click", () => { saveVoice(); $("voiceSheet").classList.add("hide"); toast("Saved"); });
$("voiceSheet").addEventListener("click", (e) => { if (e.target.id === "voiceSheet") $("voiceSheet").classList.add("hide"); });
$("voiceTest").addEventListener("click", async () => { saveVoice(); $("voiceTest").disabled = true; try { const b = await genVoice(rawName() || "Smith and Sons Plumbing"); const au = $("voiceAudio"); au.src = URL.createObjectURL(b); au.classList.remove("hide"); au.play().catch(() => {}); } catch (e) { toast(e.message); } $("voiceTest").disabled = false; });
$("optAuto").addEventListener("change", () => { localStorage.setItem("auto", $("optAuto").checked ? "1" : "0"); if ($("optAuto").checked && !S.busy) runQueue(); });
$("optNotify").addEventListener("change", async () => { if ($("optNotify").checked) { const p = await PWA.askNotify(); if (p !== "granted") { $("optNotify").checked = false; toast(p === "unsupported" ? "Notifications aren't supported here" : "Notifications are blocked in browser settings"); } } localStorage.setItem("notify", $("optNotify").checked ? "1" : "0"); });
$("installBtn").addEventListener("click", async () => { if (PWA.canPrompt()) { if (await PWA.promptInstall()) toast("Installed"); } else $("iosSheet").classList.remove("hide"); });
$("iosClose").addEventListener("click", () => $("iosSheet").classList.add("hide"));
boot();

// preview sits next to the form on desktop (middle panel), under the form on phones
{ const mq = matchMedia("(min-width:1000px)"); const place = () => $(mq.matches ? "prevSlot" : "prevHome").appendChild($("prevCard")); place(); mq.addEventListener("change", place); }
