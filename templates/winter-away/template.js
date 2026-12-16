import { loadAssets, Reel } from "./engine.js";
export default {
  id: "winter-away",
  title: "Away for Christmas",
  blurb: "Frozen pipe checks before you go away. Seasonal (winter).",
  duration: "≈45s",
  poster: "poster.jpg",
  async load(base, onProgress) { return loadAssets(base, onProgress, ["bg_bhall.jpg", "bg_bkit.jpg", "bg_bloft.jpg", "bg_bst.jpg", "bg_ent.jpg", "bg_hall.jpg", "bg_kit.jpg", "bg_loft.jpg", "bg_out.jpg", "bg_st.jpg", "char_J2.webp", "char_J5.webp", "char_j3.webp", "char_j6.webp", "char_p1.webp", "char_p2.webp", "char_p3.webp", "char_p4.webp", "char_p5.webp", "char_p6.webp", "char_p7.webp", "char_p8.webp", "head00.webp", "head01.webp", "head02.webp", "head03.webp", "head04.webp", "head05.webp", "head06.webp", "head07.webp", "head08.webp", "head09.webp", "head10.webp", "head11.webp", "head12.webp", "head13.webp", "head14.webp", "head15.webp", "head16.webp", "head17.webp", "head18.webp", "head19.webp", "head21.webp", "head22.webp", "head23.webp", "obj02.webp", "obj04.webp", "obj06.webp", "obj07.webp", "obj09.webp", "obj10.webp", "obj11.webp", "obj13.webp", "obj14.webp", "obj17.webp", "obj20.webp", "obj21.webp", "obj22.webp", "obj25.webp", "obj28.webp", "obj29.webp", "obj31.webp", "obj32.webp", "obj35.webp", "obj36.webp", "obj38.webp", "obj39.webp", "obj42.webp", "obj44.webp", "obj45.webp", "obj47.webp", "obj48.webp", "obj51.webp", "obj53.webp", "obj54.webp", "obj57.webp", "obj61.webp", "van.webp"]); },
  create(assets, opts) { return new Reel(assets, opts); },
};
