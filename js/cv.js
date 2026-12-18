// Canvas helpers that work both on the page and inside the render worker.
export const mkCanvas = () => (typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(1, 1));
export const fontSet = () => (typeof document !== "undefined" ? document.fonts : self.fonts);
