// Build content:  node scripts/build-content.mjs jobs  -> audio jobs list for scripts/tts.py
//                 node scripts/build-content.mjs pack  -> data/stories-extra.json, data/book.bin (encrypted), audio/b/*.bin, data/audio.json
// Private inputs (gitignored): book-src/u*.json, book-src/.code, stories-src/*.json, audio-src/<id>.mp3 (book audio before encryption)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto as crypto } from 'node:crypto';
import { textId, normSpeech } from '../js/hash.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (...a) => path.join(ROOT, ...a);
const rd = (f) => JSON.parse(fs.readFileSync(P(f), 'utf8'));
const mode = process.argv[2] || 'jobs';

// ---------- stories ----------
function extraStories() {
  const dir = P('stories-src');
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((f) => /^(a1|a2|b1|b2)\.json$/.test(f)).sort()) {
    const arr = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const s of arr) out.push(s);
  }
  const ids = new Set();
  return out.filter((s) => s && s.id && !ids.has(s.id) && ids.add(s.id) && (s.sentences?.length || s.lines?.length));
}

// ---------- book ----------
function bookUnits() {
  const dir = P('book-src');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^u\d+\.json$/.test(f)).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

const splitAlts = (t) => String(t || '').split(/\s*\/\s*/);
function bookTexts(units) {
  const t = new Set();
  const add = (x) => { const n = normSpeech(x); if (n && /[\p{L}]/u.test(n) && n.length < 600 && !/___|\.\.\.|…/.test(n)) t.add(n); };
  for (const u of units) for (const s of u.sections) {
    for (const l of s.lines || []) add(l.no);
    for (const it of s.items || []) { if (s.type === 'exercise') { for (const a of splitAlts(it.a)) add(a); } else add(it.no); }
    for (const w of s.words || []) add(w.no);
    for (const e of s.examples || []) add(e.no);
    for (const p of s.parts || []) for (const e of p.examples || []) for (const a of String(e.no || '').split(/\s+[–-]\s+/).length > 2 ? [] : [e.no]) add(a);
  }
  return t;
}

function publicTexts(extra) {
  const t = new Set();
  const add = (x) => { const n = normSpeech(x); if (n && /[\p{L}]/u.test(n) && n.length < 600) t.add(n); };
  const vocab = rd('data/vocab.json');
  for (const w of vocab) {
    add(w.pos === 'noun' && w.art ? w.art + ' ' + w.w : w.pos === 'verb' ? 'å ' + w.w : w.w);
    if (w.ex) add(w.ex);
  }
  for (const s of [...rd('data/stories.json'), ...rd('data/dialogues.json'), ...extra]) {
    for (const x of s.sentences || []) add(x.no);
    for (const x of s.lines || []) add(x.no);
  }
  for (const p of rd('data/phrases.json')) add(p.no);
  for (const g of rd('data/grammar.json')) for (const s of g.sections || []) for (const e of s.examples || []) add(e.no);
  return t;
}

// single words people tap in texts (lowercase), so the word popup speaks with the real voice too
function tokens(texts) {
  const t = new Set();
  for (const x of texts) for (const m of x.matchAll(/[\p{L}\p{N}'-]+/gu)) { const w = m[0].toLowerCase(); if (/\p{L}/u.test(w) && w.length > 1) t.add(w); }
  return t;
}

// ---------- crypto ----------
async function keyFrom(code, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.trim()), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, 256);
  return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt']);
}
async function enc(key, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  return { iv, ct };
}

// ---------- main ----------
const extra = extraStories();
const units = bookUnits();
const pub = publicTexts(extra);
const priv = bookTexts(units);
const pubTok = tokens(pub);
const privTok = tokens(priv);
for (const w of pubTok) pub.add(w);
for (const w of privTok) if (!pub.has(w)) priv.add(w);
for (const x of [...priv]) if (pub.has(x)) priv.delete(x); // shared texts stay public (same voice)

if (mode === 'jobs') {
  const jobs = [];
  for (const x of pub) { const id = textId(x); if (!fs.existsSync(P('audio', id + '.mp3'))) jobs.push({ id, text: x, out: 'audio/' + id + '.mp3' }); }
  for (const x of priv) { const id = textId(x); if (!fs.existsSync(P('audio', 'b', id + '.bin')) && !fs.existsSync(P('audio-src', id + '.mp3'))) jobs.push({ id, text: x, out: 'audio-src/' + id + '.mp3' }); }
  fs.mkdirSync(P('audio', 'b'), { recursive: true });
  fs.mkdirSync(P('audio-src'), { recursive: true });
  fs.writeFileSync(P('audio-src', 'jobs.json'), JSON.stringify(jobs));
  console.log(`public texts ${pub.size}, book texts ${priv.size}, missing audio ${jobs.length} -> audio-src/jobs.json`);
} else if (mode === 'pack') {
  fs.writeFileSync(P('data', 'stories-extra.json'), JSON.stringify(extra));
  const code = fs.readFileSync(P('book-src', '.code'), 'utf8').trim();
  const saltF = P('book-src', '.salt');
  if (!fs.existsSync(saltF)) fs.writeFileSync(saltF, Buffer.from(crypto.getRandomValues(new Uint8Array(16))));
  const salt = new Uint8Array(fs.readFileSync(saltF));
  const key = await keyFrom(code, salt);
  // encrypt book audio
  let encN = 0;
  const privIds = [];
  for (const x of priv) {
    const id = textId(x);
    const outF = P('audio', 'b', id + '.bin');
    const src = P('audio-src', id + '.mp3');
    if (!fs.existsSync(outF) && fs.existsSync(src) && fs.statSync(src).size > 500) {
      const { iv, ct } = await enc(key, fs.readFileSync(src));
      fs.writeFileSync(outF, Buffer.concat([iv, ct]));
      encN++;
    }
    if (fs.existsSync(outF)) privIds.push(id);
  }
  // the salt is fixed (book-src/.salt), so the key never changes and old audio stays valid
  for (const f of fs.readdirSync(P('audio', 'b'))) { const id = f.replace('.bin', ''); if (!privIds.includes(id)) fs.unlinkSync(P('audio', 'b', f)); }
  const book = { v: Date.now(), units, audio: privIds };
  const { iv, ct } = await enc(key, new TextEncoder().encode(JSON.stringify(book)));
  fs.writeFileSync(P('data', 'book.bin'), Buffer.concat([salt, iv, ct]));
  const pubIds = [...pub].map(textId).filter((id) => fs.existsSync(P('audio', id + '.mp3')));
  fs.writeFileSync(P('data', 'audio.json'), JSON.stringify({ ids: pubIds }));
  console.log(`stories-extra ${extra.length} · book units ${units.length} · book audio ${privIds.length} (encrypted now ${encN}) · public audio ${pubIds.length}/${pub.size}`);
}
