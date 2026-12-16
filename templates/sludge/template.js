import { loadAssets, loadFonts, Reel } from "./engine.js";
// Template contract: see docs/TEMPLATE_SPEC.json
export default {
  id: "sludge",
  title: "Radiator sludge",
  blurb: "“Touch the bottom of your radiator” – cold spots, sludge, free flush check.",
  duration: "≈75s",
  poster: "poster.jpg",
  async load(base, onProgress) { await loadFonts("./"); return loadAssets(base, onProgress); },
  create(assets, opts) { return new Reel(assets, opts); },
};
