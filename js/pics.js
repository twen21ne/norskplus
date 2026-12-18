// Word pictures: img/<fnv32(id)>.webp (made by scripts/pictures.py; same hash there).
// Pictures arrive over time; a missing one falls back to the word's emoji, or nothing.
import { h } from './ui.js';

export function fnv(s) {
  let x = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) { x ^= b; x = Math.imul(x, 0x01000193) >>> 0; }
  return x.toString(16).padStart(8, '0');
}
export const picUrl = (w) => 'img/' + fnv(w.id) + '.webp';

// data/pics.json = hashes of the pictures that exist (written by scripts/pictures.py), so no request is wasted.
let have = new Set();
export async function loadPics() {
  try { const r = await fetch('data/pics.json'); if (r.ok) have = new Set(await r.json()); } catch {}
}
export const hasPic = (w) => !!w && have.has(fnv(w.id));

/** Picture box for a word: the picture if it exists, else the emoji (if any), else null-looking empty box hidden. */
export function pic(w, cls = 'pic') {
  if (!w || w.t === 'mine' || !hasPic(w)) return w?.em ? h('div', { class: cls + ' em' }, w.em) : null;
  const box = h('div', { class: cls });
  const fallback = () => { if (w.em) { box.classList.add('em'); box.replaceChildren(w.em); } else box.remove(); };
  const img = h('img', { alt: '', loading: 'eager', decoding: 'async', onerror: fallback, onload: () => box.classList.add('ok') });
  img.src = picUrl(w);
  box.append(img);
  return box;
}
