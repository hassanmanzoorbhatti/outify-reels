// Logo prep: port of prep_logo.py (+ circle / card variants). Output: canvas 1200px wide, transparent bg.
function rgbaOf(img) {
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0);
  return { c, w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data };
}
/** returns {rgb Float32(3n), a Float32(n), w,h} with near-white treated as background when image is opaque */
function extractAlpha(src) {
  const { w, h, d } = src, n = w * h, a = new Float32Array(n); let opaque = true;
  for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 251) { opaque = false; break; }
  for (let i = 0; i < n; i++) {
    if (opaque) { const mn = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); a[i] = Math.max(0, Math.min(1, (255 - mn - 20) / 45)); }
    else a[i] = d[i * 4 + 3] / 255;
  }
  return { a, w, h, opaque };
}
function bboxOf(a, w, h, th = 0.05) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > th) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error("Logo looks empty");
  return [x0, y0, x1 + 1, y1 + 1];
}
/** cropped + upscaled (>=600px wide) RGBA canvas where alpha = extracted alpha */
function cutout(img) {
  const s = rgbaOf(img), { a, w, h } = extractAlpha(s), [x0, y0, x1, y1] = bboxOf(a, w, h);
  const cw = x1 - x0, ch = y1 - y0, c = document.createElement("canvas"); c.width = cw; c.height = ch;
  const x = c.getContext("2d"), id = x.createImageData(cw, ch);
  for (let y = 0; y < ch; y++) for (let xx = 0; xx < cw; xx++) {
    const si = (y + y0) * w + xx + x0, di = (y * cw + xx) * 4;
    id.data[di] = s.d[si * 4]; id.data[di + 1] = s.d[si * 4 + 1]; id.data[di + 2] = s.d[si * 4 + 2]; id.data[di + 3] = Math.round(a[si] * 255);
  }
  x.putImageData(id, 0, 0);
  const k = Math.max(1, Math.ceil(600 / cw));
  if (k === 1) return c;
  const u = document.createElement("canvas"); u.width = cw * k; u.height = ch * k; const ux = u.getContext("2d");
  ux.imageSmoothingQuality = "high"; ux.drawImage(c, 0, 0, u.width, u.height); return u;
}

// exact Euclidean distance transform (Felzenszwalb): squared distance to nearest "on" pixel
function edt(on, w, h) {
  const INF = 1e20, m = Math.max(w, h), f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  const g = new Float64Array(w * h);
  const pass = (len, set) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; set(q, (q - v[k]) * (q - v[k]) + f[v[k]]); }
  };
  for (let i = 0; i < w * h; i++) g[i] = on[i] ? 0 : INF;
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; pass(h, (y, val) => { g[y * w + x] = val; }); }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; pass(w, (x, val) => { g[y * w + x] = val; }); }
  return g;
}
const dilate = (m, w, h, r) => { const d = edt(m, w, h), o = new Uint8Array(w * h), r2 = r * r; for (let i = 0; i < o.length; i++) o[i] = d[i] <= r2 ? 1 : 0; return o; };
const erode = (m, w, h, r) => { const inv = new Uint8Array(w * h); for (let i = 0; i < inv.length; i++) inv[i] = m[i] ? 0 : 1; const d = edt(inv, w, h), o = new Uint8Array(w * h), r2 = r * r; for (let i = 0; i < o.length; i++) o[i] = d[i] > r2 ? 1 : 0; return o; };
function fillHoles(m, w, h) {
  const bg = new Uint8Array(w * h), st = [0]; bg[0] = m[0] ? 0 : 1; if (m[0]) return m;
  while (st.length) {
    const p = st.pop(), x = p % w, y = (p / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx; if (!bg[q] && !m[q]) { bg[q] = 1; st.push(q); }
    }
  }
  const o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = bg[i] ? 0 : 1; return o;
}
function boxBlur(src, w, h, r) {
  const t = new Float32Array(src.length), o = new Float32Array(src.length), inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) { let acc = 0; for (let i = 0; i < r; i++) acc += src[y * w + i]; for (let x = 0; x < w; x++) { acc += (x + r < w ? src[y * w + x + r] : 0) - (x - r - 1 >= 0 ? src[y * w + x - r - 1] : 0); t[y * w + x] = acc * inv; } }
  for (let x = 0; x < w; x++) { let acc = 0; for (let i = 0; i < r; i++) acc += t[i * w + x]; for (let y = 0; y < h; y++) { acc += (y + r < h ? t[(y + r) * w + x] : 0) - (y - r - 1 >= 0 ? t[(y - r - 1) * w + x] : 0); o[y * w + x] = acc * inv; } }
  return o;
}

function sticker(img) {
  const c = cutout(img), w0 = c.width, h0 = c.height, P = 90, w = w0 + 2 * P, h = h0 + 2 * P;
  const cd = c.getContext("2d").getImageData(0, 0, w0, h0).data;
  const a = new Float32Array(w * h), m = new Uint8Array(w * h);
  for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) { const v = cd[(y * w0 + x) * 4 + 3] / 255, i = (y + P) * w + x + P; a[i] = v; m[i] = v > 0.05 ? 1 : 0; }
  let mm = dilate(m, w, h, 10); mm = erode(dilate(mm, w, h, 20), w, h, 20); mm = fillHoles(mm, w, h);
  const mf = new Float32Array(w * h); for (let i = 0; i < mf.length; i++) mf[i] = mm[i];
  const bl = boxBlur(boxBlur(mf, w, h, 1), w, h, 1);
  const out = document.createElement("canvas"); out.width = w; out.height = h; const ox = out.getContext("2d"), id = ox.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4; let r = 255, g = 255, b = 255;
    if (y >= P && y < P + h0 && x >= P && x < P + w0) { const s = ((y - P) * w0 + x - P) * 4, v = a[i]; r = cd[s] * v + 255 * (1 - v); g = cd[s + 1] * v + 255 * (1 - v); b = cd[s + 2] * v + 255 * (1 - v); }
    id.data[o] = r; id.data[o + 1] = g; id.data[o + 2] = b; id.data[o + 3] = Math.round(bl[i] * 255);
  }
  ox.putImageData(id, 0, 0); return out;
}
function rr(x, X, Y, w, h, r) { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function badge(img) {
  const lg = cutout(img), pad = 70, B = 18, W = lg.width + 2 * pad, H = lg.height + 2 * pad;
  const c = document.createElement("canvas"); c.width = W + 2 * B; c.height = H + 2 * B; const x = c.getContext("2d");
  rr(x, 0, 0, c.width, c.height, 70); x.fillStyle = "#fff"; x.fill();
  rr(x, B, B, W, H, 56); x.fillStyle = "rgb(11,29,51)"; x.fill();
  x.drawImage(lg, B + pad, B + pad); return c;
}
function cropOpaque(img) { // crop a full-bleed logo to its non-white bbox
  const s = rgbaOf(img), { a, w, h } = extractAlpha(s), [x0, y0, x1, y1] = bboxOf(a, w, h);
  const c = document.createElement("canvas"); c.width = x1 - x0; c.height = y1 - y0; c.getContext("2d").drawImage(s.c, -x0, -y0); return c;
}
function circle(img) {
  const c = cropOpaque(img), r = Math.min(c.width, c.height) / 2, B = 18, S = Math.ceil(2 * (r + B));
  const o = document.createElement("canvas"); o.width = o.height = S; const x = o.getContext("2d");
  x.fillStyle = "#fff"; x.beginPath(); x.arc(S / 2, S / 2, r + B, 0, Math.PI * 2); x.fill();
  x.save(); x.beginPath(); x.arc(S / 2, S / 2, r - 1, 0, Math.PI * 2); x.clip(); x.drawImage(c, S / 2 - c.width / 2, S / 2 - c.height / 2); x.restore(); return o;
}
function card(img) {
  const c = cropOpaque(img), B = 18, R = Math.min(c.width, c.height) * 0.12, o = document.createElement("canvas");
  o.width = c.width + 2 * B; o.height = c.height + 2 * B; const x = o.getContext("2d");
  rr(x, 0, 0, o.width, o.height, R + B); x.fillStyle = "#fff"; x.fill();
  x.save(); rr(x, B, B, c.width, c.height, R); x.clip(); x.drawImage(c, B, B); x.restore(); return o;
}
function asIs(img) {
  // keep the logo exactly as supplied. Transparent PNG: untouched. Opaque with a plain light background: only that outer background is removed (no outline, no box).
  const s = rgbaOf(img), { w, h, d } = s, n = w * h; let opaque = true;
  for (let i = 0; i < n; i++) if (d[i * 4 + 3] < 251) { opaque = false; break; }
  const out = document.createElement("canvas"); out.width = w; out.height = h; const ox = out.getContext("2d"), id = ox.createImageData(w, h); id.data.set(d);
  if (opaque) {
    const light = (i) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 232, seen = new Uint8Array(n), st = [];
    const push = (p) => { if (!seen[p] && light(p)) { seen[p] = 1; st.push(p); } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    let cnt = 0;
    while (st.length) { const p = st.pop(), x = p % w, y = (p / w) | 0; cnt++; id.data[p * 4 + 3] = 0;
      if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (y > 0) push(p - w); if (y < h - 1) push(p + w); }
    if (cnt < n * 0.02) id.data.set(d); // no real background found: leave as is
  }
  ox.putImageData(id, 0, 0);
  const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = id.data[i * 4 + 3] / 255;
  const [x0, y0, x1, y1] = bboxOf(a, w, h, 0.03), c = document.createElement("canvas"); c.width = x1 - x0; c.height = y1 - y0;
  c.getContext("2d").drawImage(out, -x0, -y0); return c;
}
/** guess: light lettering -> badge, otherwise sticker */
export function autoMode(img) {
  const s = rgbaOf(img), { a, opaque } = extractAlpha(s); let sum = 0, wt = 0, light = 0, cnt = 0;
  for (let i = 0; i < a.length; i++) if (a[i] > 0.5) {
    const l = 0.299 * s.d[i * 4] + 0.587 * s.d[i * 4 + 1] + 0.114 * s.d[i * 4 + 2]; sum += l * a[i]; wt += a[i]; cnt++; if (l > 225) light++;
  }
  if (!wt) return "sticker";
  return sum / wt > 200 || (!opaque && light / cnt > 0.2) ? "badge" : "sticker";
}
export function prepareLogo(img, mode) {
  if (mode === "auto") mode = autoMode(img);
  let c = { sticker, badge, circle, card, asis: asIs }[mode](img);
  // final: crop to alpha bbox, 1200px wide
  const x = c.getContext("2d", { willReadFrequently: true }), d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) if (d[(y * c.width + xx) * 4 + 3] > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, W = 1200, H = Math.round(ch * W / cw);
  const o = document.createElement("canvas"); o.width = W; o.height = H; const ox = o.getContext("2d"); ox.imageSmoothingQuality = "high";
  ox.drawImage(c, x0, y0, cw, ch, 0, 0, W, H); o.mode = mode; return o;
}
/** suggested on-screen width of the logo (px of 1080) from its shape */
// Default logo size: about 12% of the video height (10-13%), never wider than 760 of the 1080 px width.
export function autoLogoW(c) {
  const asp = c.width / c.height; let w = asp * 235;
  w = Math.max(240, Math.min(760, w)); return Math.round(w / 10) * 10;
}
