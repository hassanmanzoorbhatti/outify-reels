// Vercel serverless function: makes the business-name voice clip with ElevenLabs.
// The API key stays on the server (Vercel env var) and never reaches the browser.
// Env vars: ELEVENLABS_API_KEY (required), APP_PIN (recommended), ELEVENLABS_VOICE_ID, ELEVENLABS_MODEL
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return res.status(500).json({ error: "ELEVENLABS_API_KEY is not set in Vercel" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  // only accept calls coming from this site itself
  const host = String(req.headers.host || ""), src = String(req.headers.origin || req.headers.referer || "");
  if (src && !src.includes("//" + host)) return res.status(403).json({ error: "Not allowed" });
  const pin = process.env.APP_PIN;
  if (pin && String(b.pin || "") !== pin) return res.status(401).json({ error: "Wrong PIN" });
  const text = String(b.text || "").trim().slice(0, 120);
  if (!text) return res.status(400).json({ error: "No text" });
  const voice = String(b.voiceId || process.env.ELEVENLABS_VOICE_ID || "").trim();
  if (!/^[A-Za-z0-9]{10,40}$/.test(voice)) return res.status(400).json({ error: "Voice ID missing: add ELEVENLABS_VOICE_ID in Vercel" });
  const model = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";
  try {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true } }),
    });
    if (!r.ok) { const t = await r.text(); return res.status(502).json({ error: "ElevenLabs " + r.status + ": " + t.slice(0, 200) }); }
    res.setHeader("Content-Type", "audio/mpeg");
    return res.status(200).send(Buffer.from(await r.arrayBuffer()));
  } catch (e) { return res.status(500).json({ error: e.message }); }
};
