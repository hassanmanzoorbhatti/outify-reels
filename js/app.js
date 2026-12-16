import { TEMPLATES, baseOf } from "../templates/index.js";
import { decodeMono, buildVoiceover, SR } from "./audio.js";
import { prepareLogo, autoLogoW } from "./logoprep.js?v=3";
import { encodeReel, supported } from "./encode.js?v=4";
import { icon, hydrate } from "./icons.js";
import * as DB from "./db.js?v=5";
import { pickMessage } from "./messages.js";
import * as PWA from "./pwa.js";

const $ = (id) => document.getElementById(id);
const S = { assets: {}, tplSamples: {}, sel: new Set([TEMPLATES[0].id]), logoImg: null, logoBlob: null, logoName: "", mode: "asis", logoW: 700, autoW: true,
  clip: null, clipBlob: null, clipName: "", reel: null, k: 1, busy: false, abort: null, projectId: null, ready: {}, tSet: false, urls: [] };

function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2800); }
const fmtPhone = (p) => { const d = p.replace(/\D/g, ""); return /^07\d{9}$/.test(d) ? d.slice(0, 5) + " " + d.slice(5) : p.trim(); };
const intlPhone = (p) => { let d = p.replace(/\D/g, ""); if (d.startsWith("0044")) d = d.slice(2); if (d.startsWith("0")) d = "44" + d.slice(1); return d ? "+" + d : ""; };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "business";
const bizName = () => $("name").value.trim().replace(/\s+/g, " ").toUpperCase();
const rawName = () => $("name").value.trim().replace(/\s+/g, " ");
const mb = (n) => (n / 1048576).toFixed(1) + " MB";
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tplById = (id) => TEMPLATES.find((t) => t.id === id);
const ago = (t) => { const d = (Date.now() - t) / 60000; return d < 1 ? "just now" : d < 60 ? Math.floor(d) + " min ago" : d < 1440 ? Math.floor(d / 60) + " h ago" : Math.floor(d / 1440) + " d ago"; };

// ------------------------------------------------ boot
window.addEventListener("error", (e) => toast("Error: " + (e.message || "unknown")));
window.addEventListener("unhandledrejection", (e) => toast("Error: " + (e.reason && e.reason.message || e.reason)));
async function boot() {
  hydrate(); renderTemplates(); PWA.registerSW();
  if (!supported()) { $("goHint").textContent = "This browser can't encode video. Open in Chrome, Edge or Safari 16.4+."; $("goHint").classList.add("warn"); }
  try {
    const first = TEMPLATES[0];
    await ensureTemplate(first, (p) => { $("loadfill").style.width = p * 100 + "%"; });
  } catch (e) { toast("Could not load assets: " + e.message); console.error(e); return; }
  $("loadbar").style.opacity = 0; refresh(); refreshProjects();
  $("optNotify").checked = localStorage.getItem("notify") === "1" && "Notification" in window && Notification.permission === "granted";
  const bar = () => $("installBtn").classList.toggle("hide", PWA.isStandalone() || !(PWA.canPrompt() || PWA.isIOS()));
  PWA.onInstallable(bar); bar();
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

// ------------------------------------------------ template cards
function renderTemplates() {
  const box = $("tplList"); box.innerHTML = "";
  for (const t of TEMPLATES) {
    const d = document.createElement("div"); d.className = "tpl" + (S.sel.has(t.id) ? " on" : ""); d.dataset.id = t.id;
    d.innerHTML = `<img src="${baseOf(t)}${t.poster}" alt=""><div class="tb"><b>${esc(t.title)}</b><p>${esc(t.blurb)}</p><div class="meta"><span class="pill">${esc(t.duration)}</span><span class="pill">9:16</span></div></div><div class="chk">${icon("check", 14)}</div>`;
    box.appendChild(d);
  }
  const soon = document.createElement("div"); soon.className = "soon"; soon.textContent = "More reel templates coming soon"; box.appendChild(soon);
  $("selInfo").textContent = S.sel.size + " selected";
}
$("tplList").addEventListener("click", async (e) => {
  const c = e.target.closest(".tpl"); if (!c) return; const id = c.dataset.id;
  if (S.sel.has(id)) { if (S.sel.size === 1) return toast("Keep at least one reel selected"); S.sel.delete(id); } else { S.sel.add(id); }
  renderTemplates();
  const f = firstTpl();
  for (const rid of Object.keys(S.ready)) if (rid !== f.id) { freeAssets(S.assets[rid]); delete S.assets[rid]; delete S.ready[rid]; } // keep only one template in memory
  if (!S.ready[f.id]) { toast("Loading template…"); try { S.reel = null; await ensureTemplate(f); } catch (er) { toast("Template failed to load"); } }
  refresh();
});

// ------------------------------------------------ inputs
function dropWire(drop, input, onFile) {
  drop.addEventListener("click", () => input.click());
  input.addEventListener("change", () => input.files[0] && onFile(input.files[0]));
}
async function onLogo(file) {
  try { S.logoImg = await createImageBitmap(file); S.logoBlob = file; S.logoName = file.name || "logo"; }
  catch (e) { return toast("Could not read that image"); }
  $("logoDrop").classList.add("ok"); $("logoInfo").textContent = S.logoName; $("logoMore").classList.remove("hide"); buildLogo();
}
function buildLogo() {
  if (!S.logoImg) return;
  try { S.logoCanvas = prepareLogo(S.logoImg, S.mode); } catch (e) { return toast(e.message); }
  const th = $("logoThumb"); th.innerHTML = ""; const im = document.createElement("img"); im.src = S.logoCanvas.toDataURL("image/png"); th.appendChild(im);
  if (S.autoW) { S.logoW = autoLogoW(S.logoCanvas); $("logoW").value = S.logoW; $("logoWv").textContent = S.logoW; }
  refresh();
}
async function onClip(file) {
  try {
    const samples = await decodeMono(await file.arrayBuffer());
    S.clip = samples; S.clipBlob = file; S.clipName = file.name || "name clip";
    $("clipDrop").classList.add("ok"); $("clipInfo").textContent = `${(samples.length / SR).toFixed(1)}s · ${S.clipName}`;
    const a = $("clipAudio"); if (S.clipUrl) URL.revokeObjectURL(S.clipUrl); S.clipUrl = URL.createObjectURL(file); a.src = S.clipUrl; a.classList.remove("hide"); refresh();
  } catch (e) { toast("Could not read that audio"); console.error(e); }
}

// ------------------------------------------------ preview
let rebuildT = 0;
const readyToMake = () => !!(S.ready[[...S.sel][0]] && bizName() && $("phone").value.trim() && S.logoCanvas && S.clip);
function refresh() {
  const ok = readyToMake(), n = S.sel.size;
  $("go").disabled = !ok || S.busy || !supported(); $("goTxt").textContent = n > 1 ? `Generate ${n} reels` : "Generate reel";
  $("selInfo").textContent = n + " selected";
  if (supported()) { $("goHint").classList.remove("warn"); $("goHint").textContent = ok ? "Ready. About 2–5 minutes per reel." : "Add name, phone, logo and voice clip."; }
  clearTimeout(rebuildT); rebuildT = setTimeout(rebuild, 120);
}
const firstTpl = () => tplById([...S.sel][0]);
function rebuild() {
  if (!readyToMake()) { $("prevCard").classList.add("hide"); $("stepN").textContent = "3"; return; }
  const t = firstTpl(), A = S.assets[t.id], phone = fmtPhone($("phone").value);
  try {
    const vo = buildVoiceover(S.tplSamples[t.id], A.words, S.clip);
    S.reel = t.create(A, { name: bizName(), phone, logo: S.logoCanvas, logoW: S.logoW, logoBox: $("optBox").checked, edits: vo.edits, dur: vo.samples.length / SR, k: 0.5 }); S.vo = vo;
  } catch (e) { return toast(e.message); }
  $("prevCard").classList.remove("hide"); $("stepN").textContent = "4";
  $("durInfo").textContent = `${S.reel.DUR.toFixed(1)}s · name clip ${S.vo.nameLen.toFixed(1)}s`;
  const sc = $("scrub"); sc.max = (S.reel.DUR - 0.1).toFixed(1);
  $("marks").innerHTML = Object.keys(S.reel.marks).map((k, i) => `<button data-t="${k}" class="${i === 0 ? "on" : ""}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("");
  if (!S.tSet) { sc.value = Object.values(S.reel.marks)[0]; S.tSet = true; }
  drawPrev();
}
function drawPrev() {
  if (!S.reel) return; const t = Math.min(parseFloat($("scrub").value), S.reel.DUR - 0.05), cv = $("prev"), src = S.reel.frame(t);
  cv.width = src.width; cv.height = src.height; cv.getContext("2d").drawImage(src, 0, 0);
}

// ------------------------------------------------ generate
const fileOf = (name, t) => `${slug(name)}_${t.id}.mp4`;
async function generate() {
  if (S.busy) return; S.busy = true; $("go").disabled = true; $("prog").classList.remove("hide"); $("results").innerHTML = "";
  if ($("optNotify").checked) { const p = await PWA.askNotify(); if (p !== "granted") { $("optNotify").checked = false; localStorage.setItem("notify", "0"); } }
  const name = bizName(), phone = fmtPhone($("phone").value), ids = [...S.sel], logo = S.logoCanvas, logoW = S.logoW, k = S.k, logoBox = $("optBox").checked;
  let lock = null; try { lock = await navigator.wakeLock?.request("screen"); } catch (e) {}
  S.abort = new AbortController(); let okN = 0, failed = [];
  releaseAll(); // free memory from previews before the heavy work
  try {
    const live = $("live"); live.width = 144; live.height = 256; const lx = live.getContext("2d");
    for (let i = 0; i < ids.length; i++) {
      const t = tplById(ids[i]); let done = false;
      for (let attempt = 1; attempt <= 2 && !done; attempt++) {
        $("which").textContent = `Reel ${i + 1} of ${ids.length} · ${t.title}${attempt > 1 ? " (retry)" : ""}`;
        try {
          await ensureTemplate(t);
          const A = S.assets[t.id], vo = buildVoiceover(S.tplSamples[t.id], A.words, S.clip), dur = vo.samples.length / SR;
          const reel = t.create(A, { name, phone, logo, logoW, logoBox, edits: vo.edits, dur, k });
          const res = await encodeReel(reel, vo.samples, { bitrate: k === 1 ? 2_200_000 : 1_200_000, signal: S.abort.signal, onProgress: (p, sec, cv) => {
            const tot = (i + p) / ids.length; $("pct").textContent = Math.round(tot * 100) + "%"; $("ringArc").style.strokeDashoffset = 103.7 * (1 - tot);
            if (p > 0.02 && p < 1) { const left = (sec / p - sec) + (ids.length - i - 1) * (sec / p); $("eta").textContent = left > 90 ? Math.ceil(left / 60) + " min left" : Math.ceil(left) + " s left"; }
            if (cv) lx.drawImage(cv, 0, 0, 144, 256);
          } });
          await showOne(t, res, dur, name, phone, okN === 0); okN++; done = true;
        } catch (e) {
          if (e.message === "Cancelled") throw e;
          console.error(e); releaseAll();
          if (attempt === 2) { failed.push(t.title); addFailCard(t.title, e.message); }
        }
        releaseAll(); // free this template's memory before the next reel
      }
    }
    if (okN) { toast(okN > 1 ? `${okN} reels ready` : "Reel ready"); if ($("optNotify").checked && document.hidden) PWA.notify("Your reel is ready 🎬", `${rawName()} · ${okN} reel${okN > 1 ? "s" : ""}`); }
    else toast("Could not make the reel on this phone");
  } catch (e) { if (e.message !== "Cancelled") { toast(e.message); console.error(e); } else toast("Cancelled"); }
  finally { S.busy = false; lock && lock.release().catch(() => {}); $("prog").classList.add("hide"); $("ringArc").style.strokeDashoffset = 103.7; releaseAll(); try { await ensureTemplate(firstTpl()); } catch (e) {} refresh(); }
}

async function showOne(t, res, dur, name, phone, first) {
  const results = $("results");
  if (first) { results.innerHTML = ""; }
  addResultCard({ title: t.title, blob: res.blob, dur, audio: res.audioCodec, file: fileOf(name, t) });   // show + allow download first
  if (first) addMessageCard(rawName(), phone);
  const msg = $("msgCard"); if (msg) results.appendChild(msg);
  if (first) results.scrollIntoView({ behavior: "smooth", block: "start" });
  if ($("optSave").checked) saveReel(t, res, dur, name, phone);   // saved in the background, never blocks
}
async function saveReel(t, res, dur, name, phone) {
  try {
    const key = slug(name) + "|" + phone.replace(/\D/g, "");
    const all = await DB.listProjects(); const ex = all.find((p) => p.key === key); const pid = ex ? ex.id : DB.uid();
    await DB.putProject({ id: pid, key, name: rawName(), phone, logoBlob: S.logoBlob, logoName: S.logoName, mode: S.mode, logoW: S.logoW, autoW: S.autoW, box: $("optBox").checked,
      clipBlob: S.clipBlob, clipName: S.clipName, created: ex ? ex.created : Date.now(), updated: Date.now() });
    await DB.putReel({ id: DB.uid(), projectId: pid, templateId: t.id, title: t.title, blob: res.blob, size: res.blob.size, dur, audio: res.audioCodec, created: Date.now() });
    S.projectId = pid; refreshProjects(); $("projDot").classList.remove("hide");
  } catch (e) { console.warn("save failed", e); toast("Reel is ready, but saving to Projects failed"); }
}
function addFailCard(title, why) {
  const c = document.createElement("div"); c.className = "card rcard";
  c.innerHTML = `<h2><span class="num">${icon("x", 13)}</span>${esc(title)}<small>failed</small></h2><p class="hint warn">${esc(why)}. Try again with Fast 720p, with only this reel selected, and keep the screen on.</p>`;
  const m = $("msgCard"); m ? $("results").insertBefore(c, m) : $("results").appendChild(c);
}
function addResultCard(it) {
  const url = URL.createObjectURL(it.blob); S.urls.push(url);
  const c = document.createElement("div"); c.className = "card rcard";
  const warn = it.audio === "opus" ? "This browser used Opus audio. If WhatsApp has no sound, make the reel in Chrome." : !it.audio ? "This browser can't encode audio, so the reel has no sound. Use Chrome or Edge." : "";
  c.innerHTML = `<h2 class="ok"><span class="num">${icon("check", 13)}</span>${esc(it.title)}<small>${mb(it.blob.size)} · ${it.dur.toFixed(0)}s</small></h2>
    <video class="rvid" src="${url}" controls playsinline preload="metadata"></video>
    <div class="row"><a class="btn main" href="${url}" download="${it.file}">${icon("download", 15)}Download</a><button class="btn ghost" data-share>${icon("share-2", 15)}Share</button></div>
    ${warn ? `<p class="hint warn">${warn}</p>` : ""}`;
  c.querySelector("[data-share]").addEventListener("click", () => shareBlob(it.blob, it.file));
  const m = $("msgCard"); m ? $("results").insertBefore(c, m) : $("results").appendChild(c);
}
function addMessageCard(name, phone) {
  const m = document.createElement("div"); m.className = "card rcard msg"; m.id = "msgCard";
  m.innerHTML = `<h2><span class="num">${icon("message-circle", 13)}</span>WhatsApp message<small id="msgLen"></small></h2>
    <textarea id="msg" rows="4" readonly></textarea>
    <div class="row"><button class="btn ghost" id="shuf">${icon("shuffle", 14)}New wording</button><button class="btn ghost" id="cpMsg">${icon("copy", 14)}Copy</button></div>
    <div class="row"><button class="btn ghost" id="cpTel">${icon("phone", 14)}Copy ${esc(intlPhone(phone) || "number")}</button></div>`;
  $("results").appendChild(m);
  const set = () => { const t = pickMessage(name); $("msg").value = t; $("msgLen").textContent = t.length + " chars"; }; set();
  $("shuf").onclick = set; $("cpMsg").onclick = () => copy($("msg").value, "Message copied"); $("cpTel").onclick = () => copy(intlPhone(phone), "Number copied");
}
async function shareBlob(blob, file) {
  try { const f = new File([blob], file, { type: "video/mp4" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: file });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; a.click(); toast("Sharing isn't supported here, downloading instead"); }
  } catch (e) { if (e.name !== "AbortError") toast("Share failed"); }
}
async function copy(txt, ok) { try { await navigator.clipboard.writeText(txt); } catch (e) { const t = document.createElement("textarea"); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); } toast(ok); }

// ------------------------------------------------ projects
async function refreshProjects() {
  const list = await DB.listProjects(), box = $("projList"); box.innerHTML = "";
  if (!list.length) { box.innerHTML = `<div class="empty">${icon("folder-open", 34)}<p>No projects yet.<br>Reels you make are saved here with the logo, voice and phone.</p></div>`; return; }
  for (const p of list) {
    const reels = await DB.listReels(p.id), el = document.createElement("div"); el.className = "proj"; el.dataset.id = p.id;
    const th = p.logoBlob ? `<img src="${URL.createObjectURL(p.logoBlob)}" alt="">` : icon("building-2", 20);
    el.innerHTML = `<div class="ph"><div class="thumb">${th}</div><div class="tt"><b>${esc(p.name)}</b><small>${esc(p.phone)} · ${ago(p.updated)}</small></div><div class="cnt">${icon("film", 14)}${reels.length}</div></div><div class="pbody hide"></div>`;
    el.querySelector(".ph").addEventListener("click", () => openProject(el, p));
    box.appendChild(el);
  }
}
async function openProject(el, p) {
  const body = el.querySelector(".pbody"); if (!body.classList.contains("hide")) return body.classList.add("hide");
  const reels = (await DB.listReels(p.id)).sort((a, b) => b.created - a.created);
  body.innerHTML = (reels.length ? reels.map((r) => `<div class="rrow" data-r="${r.id}"><div class="rt"><b>${esc(r.title)}</b><small>${mb(r.size)} · ${r.dur.toFixed(0)}s · ${ago(r.created)}</small></div>
      <button class="btn ghost" data-a="play">${icon("play", 14)}</button><button class="btn ghost" data-a="dl">${icon("download", 14)}</button><button class="btn ghost" data-a="sh">${icon("share-2", 14)}</button><button class="btn danger" data-a="rm">${icon("trash-2", 14)}</button></div>`).join("") : `<p class="hint">No saved reels yet.</p>`)
    + `<div class="row"><button class="btn main" data-a="more">${icon("wand-sparkles", 15)}Make more reels</button><button class="btn danger" data-a="del">${icon("trash-2", 14)}Delete</button></div>`;
  body.classList.remove("hide");
  body.onclick = async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a, row = b.closest(".rrow"), r = row && reels.find((x) => x.id === row.dataset.r);
    const file = r && `${slug(p.name)}_${r.templateId}.mp4`;
    if (a === "play") { let v = row.nextElementSibling; if (v && v.tagName === "VIDEO") { v.remove(); return; } v = document.createElement("video"); v.className = "rvid"; v.controls = true; v.playsInline = true; v.src = URL.createObjectURL(r.blob); v.style.margin = "8px 0"; row.after(v); v.play().catch(() => {}); }
    else if (a === "dl") { const x = document.createElement("a"); x.href = URL.createObjectURL(r.blob); x.download = file; x.click(); }
    else if (a === "sh") shareBlob(r.blob, file);
    else if (a === "rm") { await DB.delReel(r.id); refreshProjects(); toast("Reel deleted"); }
    else if (a === "del") { if (confirm(`Delete project "${p.name}" and its reels?`)) { await DB.delProject(p.id); refreshProjects(); toast("Project deleted"); } }
    else if (a === "more") loadProject(p);
  };
}
async function loadProject(p) {
  $("name").value = p.name; $("phone").value = p.phone; S.projectId = p.id; S.mode = p.mode || "asis"; S.autoW = p.autoW !== false; S.logoW = p.logoW || 700; S.tSet = false; $("optBox").checked = !!p.box;
  [...$("modeChips").children].forEach((c) => c.classList.toggle("on", c.dataset.m === S.mode));
  if (p.logoBlob) { await onLogo(new File([p.logoBlob], p.logoName || "logo", { type: p.logoBlob.type })); if (!S.autoW) { S.logoW = p.logoW; $("logoW").value = p.logoW; $("logoWv").textContent = p.logoW; buildLogo(); } }
  if (p.clipBlob) await onClip(new File([p.clipBlob], p.clipName || "name clip", { type: p.clipBlob.type }));
  show("vCreate"); toast("Project loaded. Pick the reels and generate."); window.scrollTo({ top: 0, behavior: "smooth" });
}

// ------------------------------------------------ wiring
function show(v) { document.querySelectorAll(".view").forEach((s) => s.classList.toggle("on", s.id === v)); document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.dataset.v === v)); if (v === "vProj") { refreshProjects(); $("projDot").classList.add("hide"); } window.scrollTo({ top: 0 }); }
document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) show(b.dataset.v); });
dropWire($("logoDrop"), $("logoFile"), onLogo); dropWire($("clipDrop"), $("clipFile"), onClip);
$("name").addEventListener("input", () => { S.projectId = null; refresh(); }); $("phone").addEventListener("input", refresh);
$("phone").addEventListener("blur", () => { $("phone").value = fmtPhone($("phone").value); refresh(); });
$("logoMore").addEventListener("click", () => { $("logoOpts").classList.toggle("hide"); $("logoMore").classList.toggle("open"); });
$("modeChips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.mode = b.dataset.m; [...$("modeChips").children].forEach((c) => c.classList.toggle("on", c === b)); S.autoW = true; buildLogo(); });
$("optBox").addEventListener("change", refresh);
$("logoW").addEventListener("input", () => { S.autoW = false; S.logoW = +$("logoW").value; $("logoWv").textContent = S.logoW; refresh(); });
$("logoAuto").addEventListener("click", () => { S.autoW = true; buildLogo(); });
$("qChips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.k = +b.dataset.k; [...$("qChips").children].forEach((c) => c.classList.toggle("on", c === b)); });
$("scrub").addEventListener("input", () => { [...$("marks").children].forEach((c) => c.classList.remove("on")); drawPrev(); });
$("marks").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b || !S.reel) return; $("scrub").value = S.reel.marks[b.dataset.t]; [...$("marks").children].forEach((c) => c.classList.toggle("on", c === b)); drawPrev(); });
$("go").addEventListener("click", generate);
$("cancel").addEventListener("click", () => S.abort && S.abort.abort());
$("optNotify").addEventListener("change", async () => { if ($("optNotify").checked) { const p = await PWA.askNotify(); if (p !== "granted") { $("optNotify").checked = false; toast(p === "unsupported" ? "Notifications aren't supported here" : "Notifications are blocked in browser settings"); } } localStorage.setItem("notify", $("optNotify").checked ? "1" : "0"); });
$("installBtn").addEventListener("click", async () => { if (PWA.canPrompt()) { if (await PWA.promptInstall()) toast("Installed"); } else $("iosSheet").classList.remove("hide"); });
$("iosClose").addEventListener("click", () => $("iosSheet").classList.add("hide"));
boot();
