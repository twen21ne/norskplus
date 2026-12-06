// Persistent state (localStorage), spaced repetition, daily activity.

const KEY = 'norskplus.v1';
const DAY = 86400000;

const defaults = () => ({
  v: 1,
  created: Date.now(),
  settings: {
    goal: 7,            // minutes per day
    newPerDay: 7,
    autoplay: true,
    rate: 0.9,
    voice: '',
    speaking: true,
    hintsEn: true,
    geminiKey: '',
    groqKey: '',
    model: '',
    about: '',
    level: 'A0',
    aiVoice: true,      // natural Gemini voice for AI-made text
    freeAI: true,       // no-key backup AI (slow, rate limited)
    handsFree: false,   // Talk: listen again after each reply
  },
  cards: {},          // id -> { r, i, e, d, l, s, c, w }
  custom: {},         // id -> word object added by the user
  days: {},           // 'YYYY-MM-DD' -> { sec, xp, n, rv }
  grammar: {},        // id -> best score 0..1
  stories: {},        // id -> ts read
  myStories: [],      // AI-generated stories
  trophies: {},       // id -> ts
  chats: {},          // scenario -> [{role, ...}]
  book: {},           // course section id -> { d: ts, sc: 0..1 }
  bookLast: '',       // last opened course section
  fold: {},           // UI fold state
  scans: [],          // recent scans
  lastSeen: 0,
});

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const s = JSON.parse(raw);
    const d = defaults();
    return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  } catch { return defaults(); }
}

let saveT;
export function save(now = false) {
  clearTimeout(saveT);
  const run = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); } };
  if (now) run(); else saveT = setTimeout(run, 250);
}
window.addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

export const S = () => state;
export const settings = () => state.settings;
export function setSetting(k, v) { state.settings[k] = v; save(); }

export function exportData() { return JSON.stringify(state); }
export function importData(json) {
  const s = JSON.parse(json);
  if (!s || typeof s !== 'object' || !s.cards) throw new Error('Not a Norsk+ backup');
  const d = defaults();
  state = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  save(true);
}
export function resetAll() { const keep = { geminiKey: state.settings.geminiKey, groqKey: state.settings.groqKey }; state = defaults(); Object.assign(state.settings, keep); save(true); }

// ---------- dates ----------
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function today() {
  const k = dayKey();
  return state.days[k] || (state.days[k] = { sec: 0, xp: 0, n: 0, rv: 0 });
}
function activeDay(d) { return d && (d.xp >= 5 || d.sec >= 60); }

export function streak() {
  let n = 0;
  const t = new Date(); t.setHours(12, 0, 0, 0);
  // today counts if active; if not active yet, streak continues from yesterday
  if (activeDay(state.days[dayKey(t)])) n++;
  for (let i = 1; i < 3650; i++) {
    const k = dayKey(t.getTime() - i * DAY);
    if (activeDay(state.days[k])) n++; else break;
  }
  return n;
}
export function bestStreak() {
  const keys = Object.keys(state.days).filter((k) => activeDay(state.days[k])).sort();
  let best = 0, cur = 0, prev = null;
  for (const k of keys) {
    const t = new Date(k + 'T12:00:00').getTime();
    cur = prev != null && Math.round((t - prev) / DAY) === 1 ? cur + 1 : 1;
    best = Math.max(best, cur); prev = t;
  }
  return best;
}
export function isActive(k) { return activeDay(state.days[k]); }

// ---------- activity timer ----------
let lastPing = 0;
export function ping() {
  const now = Date.now();
  const gap = now - lastPing;
  lastPing = now;
  if (gap > 0 && gap < 45000) { today().sec += gap / 1000; save(); }
}
export function addXp(n) { today().xp += n; ping(); save(); }
setInterval(() => { if (!document.hidden && Date.now() - lastPing < 45000) ping(); }, 15000);

// ---------- SRS (SM-2 style, graded by exercise result) ----------
export function card(id) { return state.cards[id]; }
export function isLearned(id) { const c = state.cards[id]; return !!(c && c.r > 0); }
export function isMastered(id) { const c = state.cards[id]; return !!(c && c.i >= 21); }
export function isDue(id, now = Date.now()) { const c = state.cards[id]; return !!(c && c.r > 0 && c.d <= now); }

export function introduce(id) {
  if (!state.cards[id]) {
    state.cards[id] = { r: 0, i: 0, e: 2.5, d: Date.now(), l: 0, s: Date.now(), c: 0, w: 0 };
    today().n++;
  }
  save();
}

// grade: 0 = wrong, 1 = hard (right after a mistake / typo), 2 = good, 3 = easy
export function grade(id, g) {
  const c = state.cards[id] || (introduce(id), state.cards[id]);
  const now = Date.now();
  const wasDue = c.r > 0 && c.d <= now;
  c.s = now;
  if (g === 0) {
    c.w++; c.l++;
    c.e = Math.max(1.3, c.e - 0.2);
    c.i = c.r > 0 ? Math.max(0, Math.floor(c.i * 0.3)) : 0;
    c.d = now + 10 * 60000;
  } else {
    c.c++;
    // Only advance interval if the card is due (prevents cramming inflating intervals)
    if (c.r === 0 || wasDue || c.d - now < DAY / 2) {
      let ivl;
      if (c.r === 0) ivl = g === 3 ? 3 : 1;
      else if (c.i < 1) ivl = 1;
      else if (c.r === 1) ivl = g === 3 ? 6 : 3;
      else ivl = c.i * (g === 1 ? 1.2 : c.e) * (g === 3 ? 1.3 : 1);
      if (g === 1) c.e = Math.max(1.3, c.e - 0.15);
      if (g === 3) c.e = Math.min(3.2, c.e + 0.1);
      c.i = Math.min(365, Math.max(1, Math.round(ivl)));
      c.r++;
      // fuzz so reviews don't clump
      const fuzz = c.i > 2 ? (Math.random() * 0.1 - 0.05) * c.i : 0;
      c.d = startOfDay(now) + Math.round(c.i + fuzz) * DAY + 3 * 3600000;
    }
    if (wasDue) today().rv++;
  }
  save();
  return c;
}
function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

export function cardStage(id) {
  const c = state.cards[id];
  if (!c) return -1;
  if (c.r === 0) return 0;
  if (c.i < 3) return 1;
  if (c.i < 10) return 2;
  return 3;
}

export function counts() {
  let learned = 0, mastered = 0, due = 0;
  const now = Date.now();
  for (const c of Object.values(state.cards)) {
    if (c.r > 0) learned++;
    if (c.i >= 21) mastered++;
    if (c.r > 0 && c.d <= now) due++;
  }
  return { learned, mastered, due };
}

export function newToday() { return today().n; }

// Estimated CEFR level from vocabulary + grammar. Honest and simple.
export function level() {
  const { learned, mastered } = counts();
  const g = Object.values(state.grammar).filter((x) => x >= 0.6).length;
  const score = learned * 0.6 + mastered * 0.8 + g * 25;
  const steps = [
    ['A0', 0], ['A1', 250], ['A2', 900], ['B1', 2000], ['B2', 3800], ['C1', 6500],
  ];
  let i = 0;
  while (i < steps.length - 1 && score >= steps[i + 1][1]) i++;
  const cur = steps[i], nxt = steps[i + 1];
  const pct = nxt ? (score - cur[1]) / (nxt[1] - cur[1]) : 1;
  return { level: cur[0], next: nxt ? nxt[0] : null, pct, score };
}

// ---------- trophies ----------
export const TROPHIES = [
  { id: 'first', em: '🌱', t: 'First steps', d: 'Finish your first lesson' },
  { id: 'w50', em: '📚', t: '50 words', d: 'Learn 50 words' },
  { id: 'w200', em: '🧠', t: '200 words', d: 'Learn 200 words' },
  { id: 'w500', em: '🏔️', t: '500 words', d: 'Learn 500 words' },
  { id: 'w1000', em: '🌌', t: '1000 words', d: 'Learn 1000 words' },
  { id: 's3', em: '🔥', t: '3 day streak', d: 'Practice 3 days in a row' },
  { id: 's7', em: '⚡', t: 'One week', d: '7 day streak' },
  { id: 's30', em: '🏆', t: 'One month', d: '30 day streak' },
  { id: 'read1', em: '📖', t: 'First story', d: 'Read a story to the end' },
  { id: 'gram5', em: '🧩', t: 'Grammar starter', d: 'Pass 5 grammar lessons' },
  { id: 'talk1', em: '💬', t: 'First chat', d: 'Talk with your AI partner' },
  { id: 'scan1', em: '📷', t: 'Explorer', d: 'Scan something around you' },
];
export function award(id) {
  if (state.trophies[id]) return false;
  state.trophies[id] = Date.now(); save();
  return true;
}
export function checkTrophies() {
  const { learned } = counts();
  const st = streak();
  const got = [];
  const t = (id, cond) => { if (cond && award(id)) got.push(TROPHIES.find((x) => x.id === id)); };
  t('w50', learned >= 50); t('w200', learned >= 200); t('w500', learned >= 500); t('w1000', learned >= 1000);
  t('s3', st >= 3); t('s7', st >= 7); t('s30', st >= 30);
  t('gram5', Object.values(state.grammar).filter((x) => x >= 0.6).length >= 5);
  return got;
}
