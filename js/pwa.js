let deferred = null; const subs = [];
export const onInstallable = (fn) => { subs.push(fn); if (deferred) fn(); };
export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; subs.forEach((f) => f()); });
addEventListener("appinstalled", () => { deferred = null; subs.forEach((f) => f()); });
export const canPrompt = () => !!deferred;
export async function promptInstall() { if (!deferred) return false; deferred.prompt(); const r = await deferred.userChoice; deferred = null; subs.forEach((f) => f()); return r.outcome === "accepted"; }
export async function registerSW() { if ("serviceWorker" in navigator) { try { return await navigator.serviceWorker.register("sw.js"); } catch (e) { console.warn(e); } } }
export async function askNotify() { if (!("Notification" in window)) return "unsupported"; if (Notification.permission === "default") return await Notification.requestPermission(); return Notification.permission; }
export async function notify(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try { const reg = await navigator.serviceWorker?.getRegistration(); const o = { body, icon: "icons/icon-192.png", badge: "icons/favicon.png", tag: "reel-ready", renotify: true };
    if (reg) reg.showNotification(title, o); else new Notification(title, o); } catch (e) {}
}
