import { loadAssets, loadFonts, Reel, W, H } from "./engine.js";
import { decodeMono, buildVoiceover, SR } from "./audio.js";
import { prepareLogo, autoLogoW } from "./logoprep.js";
import { encodeReel, supported } from "./encode.js";

const $ = (id) => document.getElementById(id);
const S = { A: null, tpl: null, logoImg: null, logoCanvas: null, mode: "auto", logoW: 700, autoW: true, clip: null, vo: null, reel: null,
  k: 1, busy: false, abort: null, url: null, ready: false };

function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); }
const fmtPhone = (p) => { const d = p.replace(/\D/g, ""); return /^07\d{9}$/.test(d) ? d.slice(0, 5) + " " + d.slice(5) : p.trim(); };
const intlPhone = (p) => { let d = p.replace(/\D/g, ""); if (d.startsWith("0044")) d = d.slice(2); if (d.startsWith("0")) d = "44" + d.slice(1); return d ? "+" + d : ""; };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "business";
const bizName = () => $("name").value.trim().replace(/\s+/g, " ").toUpperCase();

// ------------------------------------------------ boot
async function boot() {
  if (!supported()) { $("goHint").textContent = "This browser can't encode video. Open in Chrome, Edge or Safari 16.4+."; $("goHint").classList.add("warn"); }
  try {
    await loadFonts("./");
    S.A = await loadAssets("./", (p) => { $("loadfill").style.width = p * 100 + "%"; });
    S.tpl = await decodeMono(S.A.tpl);
    S.ready = true;
  } catch (e) { toast("Could not load assets: " + e.message); console.error(e); return; }
  $("loadbar").style.opacity = 0; refresh();
}

// ------------------------------------------------ inputs
function dropWire(drop, input, btn, onFile) {
  const pick = () => input.click();
  drop.addEventListener("click", (e) => { if (e.target.closest("audio")) return; pick(); });
  input.addEventListener("change", () => input.files[0] && onFile(input.files[0]));
  ["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) onFile(f); });
}

async function onLogo(file) {
  try {
    S.logoImg = await createImageBitmap(file);
    $("logoDrop").classList.add("ok"); $("logoInfo").textContent = file.name; $("logoOpts").classList.remove("hide");
    buildLogo();
  } catch (e) { toast("Could not read that image"); }
}
function buildLogo() {
  if (!S.logoImg) return;
  try { S.logoCanvas = prepareLogo(S.logoImg, S.mode); } catch (e) { toast(e.message); return; }
  const th = $("logoThumb"); th.innerHTML = ""; const im = document.createElement("img"); im.src = S.logoCanvas.toDataURL("image/png"); th.appendChild(im);
  if (S.autoW) { S.logoW = autoLogoW(S.logoCanvas); $("logoW").value = S.logoW; $("logoWv").textContent = S.logoW; }
  if (S.mode === "auto") $("logoInfo").textContent = ($("logoInfo").textContent.split(" · ")[0]) + " · " + (S.logoCanvas.mode === "badge" ? "navy badge" : "outline");
  refresh();
}
async function onClip(file) {
  try {
    const buf = await file.arrayBuffer(); const samples = await decodeMono(buf);
    S.clip = samples; const sec = samples.length / SR;
    $("clipDrop").classList.add("ok"); $("clipInfo").textContent = `${file.name} · ${sec.toFixed(1)}s`;
    const a = $("clipAudio"); if (S.clipUrl) URL.revokeObjectURL(S.clipUrl); S.clipUrl = URL.createObjectURL(file); a.src = S.clipUrl; a.classList.remove("hide");
    refresh();
  } catch (e) { toast("Could not read that audio"); console.error(e); }
}

// ------------------------------------------------ preview
let rebuildT = 0;
function refresh() {
  const name = bizName(), phone = fmtPhone($("phone").value), ok = !!(S.ready && name && phone && S.logoCanvas && S.clip);
  $("go").disabled = !ok || S.busy || !supported();
  if (supported()) { $("goHint").classList.remove("warn"); $("goHint").textContent = ok ? "Ready. About 2–5 minutes depending on your device." : "Add name, phone, logo and voice clip."; }
  clearTimeout(rebuildT); rebuildT = setTimeout(rebuild, 120);
}
function rebuild() {
  const name = bizName(), phone = fmtPhone($("phone").value);
  if (!(S.ready && name && phone && S.logoCanvas && S.clip)) { $("prevCard").classList.add("hide"); $("stepN").textContent = "3"; return; }
  try {
    S.vo = buildVoiceover(S.tpl, S.A.words, S.clip);
    S.reel = new Reel(S.A, { name, phone, logo: S.logoCanvas, logoW: S.logoW, edits: S.vo.edits, dur: S.vo.samples.length / SR, k: 0.5 });
  } catch (e) { toast(e.message); console.error(e); return; }
  const dur = S.vo.samples.length / SR;
  $("prevCard").classList.remove("hide"); $("stepN").textContent = "4";
  $("durInfo").textContent = `${dur.toFixed(1)}s reel · name clip ${S.vo.nameLen.toFixed(1)}s`;
  const sc = $("scrub"); sc.max = (dur - 0.1).toFixed(1);
  const mk = S.reel.marks; if (!S.tSet) { sc.value = mk.intro; S.tSet = true; }
  drawPrev();
}
function drawPrev() {
  if (!S.reel) return;
  const t = Math.min(parseFloat($("scrub").value), S.reel.DUR - 0.05), cv = $("prev"), src = S.reel.frame(t);
  cv.width = src.width; cv.height = src.height; cv.getContext("2d").drawImage(src, 0, 0);
}

// ------------------------------------------------ generate
async function generate() {
  if (S.busy) return; S.busy = true; $("go").disabled = true; $("resCard").classList.add("hide"); $("prog").classList.remove("hide");
  const name = bizName(), phone = fmtPhone($("phone").value);
  let lock = null; try { lock = await navigator.wakeLock?.request("screen"); } catch (e) {}
  S.abort = new AbortController();
  try {
    const vo = buildVoiceover(S.tpl, S.A.words, S.clip), dur = vo.samples.length / SR;
    const reel = new Reel(S.A, { name, phone, logo: S.logoCanvas, logoW: S.logoW, edits: vo.edits, dur, k: S.k });
    const live = $("live"); live.width = 144; live.height = 256; const lx = live.getContext("2d");
    const bitrate = S.k === 1 ? 2_200_000 : 1_200_000;
    const res = await encodeReel(reel, vo.samples, { bitrate, signal: S.abort.signal, onProgress: (p, sec, cv) => {
      $("pct").textContent = Math.round(p * 100) + "%"; $("pfill").style.width = p * 100 + "%";
      if (p > 0.02 && p < 1) { const left = sec / p - sec; $("eta").textContent = `${Math.ceil(left / 60) > 1 ? Math.ceil(left / 60) + " min" : Math.ceil(left) + " s"} left`; } else if (p >= 1) $("eta").textContent = "done";
      if (cv) lx.drawImage(cv, 0, 0, 144, 256);
    } });
    showResult(res, name, phone, dur);
  } catch (e) {
    if (e.message !== "Cancelled") { toast(e.message); console.error(e); } else toast("Cancelled");
  } finally { S.busy = false; lock && lock.release().catch(() => {}); $("prog").classList.add("hide"); refresh(); }
}
function showResult(res, name, phone, dur) {
  if (S.url) URL.revokeObjectURL(S.url);
  S.url = URL.createObjectURL(res.blob); S.blob = res.blob; S.file = slug(name) + "_reel.mp4";
  $("vid").src = S.url; $("dl").href = S.url; $("dl").download = S.file; $("resCard").classList.remove("hide");
  $("resInfo").textContent = `${(res.blob.size / 1048576).toFixed(1)} MB · ${dur.toFixed(0)}s`;
  const note = $("resNote"); note.classList.remove("warn");
  if (res.audioCodec === "opus") { note.textContent = "This browser used Opus audio. If WhatsApp or Instagram has no sound, make the reel in Chrome."; note.classList.add("warn"); }
  else if (!res.audioCodec) { note.textContent = "This browser can't encode audio, so the reel has no sound. Use Chrome or Edge."; note.classList.add("warn"); }
  else note.textContent = "";
  const team = $("name").value.trim().replace(/\s+/g, " ");
  const msg = `Hi ${team} team, here's a reel we made for you. Regular posts on Instagram, TikTok and Facebook keep you in front of local homeowners, so more calls come in when heating fails. We'll make your content free for a week. Shall we start this week?`;
  $("msg").value = msg; $("msgLen").textContent = `· ${msg.length} chars`; $("tel").textContent = intlPhone(phone) || "number";
  $("resCard").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ------------------------------------------------ wiring
dropWire($("logoDrop"), $("logoFile"), $("logoBtn"), onLogo);
dropWire($("clipDrop"), $("clipFile"), $("clipBtn"), onClip);
$("name").addEventListener("input", refresh); $("phone").addEventListener("input", refresh);
$("phone").addEventListener("blur", () => { $("phone").value = fmtPhone($("phone").value); refresh(); });
$("modeChips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.mode = b.dataset.m; [...$("modeChips").children].forEach((c) => c.classList.toggle("on", c === b)); S.autoW = true; buildLogo(); });
$("logoW").addEventListener("input", () => { S.autoW = false; S.logoW = +$("logoW").value; $("logoWv").textContent = S.logoW; refresh(); });
$("logoAuto").addEventListener("click", () => { S.autoW = true; buildLogo(); });
$("qChips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.k = +b.dataset.k; [...$("qChips").children].forEach((c) => c.classList.toggle("on", c === b)); });
$("scrub").addEventListener("input", () => { [...$("marks").children].forEach((c) => c.classList.remove("on")); drawPrev(); });
$("marks").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b || !S.reel) return; $("scrub").value = S.reel.marks[b.dataset.t]; [...$("marks").children].forEach((c) => c.classList.toggle("on", c === b)); drawPrev(); });
$("go").addEventListener("click", generate);
$("cancel").addEventListener("click", () => S.abort && S.abort.abort());
$("share").addEventListener("click", async () => {
  try {
    const f = new File([S.blob], S.file, { type: "video/mp4" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: S.file });
    else { $("dl").click(); toast("Sharing isn't supported here, downloading instead"); }
  } catch (e) { if (e.name !== "AbortError") toast("Share failed"); }
});
const copy = async (txt, ok) => { try { await navigator.clipboard.writeText(txt); toast(ok); } catch (e) { const t = $("msg"); t.select(); document.execCommand("copy"); toast(ok); } };
$("cpMsg").addEventListener("click", () => copy($("msg").value, "Message copied"));
$("cpTel").addEventListener("click", () => copy($("tel").textContent, "Number copied"));
boot();
