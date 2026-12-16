import { loadAssets, Reel } from "./engine.js";
export default {
  id: "ceiling-stain",
  title: "Ceiling stain",
  blurb: "Brown stain on the ceiling: stop tap, immersion heater, cylinder check.",
  duration: "≈48s",
  poster: "poster.jpg",
  async load(base, onProgress) { return loadAssets(base, onProgress, ["bg_air.jpg", "bg_blur.jpg", "bg_door.jpg", "bg_kit.jpg", "bg_land.jpg", "char_J2.webp", "char_J5.webp", "char_j3.webp", "char_j6.webp", "char_w1.webp", "char_w2.webp", "char_w3.webp", "char_w4.webp", "char_w5.webp", "char_w6.webp", "char_w7.webp", "head00.webp", "head01.webp", "head02.webp", "head03.webp", "head04.webp", "head05.webp", "head06.webp", "head07.webp", "head08.webp", "head09.webp", "head10.webp", "head11.webp", "head12.webp", "head13.webp", "head14.webp", "head15.webp", "head16.webp", "head17.webp", "head18.webp", "head19.webp", "head20.webp", "head21.webp", "head22.webp", "head23.webp", "head24.webp", "head25.webp", "head26.webp", "head28.webp", "head29.webp", "head30.webp", "head32.webp", "obj02.webp", "obj03.webp", "obj05.webp", "obj06.webp", "obj08.webp", "obj09.webp", "obj11.webp", "obj14.webp", "obj16.webp", "obj17.webp", "obj18.webp", "obj20.webp", "obj24.webp", "obj26.webp", "obj28.webp", "obj29.webp", "obj30.webp", "obj34.webp", "obj35.webp", "obj36.webp", "obj38.webp", "obj41.webp", "obj43.webp", "obj44.webp", "obj46.webp", "obj47.webp", "obj49.webp", "obj50.webp", "obj52.webp", "obj55.webp", "obj56.webp", "obj58.webp", "obj60.webp", "obj61.webp", "obj63.webp", "obj64.webp", "obj66.webp", "obj67.webp", "obj69.webp", "obj71.webp", "obj73.webp", "obj77.webp", "obj79.webp", "obj80.webp", "obj83.webp", "obj84.webp", "van.webp"]); },
  create(assets, opts) { return new Reel(assets, opts); },
};
