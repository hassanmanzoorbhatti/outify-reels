import { loadAssets, Reel } from "./engine.js";
export default {
  id: "toilet-refill",
  title: "Toilet keeps filling",
  blurb: "Trickling cistern: float, valve and the small shut-off valve.",
  duration: "≈42s",
  poster: "poster.jpg",
  async load(base, onProgress) { return loadAssets(base, onProgress, ["bg_bath.jpg", "bg_bbath.jpg", "bg_bcist.jpg", "bg_bhall.jpg", "bg_cist.jpg", "bg_ent.jpg", "bg_iso.jpg", "char_J2.webp", "char_J5.webp", "char_j3.webp", "char_j6.webp", "char_p1.webp", "char_p2.webp", "char_p3.webp", "char_p4.webp", "char_p5.webp", "char_p7.webp", "head00.webp", "head01.webp", "head02.webp", "head03.webp", "head04.webp", "head05.webp", "head06.webp", "head07.webp", "head08.webp", "head09.webp", "head10.webp", "head11.webp", "head12.webp", "head13.webp", "head14.webp", "head15.webp", "head16.webp", "head17.webp", "head18.webp", "head19.webp", "head21.webp", "head22.webp", "head24.webp", "obj02.webp", "obj05.webp", "obj07.webp", "obj09.webp", "obj10.webp", "obj11.webp", "obj13.webp", "obj15.webp", "obj16.webp", "obj20.webp", "obj22.webp", "obj25.webp", "obj28.webp", "obj30.webp", "obj31.webp", "obj33.webp", "obj34.webp", "obj35.webp", "obj37.webp", "obj38.webp", "obj41.webp", "obj44.webp", "obj45.webp", "obj48.webp", "obj50.webp", "obj51.webp", "van.webp"]); },
  create(assets, opts) { return new Reel(assets, opts); },
};
