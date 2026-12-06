// AI layer. Runs fully in the browser (works with the laptop off):
//  1) Google Gemini (free key, text + vision + audio + natural voice)
//  2) Groq (optional free key, text only)
//  3) Free no-key backup (Pollinations; slow, ~1 reply per 45 s)
import { settings, setSetting, counts, level, S } from './store.js';
import { D, disp } from './data.js';

const GEM = 'https://generativelanguage.googleapis.com/v1beta';
const CACHE_KEY = 'norskplus.aicache';
let cache = {};
try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { cache = {}; }
function cacheSet(k, v) {
  cache[k] = v;
  const keys = Object.keys(cache);
  if (keys.length > 800) for (const x of keys.slice(0, 200)) delete cache[x];
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {}
}

export const hasGemini = () => !!settings().geminiKey;
export const hasKey = () => !!(settings().geminiKey || settings().groqKey);
export const hasAI = () => hasKey() || settings().freeAI !== false;
export const aiMode = () => (settings().geminiKey ? 'gemini' : settings().groqKey ? 'groq' : settings().freeAI !== false ? 'free' : 'none');

// ----- model discovery -----
let modelList = null;
async function geminiModels() {
  if (modelList) return modelList;
  const key = settings().geminiKey;
  try {
    const r = await fetch(`${GEM}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
    if (!r.ok) throw Object.assign(new Error(await errText(r)), { status: r.status });
    const js = await r.json();
    const names = (js.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace('models/', ''))
      .filter((n) => /^gemini-/.test(n) && /flash/.test(n) && !/(image|tts|audio|live|embedding|thinking|computer|robotics|learnlm|native)/.test(n));
    const ver = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
    const score = (n) => ver(n) * 10 - (/lite/.test(n) ? 3 : 0) - (/(preview|exp)/.test(n) ? 1.5 : 0) - (/-\d{3,}$/.test(n) ? 0.5 : 0);
    modelList = names.sort((a, b) => score(b) - score(a));
    ttsList = (js.models || []).map((m) => m.name.replace('models/', '')).filter((n) => /tts/.test(n))
      .sort((a, b) => (/flash/.test(b) - /flash/.test(a)) || (ver(b) - ver(a)) || (/lite/.test(a) - /lite/.test(b)));
  } catch (e) {
    if (e.status === 400 || e.status === 401 || e.status === 403) throw e;
    modelList = null;
  }
  if (!modelList || !modelList.length) modelList = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  return modelList;
}
export async function listModels() { modelList = null; return geminiModels(); }

async function errText(r) {
  try { const j = await r.json(); return (j.error && j.error.message) || JSON.stringify(j).slice(0, 200); } catch { return 'HTTP ' + r.status; }
}
function friendly(e) {
  const m = String(e && e.message || e);
  if (/API key not valid|API_KEY_INVALID|permission/i.test(m)) return new Error('Your Gemini key was rejected. Check it in Me → Settings → AI.');
  if (/quota|rate|429|RESOURCE_EXHAUSTED/i.test(m)) return new Error('The free AI limit is reached for now. Wait a minute and try again.');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return new Error('No internet connection. AI needs internet (everything else works offline).');
  return e instanceof Error ? e : new Error(m);
}

async function geminiCall({ system, contents, json, temperature = 0.7, maxTokens = 1500 }) {
  const key = settings().geminiKey;
  const pref = settings().model;
  const models = await geminiModels();
  const order = pref ? [pref, ...models.filter((m) => m !== pref)] : models;
  let lastErr;
  for (const m of order.slice(0, 4)) {
    const body = {
      contents,
      generationConfig: { temperature, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (/2\.5-flash/.test(m)) body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    else if (/gemini-3/.test(m)) body.generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    try {
      const post = () => fetch(`${GEM}/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
      });
      let r = await post();
      if (r.status === 400 && body.generationConfig.thinkingConfig) {
        delete body.generationConfig.thinkingConfig;
        r = await post();
      }
      if (!r.ok) {
        lastErr = new Error(await errText(r));
        lastErr.status = r.status;
        if (r.status === 401 || r.status === 403) throw lastErr;
        continue; // 400 (model-specific) / 429 / 5xx / 404 -> try next model
      }
      const js = await r.json();
      const cand = js.candidates?.[0];
      const txt = (cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
      if (!txt) { lastErr = new Error('Empty answer from ' + m); continue; }
      return txt;
    } catch (e) {
      lastErr = e;
      if (e.status === 401 || e.status === 403) break;
    }
  }
  throw lastErr || new Error('AI request failed');
}

async function groqCall({ system, messages, json, temperature = 0.7, maxTokens = 1500 }) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings().groqKey },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      temperature, max_tokens: maxTokens,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
      messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages],
    }),
  });
  if (!r.ok) throw new Error(await errText(r));
  const js = await r.json();
  return js.choices?.[0]?.message?.content || '';
}

let freeNext = 0;
async function freeCall({ system, messages, json }) {
  const wait = freeNext - Date.now();
  if (wait > 0) throw new Error(`The free backup AI allows one answer every ~45 s (${Math.ceil(wait / 1000)} s left). Add a free Gemini key in Me → Settings for instant answers.`);
  const r = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai',
      messages: [...(system ? [{ role: 'system', content: system + (json ? '\nAnswer with valid JSON only.' : '') }] : []), ...messages],
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }),
  });
  freeNext = Date.now() + 46000;
  const t = await r.text();
  if (!r.ok || /Free limit reached/i.test(t)) throw new Error('The free backup AI is busy. Try again in a minute, or add a free Gemini key in Me → Settings.');
  try { const j = JSON.parse(t); if (j.choices) return j.choices[0]?.message?.content || ''; } catch {}
  return t;
}

// Generic text call. messages: [{role:'user'|'assistant', text}]
export async function ask({ system, messages, json = false, temperature, maxTokens, image, audio }) {
  const s = settings();
  const tryGemini = async () => geminiCall({
    system, json, temperature, maxTokens,
    contents: messages.map((m, i) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [
        ...(image && i === messages.length - 1 ? [{ inline_data: { mime_type: image.mime, data: image.data } }] : []),
        ...(audio && i === messages.length - 1 ? [{ inline_data: { mime_type: audio.mime, data: audio.data } }] : []),
        { text: m.text },
      ],
    })),
  });
  const oaMsgs = () => messages.map((m) => ({ role: m.role, content: m.text }));
  let out;
  try {
    if (s.geminiKey) {
      try { out = await tryGemini(); }
      catch (e) {
        if (image || audio) throw e;
        if (s.groqKey) out = await groqCall({ system, json, temperature, maxTokens, messages: oaMsgs() });
        else throw e;
      }
    } else if (image || audio) {
      throw new Error('This needs a free Gemini key (camera and voice). Add it in Me → Settings → AI.');
    } else if (s.groqKey) {
      out = await groqCall({ system, json, temperature, maxTokens, messages: oaMsgs() });
    } else if (s.freeAI !== false) {
      out = await freeCall({ system, json, messages: oaMsgs() });
    } else {
      throw new Error('Add a free Gemini key in Me → Settings to use AI features.');
    }
  } catch (e) { throw friendly(e); }
  return json ? parseJson(out) : String(out).trim();
}

export function parseJson(t) {
  t = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  const a2 = t.indexOf('['), b2 = t.lastIndexOf(']');
  try {
    if (a2 >= 0 && (a < 0 || a2 < a)) return JSON.parse(t.slice(a2, b2 + 1));
    return JSON.parse(t.slice(a, b + 1));
  } catch {
    throw new Error('The AI answer came back broken. Tap again, it usually works the second time.');
  }
}

// ----- learner profile for personalization -----
export function learnerProfile() {
  const st = S();
  const c = counts();
  const lv = userLevel();
  const learnedIds = Object.entries(st.cards).filter(([, x]) => x.r > 0).sort((a, b) => b[1].s - a[1].s).map(([id]) => id);
  const sample = learnedIds.slice(0, 120).map((id) => D.byId.get(id)).filter(Boolean).map((w) => w.w);
  const weak = Object.entries(st.cards).filter(([, x]) => x.l >= 2).sort((a, b) => b[1].l - a[1].l).slice(0, 20).map(([id]) => D.byId.get(id)?.w).filter(Boolean);
  return [
    `Learner level: ${lv} (CEFR). Words learned in the app: ${c.learned}. Mastered: ${c.mastered}.`,
    st.settings.about ? `About the learner: ${st.settings.about}` : 'The learner is Ukrainian, speaks English well, works in AI automation, likes fitness and travel.',
    sample.length ? `Some words they know: ${sample.join(', ')}` : '',
    weak.length ? `Words they struggle with (reuse naturally): ${weak.join(', ')}` : '',
  ].filter(Boolean).join('\n');
}

// The learner sets their level in Settings (the vocab estimate lags when most learning happens in the book).
export function userLevel() {
  const set = settings().level;
  const est = level().level;
  const order = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];
  return order[Math.max(order.indexOf(set), order.indexOf(est), 1)] || 'A1';
}

const LEVEL_RULES = {
  A0: 'Use extremely simple Norwegian: 3-7 word sentences, present tense, top 300 words.',
  A1: 'Use simple Norwegian: short sentences, mostly present tense, some past tense, common everyday words.',
  A2: 'Use clear everyday Norwegian: present, past and perfect tense, short subordinate clauses.',
  B1: 'Use natural everyday Norwegian with some idioms and longer sentences.',
  B2: 'Use natural Norwegian like a native talking to a friend, with idioms.',
  C1: 'Use fully natural native Norwegian.',
};
export const levelRule = (lv) => LEVEL_RULES[lv || userLevel()] || LEVEL_RULES.A1;

// ----- features -----
export async function translateWord(wordText, sentence) {
  const k = 'w:' + wordText.toLowerCase() + '|' + (sentence || '').slice(0, 120);
  if (cache[k]) return cache[k];
  const res = await ask({
    json: true, temperature: 0.2, maxTokens: 400,
    system: 'You are a precise Norwegian Bokmål to English dictionary for a learner. Answer only JSON.',
    messages: [{ role: 'user', text: `Word: "${wordText}"\nSentence: "${sentence || ''}"\nReturn JSON: {"en": "meaning in this context (short)", "base": "dictionary form (nouns with en/ei/et, verbs with å)", "pos": "noun|verb|adj|adv|pron|prep|conj|phrase|other", "forms": "inflections, e.g. bilen, biler, bilene or spiser, spiste, har spist, or empty", "note": "one short helpful note for a learner or empty"}` }],
  });
  cacheSet(k, res);
  return res;
}

export async function translateSentence(text) {
  const k = 's:' + text.slice(0, 300);
  if (cache[k]) return cache[k];
  const res = await ask({
    temperature: 0.2, maxTokens: 800,
    system: 'Translate Norwegian to natural English. Output only the translation.',
    messages: [{ role: 'user', text }],
  });
  cacheSet(k, res);
  return res;
}

export async function explain(text, question) {
  return ask({
    temperature: 0.4, maxTokens: 900,
    system: 'You are a friendly, concise Norwegian teacher. Answer in English in 2-6 short sentences, with 1-3 Norwegian examples. Plain text, **bold** allowed, no headers.',
    messages: [{ role: 'user', text: question ? `${question}\n\nText: ${text}` : `Explain this Norwegian simply (meaning, grammar, how natives use it): ${text}` }],
  });
}

// Accept whatever shape the model returns and turn it into a clean story.
export function normalizeStory(raw) {
  let s = raw;
  if (Array.isArray(s)) s = s.find((x) => x && typeof x === 'object') || {};
  if (s && typeof s === 'object' && !s.sentences) { const inner = [s.story, s.data, s.result].find((x) => x && typeof x === 'object'); if (inner) s = inner; }
  if (typeof s === 'string') s = { sentences: s };
  if (!s || typeof s !== 'object') return null;
  let sents = s.sentences || s.lines || s.paragraphs || s.body || s.content || s.text;
  if (typeof sents === 'string') sents = sents.split(/(?<=[.!?])\s+/).map((no) => ({ no, en: '' }));
  if (!Array.isArray(sents)) return null;
  sents = sents.map((x) => {
    if (typeof x === 'string') return { no: x, en: '' };
    if (!x || typeof x !== 'object') return null;
    return { no: String(x.no || x.nb || x.norwegian || x.text || x.sentence || '').trim(), en: String(x.en || x.english || x.translation || '').trim() };
  }).filter((x) => x && x.no);
  if (sents.length < 2) return null;
  const qs = (Array.isArray(s.questions) ? s.questions : []).map((q) => {
    if (!q || !Array.isArray(q.options) || q.options.length < 2) return null;
    let ans = q.answer;
    if (typeof ans === 'string') { const i = q.options.indexOf(ans); ans = i >= 0 ? i : parseInt(ans, 10); }
    if (!(ans >= 0 && ans < q.options.length)) ans = 0;
    return { q: String(q.q || q.question || ''), en: String(q.en || ''), options: q.options.map(String), answer: ans };
  }).filter((q) => q && q.q);
  return {
    title: String(s.title || s.title_no || sents[0].no.split(' ').slice(0, 4).join(' ')),
    titleEn: String(s.titleEn || s.title_en || s.englishTitle || ''),
    sentences: sents, questions: qs,
  };
}

export async function makeStory(themeHint, lv) {
  const prof = learnerProfile();
  const level = lv || userLevel();
  const req = {
    json: true, temperature: 0.9, maxTokens: 4000,
    system: `You write short graded reading texts in Norwegian Bokmål for a learner at level ${level}. ${levelRule(level)} Make it interesting with a small plot, twist or humour. Natural Norwegian a native would write. Output only JSON.`,
    messages: [{ role: 'user', text: `${prof}\n\nTheme: ${themeHint || 'surprise me, everyday life in Norway'}\nWrite ${level >= 'B1' ? '12-18' : '8-14'} sentences. Return exactly this JSON shape: {"title": "Norwegian title", "titleEn": "English title", "sentences": [{"no": "one Norwegian sentence", "en": "English translation"}], "questions": [{"q": "simple Norwegian question", "en": "English", "options": ["...","...","..."], "answer": 0}]} with 3 questions.` }],
  };
  let lastErr;
  for (let i = 0; i < 2; i++) {
    try {
      const st = normalizeStory(await ask(req));
      if (st) return { ...st, level };
      lastErr = new Error('The story came back incomplete.');
    } catch (e) { lastErr = e; if (/key|limit|internet|backup/i.test(e.message)) break; }
  }
  throw lastErr || new Error('Could not write a story, try again.');
}

export async function scanImage(image) {
  return ask({
    json: true, temperature: 0.2, maxTokens: 2500, image,
    system: 'You are an object detector and Norwegian teacher. Detect the main distinct objects in the photo (up to 12, most useful everyday words first). Use Norwegian Bokmål names a native would use.',
    messages: [{ role: 'user', text: 'Return JSON: {"scene_no": "one short simple Norwegian sentence describing the photo", "scene_en": "English translation", "objects": [{"no": "noun without article", "art": "en|ei|et", "en": "english", "forms": "definite sg, indefinite pl, definite pl", "box_2d": [ymin, xmin, ymax, xmax], "ex": "short simple Norwegian example sentence using the word", "exEn": "English"}]}. box_2d values are integers normalized 0-1000.' }],
  });
}

export async function scanText(image) {
  return ask({
    json: true, temperature: 0.1, maxTokens: 3000, image,
    system: 'You read Norwegian text in photos (signs, menus, letters, screens, packaging) and help a learner understand it.',
    messages: [{ role: 'user', text: 'Transcribe the Norwegian text in this photo exactly, split into short sentences/lines, and translate each. Return JSON: {"kind": "what it is, in English (e.g. menu, street sign, letter)", "lines": [{"no": "...", "en": "..."}], "summary": "1-2 sentence English summary of what it says / what to do", "words": [{"w": "useful word", "en": "meaning"}]} with up to 6 useful words. If there is no Norwegian text, return lines: [].' }],
  });
}

export async function chatTurn(scenario, history, userText) {
  const prof = learnerProfile();
  const system = `${scenario.prompt}
You are talking with a Norwegian learner. ${levelRule()}
${prof}
Rules:
- Reply in Norwegian Bokmål only, 1-3 short sentences, natural like a real native (use everyday words like "ass", "da", "jo" only when natural at their level).
- Keep the conversation going: end with a simple question most of the time.
- If the learner's last message has mistakes (or is in English), give a corrected natural Norwegian version and a very short English explanation. If it is fine, correction is null.
- Return JSON: {"reply": "...", "reply_en": "English translation", "correction": null or {"better": "corrected Norwegian", "why": "short English explanation"}, "words": [{"w": "useful word from your reply", "en": "meaning"}]} with 0-3 words.`;
  const messages = history.map((m) => ({ role: m.role, text: m.role === 'assistant' ? m.reply : m.text }));
  if (userText != null) messages.push({ role: 'user', text: userText });
  if (!messages.length) messages.push({ role: 'user', text: '(Start the conversation. Greet me and ask the first question.)' });
  const r = await ask({ system, messages, json: true, temperature: 0.8, maxTokens: 900 });
  const o = Array.isArray(r) ? r[0] || {} : r || {};
  return { reply: String(o.reply || o.text || o.message || '…'), reply_en: String(o.reply_en || o.en || ''), correction: o.correction && o.correction.better ? o.correction : null, words: Array.isArray(o.words) ? o.words : [] };
}

export async function suggestReplies(scenario, history) {
  const last = history.filter((m) => m.role === 'assistant').slice(-1)[0];
  const r = await ask({
    json: true, temperature: 0.8, maxTokens: 500,
    system: `You help a ${userLevel()} Norwegian learner answer in a conversation. ${levelRule()}`,
    messages: [{ role: 'user', text: `Situation: ${scenario.t}. The other person just said: "${last ? last.reply : ''}". Suggest 3 different short natural answers the learner could say (different ideas, simple). Return JSON: {"options": [{"no": "...", "en": "..."}]}` }],
  });
  return (r.options || r || []).filter((o) => o && o.no).slice(0, 3);
}

export async function checkWriting(task, text) {
  return ask({
    json: true, temperature: 0.3, maxTokens: 1200,
    system: `You are a kind but precise Norwegian writing coach for a ${userLevel()} learner. Explain in English, keep it short.`,
    messages: [{ role: 'user', text: `Task: ${task}\nLearner wrote: ${text}\nReturn JSON: {"score": 0-100, "corrected": "fully corrected natural Norwegian version", "native": "how a native would naturally say it (can be same)", "notes": ["short English note per important mistake (max 4)"], "praise": "one short encouraging line"}` }],
  });
}

export async function checkAnswer({ instructions, q, expected, answer }) {
  return ask({
    json: true, temperature: 0.2, maxTokens: 500,
    system: 'You check a Norwegian learner\'s answer to a textbook exercise. Be fair: accept any correct, natural alternative. Explain in short English.',
    messages: [{ role: 'user', text: `Exercise: ${instructions || ''}\nItem: ${q || ''}\nKey answer (may be empty): ${expected || ''}\nLearner answer: ${answer}\nReturn JSON: {"ok": true|false, "better": "corrected natural Norwegian (or same)", "why": "one short English explanation"}` }],
  });
}

export async function writingTask() {
  return ask({
    json: true, temperature: 1, maxTokens: 300,
    system: `You create short writing tasks for a ${userLevel()} Norwegian learner.`,
    messages: [{ role: 'user', text: `${learnerProfile()}\nReturn JSON: {"task_en": "a short, concrete, fun writing task in English (1-3 sentences to write)", "task_no": "same task in simple Norwegian", "hint": "2-4 useful Norwegian words or a starter phrase"}` }],
  });
}

// ----- voice in: recorded audio -> Norwegian text (Gemini) -----
async function toWav16k(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const buf = await new Promise((res, rej) => { blob.arrayBuffer().then((ab) => ctx.decodeAudioData(ab, res, rej)).catch(rej); });
  try { ctx.close(); } catch {}
  const rate = 16000;
  const len = Math.ceil(buf.duration * rate);
  const off = new OfflineAudioContext(1, len, rate);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const out = await off.startRendering();
  const ch = out.getChannelData(0);
  const ab = new ArrayBuffer(44 + ch.length * 2), v = new DataView(ab);
  const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + ch.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, ch.length * 2, true);
  for (let i = 0; i < ch.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, ch[i])) * 0x7fff, true);
  return ab;
}
function abToB64(ab) {
  const u = new Uint8Array(ab); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
export async function transcribe(blob) {
  let audio;
  try { audio = { mime: 'audio/wav', data: abToB64(await toWav16k(blob)) }; }
  catch { audio = { mime: blob.type || 'audio/webm', data: abToB64(await blob.arrayBuffer()) }; }
  const t = await ask({
    temperature: 0, maxTokens: 400, audio,
    system: 'You transcribe speech from a Norwegian learner. They mostly speak Norwegian Bokmål (maybe with mistakes or an accent), sometimes English. Write exactly what they said, in the language they used, keeping their mistakes. Output only the transcript. If silent, output nothing.',
    messages: [{ role: 'user', text: 'Transcribe this recording.' }],
  });
  return t.replace(/^["“]|["”]$/g, '').trim();
}

// ----- natural voice for AI-made text (Gemini TTS), cached in IndexedDB -----
let ttsList = null;
let ttsOffUntil = 0;
const DB = 'norskplus-audio';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tts');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) { const db = await idb(); return new Promise((res) => { const q = db.transaction('tts').objectStore('tts').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); }
async function idbPut(k, v) { const db = await idb(); return new Promise((res) => { const t = db.transaction('tts', 'readwrite'); t.objectStore('tts').put(v, k); t.oncomplete = res; t.onerror = res; }); }
const ttsUrls = new Map();

function pcmToWav(b64, rate = 24000) {
  const pcm = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const ab = new ArrayBuffer(44 + pcm.length), v = new DataView(ab);
  const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length, true);
  new Uint8Array(ab, 44).set(pcm);
  return new Blob([ab], { type: 'audio/wav' });
}

export async function geminiTTS(text, id) {
  if (ttsUrls.has(id)) return ttsUrls.get(id);
  const hit = await idbGet(id).catch(() => null);
  if (hit) { const u = URL.createObjectURL(hit); ttsUrls.set(id, u); return u; }
  if (Date.now() < ttsOffUntil || text.length > 900) return null;
  await geminiModels().catch(() => {});
  const models = ttsList && ttsList.length ? ttsList : ['gemini-2.5-flash-preview-tts'];
  for (const m of models.slice(0, 2)) {
    const r = await fetch(`${GEM}/models/${m}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': settings().geminiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Les høyt på naturlig norsk bokmål (østnorsk, Oslo), som en vennlig, varm ung kvinne på 23 år. Rolig og tydelig tempo:\n${text}` }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: settings().ttsVoice || 'Leda' } } } },
      }),
    }).catch(() => null);
    if (!r || !r.ok) { if (r && r.status === 429) { ttsOffUntil = Date.now() + 15 * 60000; return null; } continue; }
    const js = await r.json();
    const part = (js.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData || p.inline_data);
    const d = part && (part.inlineData || part.inline_data);
    if (!d || !d.data) continue;
    const rate = +((d.mimeType || d.mime_type || '').match(/rate=(\d+)/) || [0, 24000])[1];
    const blob = /wav|mpeg|mp3|ogg/.test(d.mimeType || '') ? new Blob([Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0))], { type: d.mimeType }) : pcmToWav(d.data, rate);
    idbPut(id, blob).catch(() => {});
    const u = URL.createObjectURL(blob); ttsUrls.set(id, u);
    return u;
  }
  ttsOffUntil = Date.now() + 10 * 60000;
  return null;
}

export { disp };
export function clearCache() { cache = {}; localStorage.removeItem(CACHE_KEY); }
export const _setModel = (m) => setSetting('model', m);
