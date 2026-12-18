import { mkCanvas, fontSet } from "../../js/cv.js";
// Browser port of the original reel renderer. All coordinates are 1080x1920 units.
// frame(t) is a pure function of t; sprites stay ImageBitmaps (never copied into canvases).
const W = 1080, H = 1920, FONT = "ReelPoppins";
const NAVY = "rgb(12,40,100)", RED = "rgb(214,28,35)", INK = "rgb(30,34,50)";

export async function loadAssets(base, onProgress, images) {
  const get = async (p) => { const r = await fetch(`${base}assets/${p}`); if (!r.ok) throw new Error(`Missing ${p}`); return r; };
  const face = new FontFace(FONT, await (await get("Poppins-Bold.ttf")).arrayBuffer());
  await face.load(); fontSet().add(face);
  const img = {}; let done = 0;
  await Promise.all(images.map(async (f) => {
    img[f.replace(/\.\w+$/, "")] = await createImageBitmap(await (await get(f)).blob());
    onProgress?.(++done / (images.length + 3));
  }));
  const [scene, words, tpl] = await Promise.all([
    get("scene.json").then((r) => r.json()),
    get("tpl_words.json").then((r) => r.json()),
    get("vo_tpl.mp3").then((r) => r.arrayBuffer()),
  ]);
  onProgress?.(1);
  return { img, scene, words, tpl };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const back = (p) => { if (p >= 1) return 1; const c = 1.9, q = p - 1; return 1 + (c + 1) * q ** 3 + c * q * q; };

export class Reel {
  constructor(assets, opts) {
    this.A = assets; this.o = opts; this.k = opts.k || 1;
    this.PW = Math.round(W * this.k); this.PH = Math.round(H * this.k);
    this.name = String(opts.name || "YOUR BUSINESS").trim().toUpperCase();
    this.phone = String(opts.phone || "").trim();
    this.canvas = mkCanvas(); this.canvas.width = this.PW; this.canvas.height = this.PH;
    this.ctx = this.canvas.getContext("2d");
    const edits = opts.edits || [], S = assets.scene;
    // template time -> final time
    const M = (t) => edits.reduce((s, [cs, ce, len]) => (t >= ce - 0.1 && t > cs + 0.1 ? s + len - (ce - cs) : s), t);
    this.DUR = opts.dur || M(S.total);
    this.shots = S.shots.map((s) => ({ ...s, t: M(s.t), els: s.els.map((e) => { const d = e[3] < 0 ? -1 : Math.max(0, M(e[3]) - M(s.t)); return [e[0], e[1], e[2], d, e[4], e[5]]; }) }));
    const nameWords = this.name.split(/\s+/);
    this.caps = S.caps.map((c) => {
      const toks = [];
      for (const k of c.toks) {
        if (!k.name) { toks.push({ w: k.w, t: M(k.t) }); continue; }
        const a = M(k.t), b = Math.max(a + 0.3, M(k.e));
        const title = nameWords.map((w) => w[0] + w.slice(1).toLowerCase());
        title.forEach((w, i) => toks.push({ w, t: a + ((b - a) * i) / title.length }));
      }
      return { t: M(c.t), toks };
    });
    const endShot = this.shots.find((s) => s.els.some((e) => e[0] === "@end"));
    this.marks = { intro: 1.0, phone: endShot ? endShot.t + 0.8 : this.DUR - 2 };
  }

  font(size) { this.ctx.font = `${size}px ${FONT}`; }
  width(text, size) { this.font(size); return this.ctx.measureText(text).width; }

  shadow(off, blur, op) {
    const x = this.ctx, s = x.getTransform().a;   // shadow values ignore the transform
    x.shadowColor = `rgba(40,25,15,${op / 255})`; x.shadowBlur = 2 * blur * s; x.shadowOffsetY = off * s;
  }
  noShadow() { this.ctx.shadowColor = "transparent"; this.ctx.shadowBlur = 0; this.ctx.shadowOffsetY = 0; }
  box(x0, y0, w, h, r, fill, sh) {
    const x = this.ctx; if (sh) this.shadow(...sh);
    x.fillStyle = fill; x.beginPath(); x.roundRect(x0, y0, w, h, r); x.fill(); this.noShadow();
  }
  text(str, cx, top, size, colour) {          // centred, `top` = ascender line
    const x = this.ctx; this.font(size); x.fillStyle = colour; x.textAlign = "center"; x.textBaseline = "alphabetic";
    x.fillText(str, cx, top + size * 1.05);
  }

  // headline / end headline containing the business name: wraps and shrinks
  namePill(tpl, red, cy) {
    const full = tpl.replace("{NAME}", this.name), max = 940 - 84;
    let size = 66, lines = [full];
    const widest = () => Math.max(...lines.map((l) => this.width(l, size)));
    while (size > 52 && widest() > max) size -= 2;
    if (widest() > max) {
      const w = full.split(" "); let best = [full], score = Infinity; size = 54;
      for (let i = 1; i < w.length; i++) {
        const l = [w.slice(0, i).join(" "), w.slice(i).join(" ")];
        const s = Math.max(this.width(l[0], size), this.width(l[1], size));
        if (s < score) { score = s; best = l; }
      }
      lines = best;
    }
    while (size > 24 && widest() > max) size -= 2;
    const lh = size * 1.3, w = widest() + 84, h = size * 1.4 + 36 + (lines.length - 1) * lh;
    cy = Math.min(cy, 482 - h / 2);       // stay clear of the end card
    this.box(W / 2 - w / 2, cy - h / 2, w, h, Math.min(h / 2, 72), red ? "rgba(214,28,35,0.98)" : "rgba(255,255,255,0.96)", [12, 12, 70]);
    lines.forEach((l, i) => this.text(l, W / 2, cy - h / 2 + 18 + i * lh, size, red ? "#fff" : NAVY));
  }

  logoCard() {
    const x = this.ctx, lg = this.o.logo;
    if (!lg) { this.namePill("{NAME}", false, 130); return; }
    const boxed = this.o.logoBox === true;           // white box behind the logo is optional (off by default)
    let lw = clamp(0.629 * (this.o.logoW || 700), 200, boxed ? 640 : 900), lh = (lw * lg.height) / lg.width;
    const cap = boxed ? 200 : 280; if (lh > cap) { lw *= cap / lh; lh = cap; }
    if (boxed) this.box(W / 2 - (lw + 40) / 2, 48, lw + 40, lh + 26, 34, "rgba(255,255,255,0.96)", [8, 14, 70]);
    x.drawImage(lg, W / 2 - lw / 2, boxed ? 61 : 54, lw, lh);
  }

  endCard() {                                  // drawn around 0,0 (900x420 design)
    const x = this.ctx, E = this.A.scene.end;
    x.scale(0.86, 0.86); x.translate(-450, -210);
    this.box(0, 0, 900, 420, 48, "rgba(255,255,255,0.98)", [16, 22, 90]);
    this.text(E.title, 450, 30, E.size, NAVY);
    this.box(50, 120, 800, 145, 72, RED);
    let ps = 82; while (ps > 30 && this.width(this.phone, ps) > 730) ps -= 2;
    this.text(this.phone, 450, 135 + (82 - ps) * 0.6, ps, "#fff");
    const two = E.title.startsWith("Toilet");
    if (two) this.text("WhatsApp a photo", 450, 280, 44, NAVY);
    let s = two ? 36 : 44; while (s > 22 && this.width(this.name, s) > 820) s -= 2;
    this.text(this.name, 450, two ? 345 : 300, s, NAVY);
  }

  vanCard() {                                  // generic van with the business logo, around 0,0
    const x = this.ctx, v = this.A.img.van, lg = this.o.logo;
    const f = 940 / v.width; x.scale(f, f); x.translate(-v.width / 2, -v.height / 2);
    this.shadow(18, 22, 95); x.drawImage(v, 0, 0); this.noShadow();
    const [x0, y0, x1, y1] = [110, 60, 640, 205];
    if (lg) {
      const s = Math.min(((x1 - x0) * 0.94) / lg.width, ((y1 - y0) * 0.94) / lg.height), w = lg.width * s, h = lg.height * s;
      x.drawImage(lg, (x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h);
    }
  }

  element(el, lt) {
    const [name, cx, cy, d, anim] = el; let u = lt - d;
    if (u < 0) return;
    let sc = 1, al = Math.min(1, u / 0.08), dx = 0, dy = 0, ang = 0;
    if (d < 0) { u = lt + 1; al = 1; }
    if (anim === "pop") { sc = 0.35 + 0.65 * back(u / 0.3); dy = 7 * Math.sin(u * 3.2); }
    else if (anim === "grow") { sc = 0.72 + 0.28 * back(u / 0.6) + 0.05 * u; al = 1; }
    else if (anim === "pulse") { sc = 1 + 0.05 * Math.sin(u * 7); al = 1; }
    else if (anim === "stamp") sc = 1 + 1.1 * Math.max(0, 1 - u / 0.16);
    else if (anim === "fall") dy = -260 * Math.max(0, 1 - u / 0.3) ** 2 + (u > 0.3 ? 14 * Math.sin(u * 6) : 0);
    else if (anim === "bob") { sc = 0.35 + 0.65 * back(u / 0.3); dy = 18 * Math.sin(u * 4); ang = 6 * Math.sin(u * 3); }
    else if (anim === "spin") { sc = 0.35 + 0.65 * back(u / 0.3); ang = -u * 150; }
    else if (anim === "shake") { dx = 12 * Math.sin(u * 30) * Math.max(0, 1 - u / 0.8); sc = 0.6 + 0.4 * back(u / 0.3); }
    else if (anim === "card") { dy = 520 * (1 - Math.min(1, u / 0.28)) ** 3; sc = 1 + 0.025 * u; ang = -2 + 1.2 * Math.min(1, u); }
    else if (anim === "beat") sc = 1 + 0.018 * Math.max(0, Math.sin(u * 2 * Math.PI * 1.6));
    const x = this.ctx;
    x.save(); x.globalAlpha = al; x.translate(cx + dx, cy + dy); x.rotate((-ang * Math.PI) / 180); x.scale(sc, sc);
    if (name === "@end") this.endCard();
    else if (name === "@van") this.vanCard();
    else { const im = this.A.img[name]; x.drawImage(im, -im.width / 2, -im.height / 2); }
    x.restore();
  }

  caption(t) {
    let c = this.caps[0];
    for (const q of this.caps) if (q.t <= t + 1e-6) c = q;
    let hi = 0; c.toks.forEach((k, i) => { if (k.t <= t) hi = i; });
    const x = this.ctx, line = c.toks.map((k) => k.w).join(" ");
    let size = 40; while (size > 22 && this.width(line, size) > 900) size -= 2;
    const w = this.width(line, size) + 72;
    this.box(W / 2 - w / 2, 1527, w, 96, 34, "rgba(255,255,255,0.94)", [6, 10, 60]);
    this.font(size); x.textAlign = "left"; x.textBaseline = "middle";
    let px = W / 2 - w / 2 + 36;
    c.toks.forEach((k, i) => { x.fillStyle = i === hi ? RED : INK; x.fillText(k.w, px, 1575); px += x.measureText(k.w + " ").width; });
  }

  frame(t) {
    const x = this.ctx, S = this.shots, img = this.A.img;
    let n = 0; for (let j = 1; j < S.length; j++) if (S[j].t <= t + 1e-6) n = j;
    const s = S[n], lt = t - s.t;
    x.setTransform(this.k, 0, 0, this.k, 0, 0);
    x.globalAlpha = 1; x.imageSmoothingQuality = "high"; this.noShadow();
    if (n > 0 && lt < 0.14 && S[n - 1].bg !== s.bg) {          // punch-in cut
      const z = 1 + 0.09 * (1 - Math.max(0, lt) / 0.14) ** 2;
      x.translate(W / 2, H / 2); x.scale(z, z); x.translate(-W / 2, -H / 2);
    }
    let r = n; while (r > 0 && S[r - 1].bg === s.bg) r--;
    const z = 1 + Math.min(0.05, (t - S[r].t) * 0.008);
    x.drawImage(img[s.bg], (W / 2) * (1 - z), H * 0.6 * (1 - z), W * z, H * z);
    if (s.snow) {
      x.fillStyle = "rgb(245,250,255)";
      for (const [fx, fy, rad, v, p] of this.A.scene.flakes) { x.beginPath(); x.arc(fx + 26 * Math.sin(t * 1.3 + p), (fy + v * t) % H, rad, 0, 7); x.fill(); }
    }
    for (const e of s.els) if (e[5]) this.element(e, lt);
    for (const [key, cx, d] of s.chars) {
      const ch = this.A.scene.chars[key], im = img[ch.img];
      const slide = (1 - Math.min(1, Math.max(0, lt - d) / 0.22)) ** 3, breathe = 1 + 0.006 * Math.sin(t * 3.1);
      const same = n > 0 && S[n - 1].bg === s.bg && S[n - 1].chars.some((c) => c[0] === key);
      const dx = same || n === 0 ? 0 : -slide * (cx + im.width / 2) * 0.7;
      x.drawImage(im, cx - im.width / 2 + dx, 1500 - ch.foot * breathe, im.width, im.height * breathe);
    }
    for (const e of s.els) if (!e[5]) this.element(e, lt);
    const sc = n === 0 ? 1 : 0.7 + 0.3 * back(Math.max(0, lt) / 0.22);
    x.save(); x.translate(W / 2, 415); x.scale(sc, sc); x.translate(-W / 2, -415);
    if (s.head.img) { const h = img[s.head.img]; x.drawImage(h, W / 2 - h.width / 2, 415 - h.height / 2); }
    else this.namePill(s.head.text, s.head.red, 415);
    x.restore();
    this.logoCard();
    this.caption(t);
    x.fillStyle = "#fff"; x.fillRect(40, 22, 1000, 10);
    x.fillStyle = RED; x.fillRect(40, 22, 1000 * clamp(t / this.DUR, 0, 1), 10);
    return this.canvas;
  }
}
