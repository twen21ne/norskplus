// Content loading + lookups.
import { S } from './store.js';
import { openBook, unlock as vaultUnlock, isUnlocked } from './vault.js';
import { addPrivateAudio } from './speech.js';

export const TOPICS = [
  { id: 'essentials', name: 'Essentials', em: '⭐' },
  { id: 'politeness', name: 'Politeness & small talk', em: '👋' },
  { id: 'questions', name: 'Questions & useful phrases', em: '❓' },
  { id: 'numbers', name: 'Numbers & quantities', em: '🔢' },
  { id: 'people', name: 'Family & people', em: '👪' },
  { id: 'food', name: 'Food & drink', em: '🥐' },
  { id: 'time', name: 'Time & calendar', em: '🗓️' },
  { id: 'home', name: 'Home & furniture', em: '🏠' },
  { id: 'feelings', name: 'Feelings & personality', em: '🙂' },
  { id: 'verbs', name: 'Core verbs', em: '🏃' },
  { id: 'adjectives', name: 'Core adjectives', em: '🎨' },
  { id: 'connectors', name: 'Little words & connectors', em: '🔗' },
  { id: 'city', name: 'City & transport', em: '🚋' },
  { id: 'shopping', name: 'Shopping', em: '🛍️' },
  { id: 'weather', name: 'Weather & winter', em: '❄️' },
  { id: 'body', name: 'Body & health', em: '🫀' },
  { id: 'clothing', name: 'Clothing & appearance', em: '🧥' },
  { id: 'cooking', name: 'Cooking & meals', em: '🍳' },
  { id: 'travel', name: 'Travel & accommodation', em: '✈️' },
  { id: 'work', name: 'Work & business', em: '💼' },
  { id: 'digital', name: 'Digital & communication', em: '📱' },
  { id: 'school', name: 'School & learning', em: '🎓' },
  { id: 'jobs', name: 'Occupations', em: '🧑‍🔧' },
  { id: 'sport', name: 'Sport & fitness', em: '🏋️' },
  { id: 'leisure', name: 'Leisure & entertainment', em: '🎬' },
  { id: 'animals', name: 'Animals & plants', em: '🦌' },
  { id: 'nature', name: 'Nature & environment', em: '🏔️' },
  { id: 'money', name: 'Economy & finance', em: '💰' },
  { id: 'health', name: 'Health & doctor', em: '🩺' },
  { id: 'housing', name: 'Housing & renting', em: '🔑' },
  { id: 'society', name: 'Society, NAV & law', em: '🏛️' },
  { id: 'relationships', name: 'Friends & relationships', em: '❤️' },
  { id: 'opinions', name: 'Opinions & ideas', em: '💭' },
  { id: 'media', name: 'News, books & film', em: '📰' },
  { id: 'car', name: 'Car & driving', em: '🚗' },
  { id: 'actions', name: 'More verbs', em: '🛠️' },
  { id: 'describing', name: 'Describing things', em: '✨' },
  { id: 'mine', name: 'My words', em: '📌' },
];
export const topic = (id) => TOPICS.find((t) => t.id === id) || { id, name: id, em: '•' };

export const D = {
  words: [], byId: new Map(), byTopic: new Map(), path: [],
  grammar: [], stories: [], dialogues: [], phrases: [],
  book: null,         // { units: [...] } once unlocked
  bookLocked: false,  // book exists but this device has no code yet
  index: new Map(),   // form -> Set(ids)
  gloss: new Map(),   // form -> {base, en}
  ready: false,
};

async function j(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}

export async function loadAll() {
  const [vocab, grammar, stories0, dialogues0, phrases, extra] = await Promise.all([
    j('data/vocab.json').catch(() => []),
    j('data/grammar.json').catch(() => []),
    j('data/stories.json').catch(() => []),
    j('data/dialogues.json').catch(() => []),
    j('data/phrases.json').catch(() => []),
    j('data/stories-extra.json').catch(() => []),
    loadBook(),
  ]);
  const stories = [...stories0, ...extra.filter((x) => x.kind !== 'dialogue')];
  const dialogues = [...dialogues0, ...extra.filter((x) => x.kind === 'dialogue')];
  D.words = vocab;
  D.grammar = grammar; D.stories = stories; D.dialogues = dialogues; D.phrases = phrases;
  rebuild();
  for (const s of [...stories, ...dialogues]) for (const g of s.glossary || []) {
    const k = norm(g.w);
    if (k && !D.gloss.has(k)) D.gloss.set(k, { base: g.base, en: g.en });
  }
  D.ready = true;
}

let bookBuf = null;
async function fetchBook() {
  if (bookBuf) return bookBuf;
  const r = await fetch('data/book.bin');
  if (!r.ok) return null;
  bookBuf = await r.arrayBuffer();
  return bookBuf;
}
function setBook(plain) {
  const b = JSON.parse(new TextDecoder().decode(plain));
  D.book = b;
  D.bookLocked = false;
  addPrivateAudio(b.audio);
  for (const u of b.units) for (const s of u.sections) for (const w of s.words || []) {
    const k = norm(w.no);
    if (k && !D.gloss.has(k)) D.gloss.set(k, { base: w.no, en: w.en });
  }
}
export async function loadBook() {
  try {
    const buf = await fetchBook();
    if (!buf) return;
    if (!isUnlocked()) { D.bookLocked = true; return; }
    const plain = await openBook(buf);
    if (plain) setBook(plain); else D.bookLocked = true;
  } catch (e) { console.warn('book', e); D.bookLocked = true; }
}
export async function unlockBook(code) {
  const buf = await fetchBook();
  if (!buf) throw new Error('Course not found');
  let plain;
  try { plain = await vaultUnlock(code, buf); } catch { throw new Error('Wrong code. Check it and try again.'); }
  setBook(plain);
}

export function rebuild() {
  const custom = Object.values(S().custom || {});
  const all = [...D.words, ...custom];
  D.byId = new Map(all.map((w) => [w.id, w]));
  D.byTopic = new Map();
  D.index = new Map();
  for (const w of all) {
    if (!D.byTopic.has(w.t)) D.byTopic.set(w.t, []);
    D.byTopic.get(w.t).push(w);
    const forms = [w.w, ...(w.forms ? w.forms.split(/[,–;]/) : [])].map((f) => norm(f)).filter(Boolean);
    for (const f of forms) addIdx(f, w.id);
  }
  const order = new Map(TOPICS.map((t, i) => [t.id, i]));
  // most useful first: level, then how often Norwegians use the word (subtitle frequency rank)
  D.path = D.words.slice().sort((a, b) => (a.lvl - b.lvl) || ((a.rank || 1e6) - (b.rank || 1e6)) || (order.get(a.t) - order.get(b.t)) || (a._i - b._i));
}
function addIdx(f, id) { if (!D.index.has(f)) D.index.set(f, new Set()); D.index.get(f).add(id); }

export function norm(s) {
  return String(s || '').toLowerCase().replace(/^å\s+/, '').replace(/[.,!?;:"«»()“”…\[\]]/g, '').replace(/\s+/g, ' ').trim();
}

export const word = (id) => D.byId.get(id);

export function disp(w) {
  if (!w) return '';
  if (w.pos === 'noun' && w.art) return w.art + ' ' + w.w;
  if (w.pos === 'verb') return 'å ' + w.w;
  return w.w;
}

// Find a word by any inflected form.
export function lookup(token) {
  const k = norm(token);
  if (!k) return null;
  const ids = D.index.get(k);
  const words = ids ? [...ids].map(word).filter(Boolean) : [];
  const g = D.gloss.get(k);
  if (!words.length && !g) {
    // try stripping common endings to find a base
    for (const suf of ['ene', 'ane', 'en', 'et', 'er', 'te', 'de', 'a', 'e', 's', 't']) {
      if (k.length > suf.length + 2 && k.endsWith(suf)) {
        const ids2 = D.index.get(k.slice(0, -suf.length));
        if (ids2) return { words: [...ids2].map(word).filter(Boolean), gloss: null, guess: true };
      }
    }
    return null;
  }
  return { words, gloss: g || null };
}

export function topicWords(t) { return D.byTopic.get(t) || []; }
