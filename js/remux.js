// Makes every finished reel WhatsApp-safe: copies the video, re-wraps it with AAC-LC audio,
// limited-range BT.709 colour flags and the moov atom at the front.
let ff = null, loading = null;
async function load() {
  if (ff) return ff;
  if (loading) return loading;
  loading = (async () => {
    const { FFmpeg } = await import("../vendor/ffmpeg/index.js");
    const f = new FFmpeg();
    const base = new URL("../vendor/ffmpeg/", import.meta.url).href;
    await f.load({ coreURL: base + "ffmpeg-core.js", wasmURL: base + "ffmpeg-core.wasm" });
    ff = f; return f;
  })();
  try { return await loading; } finally { loading = null; }
}
export async function makeWhatsAppSafe(blob) {
  const f = await load();
  await f.writeFile("in.mp4", new Uint8Array(await blob.arrayBuffer()));
  const code = await f.exec(["-y", "-i", "in.mp4", "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "copy",
    "-bsf:v", "h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1",
    "-c:a", "aac", "-b:a", "96k", "-ar", "44100", "-ac", "2", "-movflags", "+faststart", "-f", "mp4", "out.mp4"]);
  if (code !== 0) throw new Error("remux failed " + code);
  const data = await f.readFile("out.mp4");
  try { await f.deleteFile("in.mp4"); await f.deleteFile("out.mp4"); } catch (e) {}
  return new Blob([data], { type: "video/mp4" });
}
export function closeRemux() { try { ff && ff.terminate(); } catch (e) {} ff = null; }
