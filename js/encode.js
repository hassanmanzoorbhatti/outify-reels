import { Muxer, ArrayBufferTarget } from "../vendor/mp4-muxer.mjs";
import { SR } from "./audio.js";
const FPS = 30;

export const supported = () => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";
const withTimeout = (pr, ms, msg) => Promise.race([pr, new Promise((_, rj) => setTimeout(() => rj(new Error(msg)), ms))]);
const yieldUI = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });

const waitDequeue = (enc) => new Promise((res) => { let d = false; const f = () => { if (d) return; d = true; enc.removeEventListener("dequeue", f); res(); }; enc.addEventListener("dequeue", f); setTimeout(f, 40); });

async function pickVideo(w, h, bitrate) {
  for (const codec of ["avc1.640029", "avc1.4d0029", "avc1.64001f", "avc1.42001f", "avc1.42E01F"]) {
    const cfg = { codec, width: w, height: h, bitrate, framerate: FPS, avc: { format: "avc" }, latencyMode: "quality" };
    try { const r = await VideoEncoder.isConfigSupported(cfg); if (r.supported) return cfg; } catch (e) {}
  }
  return null;
}
async function pickAudio() {
  if (typeof AudioEncoder === "undefined") return null;
  for (const [codec, mux] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
    const cfg = { codec, sampleRate: SR, numberOfChannels: 1, bitrate: 96000 };
    try { const r = await AudioEncoder.isConfigSupported(cfg); if (r.supported) return { cfg, mux }; } catch (e) {}
  }
  return null;
}

/** reel: Reel instance; samples: Float32 mono voiceover. Returns {blob, audioCodec} */
export async function encodeReel(reel, samples, { bitrate = 2_200_000, onProgress, signal } = {}) {
  const vcfg = await pickVideo(reel.PW, reel.PH, bitrate);
  if (!vcfg) throw new Error("This browser cannot encode H.264 video. Use Chrome or Edge.");
  const au = await pickAudio();
  const muxer = new Muxer({ target: new ArrayBufferTarget(), fastStart: "in-memory", firstTimestampBehavior: "offset",
    video: { codec: "avc", width: reel.PW, height: reel.PH, frameRate: FPS },
    audio: au ? { codec: au.mux, numberOfChannels: 1, sampleRate: SR } : undefined });
  let err = null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { err = e; } });
  venc.configure(vcfg);
  const total = Math.ceil(reel.DUR * FPS), t0 = performance.now();
  for (let i = 0; i < total; i++) {
    if (signal?.aborted) { venc.close(); throw new Error("Cancelled"); }
    if (err) throw err;
    const cv = reel.frame(i / FPS);
    const vf = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
    venc.encode(vf, { keyFrame: i % 60 === 0 }); vf.close();
    { const w0 = performance.now(); while (venc.encodeQueueSize > 6) { if (performance.now() - w0 > 120000) throw new Error("Video encoder stalled"); await waitDequeue(venc); } }
    if (i % 3 === 0) { onProgress && onProgress(i / total, (performance.now() - t0) / 1000, cv); await yieldUI(); }
  }
  try { await withTimeout(venc.flush(), 45000, "Video encoder stalled"); } finally { try { venc.close(); } catch (e) {} }
  if (au) {
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { err = e; } });
    aenc.configure(au.cfg); const CH = 2048;
    for (let p = 0; p < samples.length; p += CH) {
      const part = samples.slice(p, Math.min(samples.length, p + CH));
      const ad = new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round(p / SR * 1e6), data: part });
      aenc.encode(ad); ad.close();
      if (aenc.encodeQueueSize > 20) await new Promise((r) => setTimeout(r, 2));
    }
    try { await withTimeout(aenc.flush(), 30000, "Audio encoder stalled"); } finally { try { aenc.close(); } catch (e) {} }
  }
  if (err) throw err;
  muxer.finalize();
  onProgress && onProgress(1, (performance.now() - t0) / 1000, null);
  return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), audioCodec: au ? au.mux : null };
}
