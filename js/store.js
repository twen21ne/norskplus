// Persistent state (localStorage), spaced repetition, daily activity.

const KEY = 'norskplus.v1';
const DAY = 86400000;

const defaults = () => ({
  v: 1,
  created: Date.now(),
  settings: {
    goal: 7,            // minutes per day
    newPerDay: 15,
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
    const st = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
    if (!st.v3) {
      // v3: harder daily lesson (more new words), Talk removed
      st.v3 = 1;
      if ((st.settings.newPerDay || 0) < 15) st.settings.newPerDay = 15;
    }
    return st;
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

// ---------- history: one short line per activity ----------
export function logActivity(e) {
  const log = state.log || (state.log = []);
  log.push({ t: Date.now(), ...e });
  if (log.length > 3000) log.splice(0, log.length - 3000);
  save(true);
}
export const activityLog = () => state.log || [];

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

// ---------- SRS: FSRS-4.5 (the modern Anki scheduler), graded by exercise result ----------
// Card: { r reps, i interval days, d due ms, l lapses, s last seen ms, c correct, w wrong, fs stability, fd difficulty }
export function card(id) { return state.cards[id]; }
export function isLearned(id) { const c = state.cards[id]; return !!(c && c.r > 0); }
export function isMastered(id) { const c = state.cards[id]; return !!(c && c.i >= 21); }
export function isDue(id, now = Date.now()) { const c = state.cards[id]; return !!(c && c.r > 0 && c.d <= now); }

// count = false: words met on Cards (an extra, chosen by the learner) don't use up the daily lesson's new words
export function introduce(id, count = true) {
  if (!state.cards[id]) {
    state.cards[id] = { r: 0, i: 0, e: 2.5, d: Date.now(), l: 0, s: Date.now(), c: 0, w: 0 };
    if (count) today().n++;
  }
  save();
}

const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const DECAY = -0.5, FACTOR = 19 / 81, RETENTION = 0.9;
const clampD = (d) => Math.min(10, Math.max(1, d));
const d0 = (G) => clampD(W[4] - (G - 3) * W[5]);
const retr = (t, S) => Math.pow(1 + (FACTOR * t) / S, DECAY);
const ivlFor = (S) => (S / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1);

/** Old SM-2 cards get FSRS memory values once (keeps their current interval and due date). */
function fsrsInit(c) {
  if (c.fs != null) return;
  c.fs = Math.max(0.4, c.i || 0.4);
  c.fd = clampD(10 - (((c.e || 2.5) - 1.3) / 1.9) * 9);
}

// grade: 0 = wrong, 1 = hard (right after a mistake / typo), 2 = good, 3 = easy  (FSRS ratings 1..4)
export function grade(id, g) {
  const c = state.cards[id] || (introduce(id), state.cards[id]);
  const now = Date.now();
  const G = Math.min(4, Math.max(1, g + 1));
  const wasDue = c.r > 0 && c.d <= now;
  fsrsInit(c);
  const elapsed = Math.max(0, (now - (c.s || now)) / DAY);
  if (G > 1 && c.r > 0 && !wasDue && elapsed < 0.5) {
    // right again the same day (practice, late recall): no extra credit, the schedule stays
    c.c++; c.s = now;
    if (!c.i) { c.i = 1; c.d = startOfDay(now) + DAY + 3 * 3600000; }
    save();
    return c;
  }
  c.s = now;
  if (G === 1) { c.w++; c.l++; } else c.c++;
  if (c.r === 0) {
    // first real answer: memory starts from this rating
    c.fs = W[G - 1];
    c.fd = d0(G);
  } else if (elapsed >= 0.5 || wasDue) {
    const R = retr(elapsed, c.fs);
    const D = c.fd;
    if (G === 1) {
      c.fs = Math.min(c.fs, W[11] * Math.pow(D, -W[12]) * (Math.pow(c.fs + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R)));
    } else {
      const hard = G === 2 ? W[15] : 1, easy = G === 4 ? W[16] : 1;
      c.fs = c.fs * (Math.exp(W[8]) * (11 - D) * Math.pow(c.fs, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1) * hard * easy + 1);
    }
    const nd = D - W[6] * (G - 3);
    c.fd = clampD(W[7] * d0(3) + (1 - W[7]) * nd); // FSRS-4.5: mean reversion to D0(3) = w4
  } else if (G === 1) {
    // forgot it again the same day: memory shrinks
    c.fs = Math.max(0.2, c.fs * 0.5);
    c.fd = clampD(c.fd + 0.5);
  }
  if (G === 1) {
    c.i = 0;
    c.d = now + 10 * 60000; // again in this session / soon
  } else {
    let days = ivlFor(c.fs);
    if (c.r === 0 && G < 4) days = Math.min(days, 1); // a new word comes back tomorrow
    if (G === 2) days = Math.min(days, Math.max(1, (c.i || 1) * 1.2));
    days = Math.min(365, Math.max(1, Math.round(days)));
    const fuzz = days > 2 ? Math.round((Math.random() * 0.1 - 0.05) * days) : 0;
    c.i = days;
    c.r++;
    c.d = startOfDay(now) + (days + fuzz) * DAY + 3 * 3600000;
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
