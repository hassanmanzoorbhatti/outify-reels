// Casual WhatsApp openers (160-200 chars with a normal business name). Different wording every time, same offer.
const T = [
  (n) => `Hey 👋 ${n}, I make reels for plumbing & heating businesses and made this one for you. Want me to do your Instagram & TikTok content free for a week? No catch 🙂`,
  (n) => `Hi ${n} team, made you a quick reel 👆 I do social content for heating & plumbing firms. Happy to create your Instagram and TikTok posts free for a week if you fancy trying it?`,
  (n) => `Hey ${n}! Had a go at a reel for your business 🔧 I help plumbers get more calls from Instagram & TikTok. Can I make a week of content for you, totally free?`,
  (n) => `Hi ${n} 👋 this reel's made for you. I create social posts for plumbers and heating engineers. Fancy a free week of Instagram & TikTok content to see if it helps?`,
  (n) => `Hey ${n}, quick one. I made this reel with your logo on it. I do Instagram & TikTok content for heating firms and can do a free week for you if you're up for it 🙌`,
  (n) => `Hi ${n} team 😊 I make reels for plumbing & heating businesses. This one's yours! If you like it, I'll do your Instagram and TikTok content free for a week. Deal?`,
  (n) => `Hey ${n} 👋 I'm Hassan. I make reels for plumbers & heating engineers and made this one for you 🔥 Can I do a week of your Instagram/TikTok content for free?`,
];
let last = -1;
export function pickMessage(name) {
  let i; do { i = Math.floor(Math.random() * T.length); } while (i === last && T.length > 1);
  last = i; return T[i](name);
}
