// Voiceover splice: port of reel_prepare.py (steps 3-4)
export const SR = 44100;

export async function decodeMono(buf) {
  const ctx = new OfflineAudioContext(1, SR, SR);
  const ab = await ctx.decodeAudioData(buf.slice(0));
  const n = ab.length, out = new Float32Array(n);
  for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ab.numberOfChannels; }
  return out;
}

const rmsActive = (x) => { let s = 0, c = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > 0.01) { s += v * v; c++; } } return c ? Math.sqrt(s / c) : 1e-6; };

function fade(x, ms = 6, head = true, tail = true) {
  const k = Math.floor(ms / 1000 * SR), o = Float32Array.from(x);
  if (head) for (let i = 0; i < k && i < o.length; i++) o[i] *= i / (k - 1);
  if (tail) for (let i = 0; i < k && i < o.length; i++) o[o.length - 1 - i] *= i / (k - 1);
  return o;
}

export function trimName(n) {
  let a = -1, b = -1;
  for (let i = 0; i < n.length; i++) if (Math.abs(n[i]) > 0.012) { a = i; break; }
  for (let i = n.length - 1; i >= 0; i--) if (Math.abs(n[i]) > 0.012) { b = i; break; }
  if (a < 0) throw new Error("Voice clip is silent");
  return n.slice(Math.max(0, a - Math.floor(0.03 * SR)), Math.min(n.length, b + 1 + Math.floor(0.05 * SR)));
}

/** tpl: Float32 mono template voiceover, words: aligned words, nameClip: Float32 mono. Returns {samples, edits, nameLen} */
export function buildVoiceover(tpl, words, nameClip) {
  const o = tpl;
  const envMin = (t, span = 0.08) => {
    let best = 9e9, bt = t;
    for (let k = -span; k < span - 1e-9; k += 0.005) {
      const a = Math.floor((t + k) * SR); let s = 0; const L = Math.floor(0.01 * SR);
      for (let i = 0; i < L; i++) s += o[a + i] * o[a + i];
      const e = Math.sqrt(s / L); if (e < best) { best = e; bt = t + k; }
    }
    return bt;
  };
  const spots = [];
  for (let i = 0; i < words.length - 2; i++) if (words[i].w === "business" && words[i + 1].w === "name") spots.push([words[i].s, words[i + 2].s]);
  let n = trimName(nameClip);
  const ref = o.subarray(Math.floor(words[10].s * SR), Math.floor(words[40].s * SR));
  const g = rmsActive(ref) / rmsActive(n); n = n.map((v) => v * g);
  const edits = [], parts = []; let cur = 0;
  for (const [s0, s1] of spots) {
    const cs = envMin(s0 - 0.01), ce = envMin(s1 - 0.01);
    parts.push(fade(o.subarray(Math.floor(cur * SR), Math.floor(cs * SR)), 6, cur > 0, true));
    parts.push(fade(n, 8)); edits.push([Math.round(cs * 1000) / 1000, Math.round(ce * 1000) / 1000, Math.round(n.length / SR * 1000) / 1000]);
    cur = ce;
  }
  parts.push(fade(o.subarray(Math.floor(cur * SR)), 6, true, false));
  const len = parts.reduce((a, p) => a + p.length, 0), out = new Float32Array(len); let p0 = 0;
  for (const p of parts) { out.set(p, p0); p0 += p.length; }
  for (let i = 0; i < len; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return { samples: out, edits, nameLen: n.length / SR };
}
