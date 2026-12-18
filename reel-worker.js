// Renders and encodes one reel off the main thread, so it keeps running when the tab is in the background.
import { TEMPLATES, baseOf } from "./templates/index.js";
import { encodeReel } from "./js/encode.js";
let ctl = null;
self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === "abort") { ctl && ctl.abort(); return; }
  if (m.type !== "render") return;
  ctl = new AbortController();
  try {
    const t = TEMPLATES.find((x) => x.id === m.tpl);
    self.postMessage({ type: "start" });
    const A = await t.load(baseOf(t), () => {});
    const reel = t.create(A, { ...m.opts, logo: m.logo });
    for (const v of Object.values(reel)) if (v && typeof v === "object" && "imageSmoothingQuality" in v) v.imageSmoothingQuality = "medium";
    let n = 0;
    const res = await encodeReel(reel, m.samples, { bitrate: m.bitrate, signal: ctl.signal, onProgress: (p, sec, cv) => {
      self.postMessage({ type: "p", p, sec });
      if (cv && n++ % 4 === 0) createImageBitmap(cv, { resizeWidth: 144, resizeHeight: 256 }).then((b) => self.postMessage({ type: "thumb", b }, [b])).catch(() => {});
    } });
    const buf = await res.blob.arrayBuffer();
    self.postMessage({ type: "done", buf, audioCodec: res.audioCodec }, [buf]);
  } catch (err) {
    self.postMessage({ type: "error", message: (err && err.message) || String(err) });
  }
};
