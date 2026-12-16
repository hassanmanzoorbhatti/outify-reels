// Reel engine: canvas port of the Python compositor (reel_render.py). Logical canvas is 1080x1920; `k` scales output.
export const W = 1080, H = 1920, FPS = 30;
const FONT = "PoppinsBold";
const RED = "#E5252A", BLUE = "#1F6FEB", YEL = "#F2A900", GRN = "#1BA64B";

// ---------------------------------------------------------------- easing
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const eOutCubic = (p) => { p = clamp01(p); return 1 - (1 - p) ** 3; };
const eInOut = (p) => { p = clamp01(p); return p * p * (3 - 2 * p); };
const eOutBack = (p, s = 1.9) => { p = clamp01(p); const q = p - 1; return 1 + (s + 1) * q ** 3 + s * q ** 2; };
const spring = (p) => { p = clamp01(p); return p < 1 ? 1.0 - Math.exp(-6.5 * p) * Math.cos(9.5 * p) : 1.0; };

export const SPRITE_NAMES = ["boiler_green", "engineer_kneeling_key", "engineer_tablet", "icon_bleed_key_drop", "icon_green_shield",
  "icon_location_pin", "icon_money_wings", "icon_phone_call", "icon_pump_warning", "icon_rad_hot_cold", "icon_sludge",
  "icon_thermostat_red", "sarah_bill_shock", "sarah_happy_tea", "sarah_shivering", "sarah_touching_rad", "service_van"];
export const BG_NAMES = ["cold_room", "cutaway_pipes", "uk_house", "warm_room"];

export async function loadAssets(base, onProgress) {
  const out = { bg: {}, spr: {}, words: null, tpl: null };
  const jobs = [];
  let done = 0; const total = SPRITE_NAMES.length + BG_NAMES.length + 2;
  const tick = () => { done++; onProgress && onProgress(done / total); };
  const img = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error("missing " + url); return createImageBitmap(await r.blob()); };
  for (const n of BG_NAMES) jobs.push(img(`${base}assets/bg_${n}.jpg`).then((b) => { out.bg[n] = b; tick(); }));
  // keep sprites as ImageBitmaps (not canvases): phones can drop the backing store of many big canvases, which made sprites vanish
  for (const n of SPRITE_NAMES) jobs.push(img(`${base}assets/${n}.webp`).then((b) => { out.spr[n] = { c: b, w: b.width, h: b.height }; tick(); }));
  jobs.push(fetch(`${base}assets/tpl_words.json`).then((r) => r.json()).then((j) => { out.words = j; tick(); }));
  jobs.push(fetch(`${base}assets/vo_tpl.mp3`).then((r) => r.arrayBuffer()).then((b) => { out.tpl = b; tick(); }));
  await Promise.all(jobs);
  return out;
}

export async function loadFonts(base) {
  const f = new FontFace(FONT, `url(${base}fonts/Poppins-Bold.ttf)`, { weight: "700" });
  await f.load(); document.fonts.add(f);
}

// ---------------------------------------------------------------- helpers: blur, canvases
function boxBlur1(src, w, h, r, horiz) {
  const dst = new Float32Array(src.length);
  const len = horiz ? w : h, lines = horiz ? h : w, st = horiz ? 1 : w, ls = horiz ? w : 1, inv = 1 / (2 * r + 1);
  for (let l = 0; l < lines; l++) {
    const o = l * ls; let acc = 0;
    for (let i = 0; i < r && i < len; i++) acc += src[o + i * st];
    for (let i = 0; i < len; i++) {
      const add = i + r < len ? src[o + (i + r) * st] : 0, sub = i - r - 1 >= 0 ? src[o + (i - r - 1) * st] : 0;
      acc += add - sub; dst[o + i * st] = acc * inv;
    }
  }
  return dst;
}
const blur3 = (a, w, h, r) => { for (let i = 0; i < 3; i++) { a = boxBlur1(a, w, h, r, true); a = boxBlur1(a, w, h, r, false); } return a; };

function makeShadow(sp) {
  const pad = 36, w = sp.w + pad * 2, h = sp.h + pad * 2;
  const t = document.createElement("canvas"); t.width = sp.w; t.height = sp.h;
  const tc = t.getContext("2d", { willReadFrequently: true }); tc.drawImage(sp.c, 0, 0);
  const d = tc.getImageData(0, 0, sp.w, sp.h).data;
  let a = new Float32Array(w * h);
  for (let y = 0; y < sp.h; y++) for (let x = 0; x < sp.w; x++) a[(y + pad) * w + x + pad] = d[(y * sp.w + x) * 4 + 3];
  a = blur3(a, w, h, 11);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const cc = c.getContext("2d"); const id = cc.createImageData(w, h);
  for (let i = 0; i < w * h; i++) id.data[i * 4 + 3] = Math.min(255, a[i] * 0.34);
  cc.putImageData(id, 0, 0);
  return { c, w, h };
}

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function makeLabel(text, col, size = 118) {
  const m = document.createElement("canvas").getContext("2d");
  m.font = `700 ${size}px ${FONT}`;
  const mt = m.measureText(text);
  const tw = mt.actualBoundingBoxLeft + mt.actualBoundingBoxRight, th = mt.actualBoundingBoxAscent + mt.actualBoundingBoxDescent;
  const pad = 38, w = tw + pad * 2, h = th + pad * 1.5, S = 2;
  const c = document.createElement("canvas"); c.width = Math.floor(w * S) + 40; c.height = Math.floor(h * S) + 40;
  const x = c.getContext("2d");
  roundRectPath(x, 20, 20, w * S, h * S, Math.floor(h * S / 2.6));
  x.fillStyle = col; x.fill();
  roundRectPath(x, 25, 25, w * S - 10, h * S - 10, Math.floor(h * S / 2.6) - 5);
  x.lineWidth = 10; x.strokeStyle = "#fff"; x.stroke();
  x.font = `700 ${size * S}px ${FONT}`; x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(text, 20 + w * S / 2, 20 + h * S / 2 + 4 * S);
  return { c, w: c.width, h: c.height };
}

function makeNoSign(sz = 700) {
  const c = document.createElement("canvas"); c.width = c.height = sz; const x = c.getContext("2d");
  const mm = 30, wd = 62, cc = sz / 2, rad = sz / 2 - mm - wd / 2;
  x.strokeStyle = "rgb(215,25,32)"; x.lineWidth = wd; x.beginPath(); x.arc(cc, cc, rad, 0, Math.PI * 2); x.stroke();
  const r = rad * 0.707; x.beginPath(); x.moveTo(cc - r, cc - r); x.lineTo(cc + r, cc + r); x.stroke();
  return { c, w: sz, h: sz };
}

export function fitNameLines(name, maxW = 940) {
  const m = document.createElement("canvas").getContext("2d"); m.font = `700 64px ${FONT}`;
  const wd = (s) => m.measureText(s).width;
  if (wd(name) <= maxW) return { lines: [name], size: 64 };
  const words = name.split(/\s+/); let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" "), mw = Math.max(wd(a), wd(b));
    if (!best || mw < best.mw) best = { lines: [a, b], mw };
  }
  if (!best) best = { lines: [name], mw: wd(name) };
  const size = best.mw > maxW ? Math.floor(64 * maxW / best.mw) : 64;
  return { lines: best.lines, size };
}

function makeCaption(lines, hl, size = 64) {
  const m = document.createElement("canvas").getContext("2d"); m.font = `700 ${size}px ${FONT}`;
  const lh = Math.floor(size * 1.25), widths = lines.map((l) => m.measureText(l).width);
  const wmax = Math.ceil(Math.max(...widths)) + 80, hh = lh * lines.length + 90;
  const c = document.createElement("canvas"); c.width = wmax; c.height = hh; const x = c.getContext("2d");
  x.font = `700 ${size}px ${FONT}`; x.textBaseline = "middle"; x.textAlign = "left"; x.lineJoin = "round"; x.miterLimit = 2;
  const hlw = hl ? hl.toLowerCase().split(/\s+/) : [];
  lines.forEach((l, i) => {
    const y = 45 + i * lh + lh / 2; let px = (wmax - widths[i]) / 2; const ws = l.split(" ");
    ws.forEach((wd, wi) => {
      const tok = wd + (wi < ws.length - 1 ? " " : "");
      const inhl = hl && hlw.includes(wd.replace(/^[,.?!]+|[,.?!]+$/g, "").toLowerCase());
      x.lineWidth = 12; x.strokeStyle = "rgb(10,14,30)"; x.strokeText(tok, px, y + 3);
      x.fillStyle = inhl ? "rgb(255,214,31)" : "#fff"; x.fillText(tok, px, y + 3);
      px += x.measureText(tok).width;
    });
  });
  return { c, w: wmax, h: hh };
}

// ---------------------------------------------------------------- Reel
export class Reel {
  /** opts: {name, phone, logo (canvas), logoW, edits [[cs,ce,ins]..], dur, k} */
  constructor(assets, opts) {
    this.A = assets; this.k = opts.k || 1; this.PW = Math.round(W * this.k); this.PH = Math.round(H * this.k);
    this.name = opts.name; this.phone = opts.phone; this.logo = opts.logo; this.logoW = opts.logoW || 720;
    this.edits = opts.edits; this.DUR = opts.dur;
    this.cache = {}; this.capCache = {}; this.dots = {};
    const mk = () => { const c = document.createElement("canvas"); c.width = this.PW; c.height = this.PH; return c; };
    this.main = mk(); this.cA = mk(); this.cB = mk(); this.cT = mk();
    this.mx = this.main.getContext("2d"); this.ax = this.cA.getContext("2d"); this.bx = this.cB.getContext("2d"); this.tx = this.cT.getContext("2d");
    for (const x of [this.mx, this.ax, this.bx, this.tx]) { x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; }
    this.buildVan();
    this.buildTimeline();
    this.buildVignette();
    this.initParticles();
  }

  buildVan() {
    const lg = this.logo, van = this.A.spr.service_van;
    const c = document.createElement("canvas"); c.width = van.w; c.height = van.h; const x = c.getContext("2d");
    x.drawImage(van.c, 0, 0);
    const panel = [110, 60, 640, 205], pw = panel[2] - panel[0], ph = panel[3] - panel[1];
    const s = Math.min(pw * 0.94 / lg.width, ph * 0.94 / lg.height), lw = Math.floor(lg.width * s), lh = Math.floor(lg.height * s);
    x.imageSmoothingQuality = "high";
    x.drawImage(lg, Math.floor((panel[0] + panel[2]) / 2 - lw / 2), Math.floor((panel[1] + panel[3]) / 2 - lh / 2), lw, lh);
    this.cache["service_van_brand"] = { c, w: van.w, h: van.h };
    this.cache["logo"] = { c: lg, w: lg.width, h: lg.height };
  }

  spr(name) {
    if (this.cache[name]) return this.cache[name];
    let r;
    if (name.startsWith("sh|")) r = makeShadow(this.spr(name.slice(3)));
    else if (name.startsWith("label:")) { const p = name.split(":"); r = makeLabel(p[1], p[2], p[3] ? parseInt(p[3]) : 118); }
    else if (name === "nosign") r = makeNoSign();
    else if (this.A.spr[name]) r = this.A.spr[name];
    else throw new Error("no sprite " + name);
    return (this.cache[name] = r);
  }

  // ------------------------------------------------ timeline (word anchored, shifted by the name clip)
  buildTimeline() {
    const words = this.A.words, edits = this.edits;
    const M = (t) => { let o = t; for (const [cs, ce, ins] of edits) if (t >= ce) o += ins - (ce - cs); return o; };
    const WT = (w, n = 1) => { const h = words.filter((x) => x.w === w); if (h.length < n) throw new Error("word " + w + n); return h[n - 1].s; };
    const T = (w, n = 1) => M(WT(w, n));
    const spots = []; let acc = 0;
    for (const [cs, ce, ins] of edits) { spots.push([cs + acc, cs + acc + ins]); acc += ins - (ce - cs); }
    const [N1s, N1e] = spots[0], [N2s, N2e] = spots[1];
    this.logoBumps = [N1s, N2s];
    this.marks = { intro: 1.0, phone: T("below") + 0.9, van: T("health") + 1.0 };
    const DUR = this.DUR, PHONE = this.phone;
    const L = (spr, t0, x, y, h, enter = "pop", o = {}) => ({ spr, t0, t1: o.t1 ?? null, x, y, h, enter, anchor: o.anchor || "c", idle: o.idle || null,
      rot: o.rot || 0, path: o.path || null, grow: o.grow || null, shadow: !!o.shadow, dur: o.dur || null });
    const B = (idle) => ({ anchor: "b", idle, shadow: true });
    const SC = []; const S = (t0, t1, bg, kb, trans, layers, fx = []) => SC.push({ t0, t1, bg, kb, trans, layers, fx });
    const G = 0.12;
    S(0.0, T("if", 1) - G, "cold_room", [1.0, 1.16, [.55, .55], [.55, .55]], "cut", [
      L("sarah_touching_rad", 0.25, 470, 1880, 760, "slide_l", B("sway")),
      L("icon_rad_hot_cold", T("touch"), 540, 620, 400, "pop", { idle: "bob" })]);
    S(T("if", 1) - G, T("but") - G, "cutaway_pipes", [1.05, 1.3, [.62, .4], [.62, .3]], "push", [
      L("label:HOT:#E5252A", T("roasting"), 760, 520, 150, "pop", { idle: "pulse" })],
      [["tint", [255, 60, 20], .0, .75, T("if", 1), T("but") - G, .38, 2.0]]);
    S(T("but") - G, T("stop") - G, "cutaway_pipes", [1.3, 1.05, [.4, .7], [.5, .6]], "push", [
      L("label:COLD:#1F6FEB", T("stone"), 320, 1740, 150, "pop", { idle: "pulse" })],
      [["tint", [30, 110, 255], .35, 1.0, T("but"), T("stop") - G, .42, 1.6]]);
    S(T("stop") - G, T("last") - G, "cold_room", [1.25, 1.0, [.5, .7], [.5, .6]], "flash", [
      L("icon_thermostat_red", T("turning"), 540, 700, 480, "pop", { idle: "shake" }),
      L("nosign", T("up", 1), 540, 700, 560, "pop"),
      L("sarah_shivering", T("up", 1) + 0.45, 540, 1905, 900, "slide_up", B("shiver"))]);
    S(T("last") - G, T("so") - G, "cold_room", [1.0, 1.28, [.5, .5], [.55, .62]], "push", [
      L("sarah_shivering", T("last") + 0.1, 540, 1905, 1150, "slide_r", B("shiver")),
      L("icon_rad_hot_cold", T("freezing") - 0.3, 220, 620, 280, "pop", { idle: "bob", rot: -8 })],
      [["tint", [60, 110, 255], .0, 1.0, T("last"), T("so") - G, .16, 0.7]]);
    S(T("so") - G, T("gas", 1) - G, "warm_room", [1.0, 1.2, [.55, .5], [.55, .55]], "fade", [
      L("icon_thermostat_red", T("cranked"), 540, 720, 440, "pop", { idle: "shake", grow: [T("cranked") + 0.3, T("degrees"), 1.0, 1.3] }),
      L("sarah_touching_rad", T("up", 2), 470, 1880, 760, "slide_l", B("sway")),
      L("label:28°C:#E5252A", T("eight"), 540, 1030, 130, "pop", { idle: "pulse" })]);
    S(T("gas", 1) - G, T("here", 1) - G, "cold_room", [1.15, 1.0, [.5, .55], [.5, .5]], "flash", [
      L("sarah_bill_shock", T("gas", 1), 540, 1905, 1100, "slide_r", { ...B("sway"), t1: T("yet") }),
      L("icon_money_wings", T("skyrocketed"), 540, 700, 380, "pop", { idle: "bob", t1: T("yet") + 0.9,
        path: [[T("skyrocketed"), 540, 700], [T("skyrocketed") + 0.9, 540, 700], [T("yet") + 0.9, 1300, 560]] }),
      L("sarah_shivering", T("yet"), 540, 1905, 1150, "pop", B("shiver"))]);
    S(T("here", 1) - G, T("over") - G, "cutaway_pipes", [1.4, 1.0, [.5, .5], [.5, .5]], "push", [],
      [["scan", T("behind"), T("walls") + 0.8], ["darken", .25]]);
    S(T("over") - G, T("that") - G, "cutaway_pipes", [1.0, 1.35, [.5, .45], [.55, .65]], "flash", [
      L("icon_sludge", T("thick"), 290, 700, 320, "pop", { idle: "breathe" }),
      L("icon_sludge", T("iron"), 780, 1060, 400, "pop", { idle: "breathe", rot: -8 }),
      L("icon_sludge", T("sludge", 1), 330, 1360, 460, "pop", { idle: "breathe", rot: 10 })],
      [["tint", [60, 140, 255], .0, 1.0, T("water", 1), T("metal") + 0.7, .25, 1.4], ["darken", .2]]);
    S(T("that") - G, T("and", 2) - G, "cutaway_pipes", [1.1, 1.3, [.5, .25], [.5, .75]], "push", [
      L("icon_sludge", T("that") + 0.1, 540, 470, 380, "pop", { path: [[T("that") + 0.1, 540, 470], [T("that") + 0.5, 540, 470], [T("bottom", 3) + 0.2, 540, 1400]] }),
      L("icon_sludge", T("radiators", 1), 290, 1470, 330, "pop", { idle: "breathe" }),
      L("icon_sludge", T("radiators", 1) + 0.25, 800, 1480, 380, "pop", { idle: "breathe", rot: -8 }),
      L("icon_rad_hot_cold", T("blocking"), 540, 640, 380, "pop", { idle: "bob" }),
      L("label:BLOCKED:#E5252A", T("flowing") - 0.2, 540, 960, 140, "pop", { idle: "pulse" })],
      [["tint", [30, 110, 255], .45, 1.0, T("blocking"), T("and", 2) - G, .4, 1.5], ["darken", .2]]);
    S(T("and", 2) - G, T("burning") - 0.02, "cutaway_pipes", [1.35, 1.1, [.5, .5], [.5, .5]], "flash", [
      L("icon_sludge", T("worse"), 540, 1200, 360, "pop", { idle: "breathe", t1: T("pump") - 0.05,
        path: [[T("worse"), 540, 1200], [T("it"), 540, 1200], [T("pump") - 0.1, 540, 830]] }),
      L("icon_pump_warning", T("pump") - 0.3, 540, 830, 640, "pop", { idle: "shake" })],
      [["tint", [255, 30, 30], .0, 1.0, T("pump"), T("burning") - 0.02, .34, 2.5], ["darken", .3]]);
    S(T("burning") - 0.02, T("here", 2) - G, "uk_house", [1.0, 1.2, [.5, .45], [.5, .5]], "push", [
      L("icon_money_wings", T("burning") + 0.1, 540, 760, 380, "pop", { idle: "bob", t1: T("before") + 0.1 }),
      L("label:£400:#E5252A", T("hundred"), 540, 470, 140, "pop", { idle: "pulse" }),
      L("sarah_bill_shock", T("before"), 540, 1905, 1000, "slide_up", B("sway"))]);
    S(T("here", 2) - G, T("bleed") - 0.1, "warm_room", [1.0, 1.15, [.55, .5], [.55, .5]], "flash", [
      L("engineer_tablet", T("here", 2), 540, 1905, 1150, "slide_r", B("sway")),
      L("label:FREE CHECK:#1BA64B", T("free"), 780, 620, 130, "pop", { idle: "pulse" })]);
    S(T("bleed") - 0.1, T("if", 2) - G, "warm_room", [1.2, 1.0, [.55, .65], [.55, .55]], "push", [
      L("engineer_kneeling_key", T("bleed"), 450, 1890, 950, "slide_l", B("sway")),
      L("icon_bleed_key_drop", T("valve"), 800, 700, 480, "pop", { idle: "bob" })]);
    S(T("if", 2) - G, T("sludge", 3) - G, "warm_room", [1.0, 1.18, [.55, .6], [.55, .5]], "flash", [
      L("engineer_kneeling_key", T("if", 2), 540, 1900, 900, "pop", B("sway")),
      L("icon_bleed_key_drop", T("clear") - 0.2, 540, 700, 480, "pop", { idle: "bob", t1: T("trapped") - 0.1 }),
      L("icon_green_shield", T("trapped"), 540, 700, 440, "pop", { idle: "pulse" })]);
    S(T("sludge", 3) - G, T("good") - 0.15, "cutaway_pipes", [1.2, 1.0, [.5, .5], [.5, .5]], "flash", [
      L("icon_sludge", T("sludge", 3), 540, 820, 560, "pop", { idle: "breathe" })], [["darken", .25]]);
    S(T("good") - 0.15, T("if", 3) - G, "warm_room", [1.1, 1.0, [.55, .5], [.55, .5]], "push", [
      L("engineer_tablet", T("good"), 330, 1905, 1100, "slide_l", B("sway")),
      L("boiler_green", T("boiler", 2) - 0.1, 800, 1790, 820, "pop", B("sway")),
      L("nosign", T("sell"), 800, 1330, 400, "pop", { t1: T("simple") }),
      L("icon_green_shield", T("flush", 1), 800, 640, 300, "pop", { idle: "pulse" }),
      L("icon_money_wings", T("thousands") - 0.1, 330, 640, 340, "slide_l", { idle: "bob" })]);
    S(T("if", 3) - G, T("message") - 0.1, "cold_room", [1.0, 1.2, [.55, .55], [.55, .55]], "flash", [
      L("icon_rad_hot_cold", T("radiators", 2), 540, 640, 380, "pop", { idle: "bob" }),
      L("sarah_touching_rad", T("cold", 3), 470, 1880, 760, "slide_l", B("sway"))]);
    S(T("message") - 0.1, T("and", 3) - G, "warm_room", [1.0, 1.15, [.55, .5], [.55, .5]], "push", [
      L("icon_phone_call", T("message"), 540, 820, 520, "pop", { idle: "shake" }),
      L("label:FLUSH:#F2A900:130", T("flush", 2) - 0.1, 540, 1160, 140, "pop", { idle: "pulse" }),
      L("label:" + PHONE + ":#1BA64B", T("below"), 540, 1330, 130, "pop", { idle: "pulse" })]);
    S(T("and", 3) - G, DUR + 0.5, "uk_house", [1.25, 1.0, [.5, .5], [.5, .45]], "flash", [
      L("service_van_brand", T("and", 3), 540, 1230, 380, "slide_l", { dur: 1.0 }),
      L("icon_green_shield", T("safe"), 290, 700, 280, "pop", { idle: "pulse" }),
      L("icon_location_pin", T("book"), 800, 700, 280, "pop", { idle: "bob" }),
      L("engineer_tablet", T("winter"), 830, 1905, 800, "slide_r", B("sway")),
      L("label:" + PHONE + ":#1BA64B", T("health"), 540, 1735, 150, "pop", { idle: "pulse" })]);
    this.scenes = SC;

    // captions
    const nm = this.name, fit = fitNameLines(nm), d = 0.05;
    const C = [];
    const add = (a, b, lines, hl, size) => C.push({ c0: a, c1: b, lines, hl, size: size || 64 });
    add(N1s, N1e + 0.1, fit.lines, nm, fit.size);
    add(T("touch") - 0.15, T("if", 1) - 0.15, ["Touch the bottom", "of your radiator"], "bottom");
    add(T("if", 1) - d, T("but") - d, ["The top is", "roasting hot"], "roasting hot");
    add(T("but") - d, T("stop") - 0.1, ["The bottom is", "stone cold"], "stone cold");
    add(T("stop") - d, T("last") - 0.1, ["Stop turning up", "your thermostat"], "Stop");
    add(T("last") - d, T("homeowner") - d, ["Last December,"], "December");
    add(T("homeowner") - d, T("so") - 0.1, ["A homeowner's living", "room felt freezing"], "freezing");
    add(T("so") - d, T("gas", 1) - 0.1, ["She cranked it up", "to 28 degrees"], "28");
    add(T("gas", 1) - d, T("yet") - 0.1, ["Her gas bill", "skyrocketed"], "skyrocketed");
    add(T("yet") - d, T("here", 1) - 0.12, ["Yet the room", "stayed cold"], "cold");
    add(T("here", 1) - d, T("over") - 0.12, ["Here's what was happening", "behind her walls"], "behind her walls");
    add(T("over") - d, T("create") - 0.1, ["Over the years,", "water and metal"], "metal");
    add(T("create") - d, T("that") - 0.1, ["create thick,", "black iron sludge"], "sludge");
    add(T("that") - d, T("blocking") - 0.1, ["Sludge sinks to the", "bottom of your radiators"], "Sludge");
    add(T("blocking") - d, T("and", 2) - 0.1, ["Blocking hot water", "from flowing"], "Blocking");
    add(T("and", 2) - d, T("sucked") - d, ["And worse,"], "worse");
    add(T("sucked") - d, T("burning") - d, ["It gets sucked into", "your boiler pump"], "boiler pump");
    add(T("burning") - d, T("right", 2) - d, ["Burning out a", "£400 part"], "£400");
    add(T("right", 2) - d, T("here", 2) - 0.12, ["Right before", "Christmas"], "Christmas");
    add(T("here", 2) - d, T("bleed") - 0.1, ["A quick free check", "you can do tonight"], "free");
    add(T("bleed") - d, T("if", 2) - 0.1, ["Bleed the top valve", "with a radiator key"], "radiator key");
    add(T("if", 2) - d, T("trapped") - 0.1, ["If only clear water", "comes out"], "clear");
    add(T("trapped") - d, T("sludge", 3) - 0.1, ["Trapped air isn't", "your problem"], "problem");
    add(T("sludge", 3) - d, T("good") - 0.15, ["Sludge buildup is"], "Sludge");
    add(T("good") - d, T("won't") - 0.1, ["A good heating", "engineer"], "engineer");
    add(T("won't") - d, T("simple") - 0.1, ["won't sell you", "a new boiler"], "boiler");
    add(T("simple") - d, T("if", 3) - 0.12, ["A simple system flush", "saves you thousands"], "thousands");
    add(T("if", 3) - d, T("message") - 0.1, ["If your radiators", "have cold spots"], "cold spots");
    add(T("message") - d, N2e + 0.1, ["Message", ...fit.lines], nm, fit.size);
    add(T("word") - d, T("and", 3) - 0.1, ["the word FLUSH", "below"], "FLUSH");
    add(T("and", 3) - d, T("health") - d, ["Our Gas Safe team", "will book your winter"], "Gas Safe");
    add(T("health") - d, DUR + 0.5, ["health check before", "the big freeze hits"], "freeze");
    C.sort((a, b) => a.c0 - b.c0);
    this.captions = C;

    // punch beats
    const ev = new Set(); const r2 = (x) => Math.round(x * 100) / 100;
    for (const s of SC) { ev.add(r2(s.t0)); for (const l of s.layers) ev.add(r2(l.t0)); }
    for (const c of C) ev.add(r2(c.c0));
    const evs = [...ev].filter((e) => e < DUR).sort((a, b) => a - b); evs.push(DUR);
    this.punches = [];
    for (let i = 0; i < evs.length - 1; i++) {
      const a = evs[i], b = evs[i + 1], gap = b - a;
      if (gap > 1.9) { const n = Math.ceil(gap / 1.7) - 1; for (let j = 1; j <= n; j++) this.punches.push(r2(a + gap * j / (n + 1))); }
    }
    this.punches.sort((a, b) => a - b);
  }

  punchVal(t) {
    let v = 0;
    for (const p of this.punches) { const d = t - p; if (d >= 0 && d < 0.5) v = Math.max(v, Math.exp(-d * 9) * Math.sin(Math.min(1, d / 0.05) * Math.PI / 2)); }
    return v;
  }

  buildVignette() {
    const w = 216, h = 384, c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"), id = x.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = (i + 0.5) / w * W, py = (j + 0.5) / h * H;
      const r = Math.hypot((px - W / 2) / (W * 0.75), (py - H / 2) / (H * 0.75));
      const f = 1 - 0.30 * Math.pow(Math.max(0, Math.min(1, r - 0.35)), 1.4);
      id.data[(j * w + i) * 4 + 3] = Math.round((1 - f) * 255);
    }
    x.putImageData(id, 0, 0); this.vig = c;
  }

  initParticles() {
    let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const N = 64, P = { x: [], y: [], v: [], ph: [], r: [] };
    for (let i = 0; i < N; i++) P.x.push(rnd() * W);
    for (let i = 0; i < N; i++) P.y.push(rnd() * H);
    for (let i = 0; i < N; i++) P.v.push(0.35 + rnd() * 0.65);
    for (let i = 0; i < N; i++) P.ph.push(rnd() * 6.28);
    for (let i = 0; i < N; i++) P.r.push(0.35 + rnd() * 0.65);
    this.P = P; this.PN = N;
  }

  dot(r, col) {
    r = Math.floor(r); const key = r + col.join(",");
    if (!this.dots[key]) {
      const n = 2 * r + 1, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d"), id = x.createImageData(n, n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const d = Math.hypot(i - r, j - r) / r, a = Math.pow(Math.max(0, Math.min(1, 1.15 - d)), 1.2), o = (j * n + i) * 4;
        id.data[o] = col[0]; id.data[o + 1] = col[1]; id.data[o + 2] = col[2]; id.data[o + 3] = a * 255;
      }
      x.putImageData(id, 0, 0); this.dots[key] = c;
    }
    return this.dots[key];
  }

  // ------------------------------------------------ drawing primitives (logical coords, ctx has base scale k)
  drawSpr(ctx, sp, cx, cy, s, rot, alpha) {
    if (alpha <= 0.002 || s <= 0.01) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, alpha); ctx.translate(cx, cy); if (rot) ctx.rotate(-rot * Math.PI / 180); ctx.scale(s, s);
    ctx.drawImage(sp.c, -sp.w / 2, -sp.h / 2); ctx.restore();
  }

  groundShadow(ctx, cx, cy, width, alpha) {
    const R = width / 2 + 14;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1, 0.13);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`); g.addColorStop(0.72, `rgba(0,0,0,${alpha})`); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(-R, -R, 2 * R, 2 * R); ctx.restore();
  }

  renderBg(ctx, sc, t, pv) {
    const base = this.A.bg[sc.bg], BW = base.width, BH = base.height;
    const [z0, z1, f0, f1] = sc.kb;
    const p = eInOut((t - sc.t0) / Math.max(0.01, sc.t1 - sc.t0));
    const z = (z0 + (z1 - z0) * p) * (1 + 0.05 * pv);
    let fx = f0[0] + (f1[0] - f0[0]) * p, fy = f0[1] + (f1[1] - f0[1]) * p;
    const ww = BW / z, wh = BH / z;
    fx += 0.004 * Math.sin(t * 0.9); fy += 0.003 * Math.sin(t * 0.7 + 1);
    const cx = Math.min(Math.max(fx * BW, ww / 2), BW - ww / 2), cy = Math.min(Math.max(fy * BH, wh / 2), BH - wh / 2);
    const s = W / ww;
    ctx.save(); ctx.translate(W / 2 - cx * s, H / 2 - cy * s); ctx.scale(s, s); ctx.drawImage(base, 0, 0); ctx.restore();
  }

  applyFx(ctx, sc, t) {
    for (const fx of sc.fx) {
      const k = fx[0];
      if (k === "darken") { ctx.fillStyle = `rgba(0,0,0,${fx[1]})`; ctx.fillRect(0, 0, W, H); }
      else if (k === "tint") {
        const [, col, y0, y1, ta, tb, amax, hz] = fx;
        if (t >= ta && t <= tb) {
          const ramp = Math.min(1, (t - ta) / 0.3, (tb - t) / 0.3), a = amax * ramp * (0.65 + 0.35 * Math.sin(2 * Math.PI * hz * t));
          const f = 0.12, g = ctx.createLinearGradient(0, 0, 0, H), c = `rgba(${col[0]},${col[1]},${col[2]},`;
          g.addColorStop(Math.max(0, y0), c + "0)"); g.addColorStop(Math.min(1, y0 + f), c + a + ")");
          g.addColorStop(Math.max(0, y1 - f), c + a + ")"); g.addColorStop(Math.min(1, y1), c + "0)");
          ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        }
      } else if (k === "scan") {
        const [, ta, tb] = fx;
        if (t >= ta && t <= tb) {
          const p = (t - ta) / (tb - ta), y = (0.08 + 0.84 * p) * H;
          const band = (sig, amp, rgb) => {
            const g = ctx.createLinearGradient(0, y - 3 * sig, 0, y + 3 * sig);
            for (let i = 0; i <= 12; i++) { const kk = -3 + i * 0.5; g.addColorStop(i / 12, `rgba(${rgb},${amp * Math.exp(-kk * kk / 2)})`); }
            ctx.fillStyle = g; ctx.fillRect(0, y - 3 * sig, W, 6 * sig);
          };
          band(38, 0.55, "120,255,255"); band(4, 1, "255,255,255");
        }
      }
    }
  }

  particles(ctx, bg, t) {
    let col, baseR, spd, alpha, rise;
    if (bg === "cold_room" || bg === "uk_house") { col = [255, 255, 255]; baseR = 11; spd = 170; alpha = 0.85; rise = -1; }
    else if (bg === "warm_room") { col = [255, 205, 120]; baseR = 8; spd = 70; alpha = 0.55; rise = 1; }
    else { col = [170, 230, 255]; baseR = 7; spd = 45; alpha = 0.35; rise = 1; }
    const P = this.P, m = H + 60;
    for (let i = 0; i < this.PN; i++) {
      const v = P.v[i]; let y = (P.y[i] + rise * spd * v * t) % m; if (y < 0) y += m; y -= 30;
      const x = P.x[i] + 34 * Math.sin(t * (0.5 + v) + P.ph[i]), r = baseR * P.r[i] + 2, d = this.dot(r, col);
      ctx.globalAlpha = Math.min(1, alpha * (0.5 + 0.5 * P.r[i]));
      ctx.drawImage(d, Math.floor(x - d.width / 2), Math.floor(y - d.height / 2));
    }
    ctx.globalAlpha = 1;
  }

  layerState(l, t) {
    const t0 = l.t0, t1 = l.t1;
    if (t < t0 || (t1 !== null && t > t1 + 0.01)) return null;
    const dt = t - t0, ih = this.spr(l.spr).h, baseS = l.h / ih;
    let x = l.x, y = l.y;
    if (l.path) {
      const pts = l.path;
      if (t <= pts[0][0]) { x = pts[0][1]; y = pts[0][2]; }
      else if (t >= pts[pts.length - 1][0]) { x = pts[pts.length - 1][1]; y = pts[pts.length - 1][2]; }
      else for (let i = 0; i < pts.length - 1; i++) {
        const [ta, xa, ya] = pts[i], [tb, xb, yb] = pts[i + 1];
        if (ta <= t && t <= tb) { const q = tb - ta > 0.5 ? eInOut((t - ta) / (tb - ta)) : (t - ta) / (tb - ta); x = xa + (xb - xa) * q; y = ya + (yb - ya) * q; break; }
      }
    }
    let sm = 1.0, rot = l.rot, alpha = 1.0;
    const en = l.enter, dd = l.dur || ({ pop: 0.4, slide_l: 0.5, slide_r: 0.5, slide_up: 0.5, fade: 0.4 }[en] || 0.4), p = dt / dd;
    if (en === "pop") { sm = spring(p); alpha = Math.min(1, p * 6); rot += (1 - spring(p)) * -16; }
    else if (en === "slide_l") { x += -(W + 300) * 0.6 * (1 - eOutBack(p, 1.2)); alpha = Math.min(1, p * 4); rot += (1 - eOutCubic(p)) * -5; }
    else if (en === "slide_r") { x += (W + 300) * 0.6 * (1 - eOutBack(p, 1.2)); alpha = Math.min(1, p * 4); rot += (1 - eOutCubic(p)) * 5; }
    else if (en === "slide_up") { y += 420 * (1 - eOutBack(p, 1.3)); alpha = Math.min(1, p * 4); }
    else if (en === "fade") alpha = clamp01(p);
    if (t1 !== null && t > t1 - 0.2) { const q = clamp01((t1 - t) / 0.2); alpha *= q; sm *= 0.6 + 0.4 * q; }
    const idle = l.idle, TP = 2 * Math.PI;
    if (idle === "bob") y += 9 * Math.sin(TP * 0.9 * t);
    else if (idle === "shiver") { x += 5 * Math.sin(TP * 15 * t); rot += 0.8 * Math.sin(TP * 11 * t); }
    else if (idle === "shake") rot += 4.5 * Math.sin(TP * 9 * t) * (0.5 + 0.5 * Math.sin(TP * 1.2 * t) ** 2);
    else if (idle === "breathe") sm *= 1 + 0.025 * Math.sin(TP * 1.1 * t);
    else if (idle === "sway") { sm *= 1 + 0.012 * Math.sin(TP * 0.85 * t); rot += 0.9 * Math.sin(TP * 0.5 * t); }
    else if (idle === "pulse") sm *= 1 + 0.06 * Math.sin(TP * 2.2 * t);
    if (l.grow) { const [ga, gb, sa, sb] = l.grow; sm *= sa + (sb - sa) * eInOut((t - ga) / (gb - ga)); }
    return { x, y, s: baseS * sm, rot, alpha };
  }

  renderScene(ctx, si, t) {
    const sc = this.scenes[si];
    if (t > sc.t1) t = sc.t1 - 1e-3;
    const pv = this.punchVal(t);
    ctx.setTransform(this.k, 0, 0, this.k, 0, 0); ctx.globalAlpha = 1;
    this.renderBg(ctx, sc, t, pv); this.applyFx(ctx, sc, t); this.particles(ctx, sc.bg, t);
    for (const l of sc.layers) {
      const st = this.layerState(l, t); if (!st) continue;
      let { x, y, s, rot, alpha } = st; s *= 1 + 0.035 * pv;
      const sp = this.spr(l.spr); let cy;
      if (l.anchor === "b") { cy = y - sp.h * s / 2; if (l.shadow) this.groundShadow(ctx, x, y - 8, sp.w * s * 0.7 + 60, 0.30 * alpha); }
      else { cy = y; this.drawSpr(ctx, this.spr("sh|" + l.spr), x + 2, cy + 16 * Math.min(1.5, s * 2), s, rot, alpha * 0.9); }
      this.drawSpr(ctx, sp, x, cy, s, rot, alpha);
    }
  }

  /** Draw frame at time t (seconds) into this.main */
  frame(t) {
    const sc0 = this.scenes; let si = 0;
    for (let i = 0; i < sc0.length; i++) if (sc0[i].t0 <= t) si = i;
    const sc = sc0[si], mx = this.mx, id = [1, 0, 0, 1, 0, 0];
    this.renderScene(this.ax, si, t);
    mx.setTransform(...id); mx.globalAlpha = 1;
    const tr = 0.22;
    if (si > 0 && t - sc.t0 < tr && sc.trans !== "cut") {
      const p = eInOut((t - sc.t0) / tr); this.renderScene(this.bx, si - 1, t);
      const PW = this.PW, PH = this.PH;
      if (sc.trans === "push") {
        const kx = (Math.floor(61 * Math.sin(p * Math.PI)) | 1);
        const paint = (x, off) => { x.setTransform(...id); x.globalAlpha = 1; x.drawImage(this.cB, -off, 0); x.drawImage(this.cA, PW - off, 0); };
        const off = Math.round(PW * p);
        if (kx > 3) {
          const tx = this.tx; paint(tx, off); const n = 7;
          for (let i = 0; i < n; i++) { mx.globalAlpha = 1 / (i + 1); mx.drawImage(this.cT, Math.round((i / (n - 1) - 0.5) * kx * this.k), 0); }
          mx.globalAlpha = 1;
        } else paint(mx, off);
      } else if (sc.trans === "fade") { mx.drawImage(this.cB, 0, 0); mx.globalAlpha = p; mx.drawImage(this.cA, 0, 0); mx.globalAlpha = 1; }
      else { const f = 1 - Math.abs(2 * p - 1); mx.drawImage(p < 0.5 ? this.cB : this.cA, 0, 0); mx.fillStyle = `rgba(255,255,255,${0.8 * f})`; mx.fillRect(0, 0, PW, PH); }
    } else mx.drawImage(this.cA, 0, 0);
    mx.drawImage(this.vig, 0, 0, this.PW, this.PH);
    mx.setTransform(this.k, 0, 0, this.k, 0, 0);
    // persistent logo
    const lp = 1; let lb = 0; // logo is fully visible from frame 0 so video thumbnails show it
    for (const bt of this.logoBumps) { const d = t - bt; if (d >= 0 && d < 0.7) lb += 0.14 * Math.exp(-d * 6) * Math.sin(d * 16); }
    const ls = (this.logoW / this.logo.width) * spring(lp) * (1 + lb), la = Math.min(1, lp * 4);
    this.drawSpr(mx, this.spr("sh|logo"), W / 2 + 2, 215 + 7, ls, 0, la * 0.8);
    this.drawSpr(mx, this.spr("logo"), W / 2, 215, ls, 0, la);
    // captions
    for (const c of this.captions) {
      if (t < c.c0 || t > c.c1) continue;
      const dt = t - c.c0, s = dt < 0.35 ? spring(dt / 0.35) : 1.0; let a = Math.min(1, dt / 0.1);
      if (c.c1 - t < 0.12) a *= Math.max(0, (c.c1 - t) / 0.12);
      const key = c.lines.join("|") + "#" + c.hl + "#" + c.size;
      const cp = this.capCache[key] || (this.capCache[key] = makeCaption(c.lines, c.hl, c.size));
      this.drawSpr(mx, cp, W / 2, 1560 + 26 * (1 - eOutCubic(dt / 0.3)), s, 0, a);
    }
    mx.setTransform(1, 0, 0, 1, 0, 0); mx.globalAlpha = 1;
    return this.main;
  }
}
