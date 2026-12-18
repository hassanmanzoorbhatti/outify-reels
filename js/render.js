// Runs a reel render in a Web Worker (not slowed down when the tab is hidden). Falls back to null if workers can't be used.
export const workerOk = () => typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof VideoEncoder !== "undefined";
export function renderInWorker({ tpl, opts, logo, samples, bitrate, onProgress, onThumb, signal }) {
  return new Promise((resolve, reject) => {
    let w, dog, started = false;
    const end = (fn, v) => { clearTimeout(dog); try { w.terminate(); } catch (e) {} fn(v); };
    const bark = () => { clearTimeout(dog); dog = setTimeout(() => end(reject, new Error("Render stalled")), 180000); };
    try { w = new Worker("./reel-worker.js?v=1", { type: "module" }); } catch (e) { return reject(Object.assign(new Error("no-worker"), { noWorker: true })); }
    if (signal) { if (signal.aborted) return end(reject, new Error("Cancelled")); signal.addEventListener("abort", () => w.postMessage({ type: "abort" })); }
    w.onmessage = (e) => {
      const m = e.data; bark();
      if (m.type === "start") started = true;
      else if (m.type === "p") onProgress && onProgress(m.p, m.sec);
      else if (m.type === "thumb") { onThumb && onThumb(m.b); }
      else if (m.type === "done") end(resolve, { blob: new Blob([m.buf], { type: "video/mp4" }), audioCodec: m.audioCodec });
      else if (m.type === "error") end(reject, new Error(m.message));
    };
    w.onerror = (e) => end(reject, Object.assign(new Error(started ? (e.message || "Render crashed") : "no-worker"), { noWorker: !started }));
    bark();
    w.postMessage({ type: "render", tpl, opts, logo, samples, bitrate }, [logo, samples.buffer]);
  });
}
