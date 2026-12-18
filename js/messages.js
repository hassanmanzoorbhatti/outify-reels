// Simple, friendly first messages (about 100-190 characters). Same idea every time, slightly different words. Always includes the business name.
const T = [
  (n) => `Hey, I made this reel for ${n}. Can you have a look? If you like it, I can make more.`,
  (n) => `Hi ${n}, I made this reel for you. Please have a look and tell me what you think. If you like it, I can make more.`,
  (n) => `Hey 👋 I made this reel for ${n}. Have a look when you get a minute. If you like it, I can make more for you.`,
  (n) => `Hi, I made this little reel for ${n}. Can you check it? If you like it, I can make some more.`,
  (n) => `Hello ${n}! I made this reel for you. Please take a look. If it's good for you, I can make more like this.`,
  (n) => `Hey ${n}, I made this reel for you 🙂 Have a quick look. If you like it, I can make more.`,
  (n) => `Hi, this reel is made for ${n}. Can you check it please? If you like it, I'm happy to make more.`,
  (n) => `Hey, I made a reel for ${n}. Could you have a look? If you like it, I can make more for you.`,
];
let last = -1;
export function pickMessage(name) {
  let i; do { i = Math.floor(Math.random() * T.length); } while (i === last && T.length > 1);
  last = i; return T[i](name);
}
