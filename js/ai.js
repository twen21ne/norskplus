// AI layer: Google Gemini (free tier, text + vision), optional Groq fallback for text.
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

export const hasAI = () => !!(settings().geminiKey || settings().groqKey);

// ----- model discovery -----
let modelList = null;
async function geminiModels() {
  if (modelList) return modelList;
  const key = settings().geminiKey;
  const r = await fetch(`${GEM}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!r.ok) throw new Error(await errText(r));
  const js = await r.json();
  const names = (js.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace('models/', ''))
    .filter((n) => /^gemini-/.test(n) && /flash/.test(n) && !/(image|tts|audio|live|embedding|thinking|computer|robotics|learnlm)/.test(n));
  const ver = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
  const score = (n) => ver(n) * 10 - (/lite/.test(n) ? 3 : 0) - (/(preview|exp)/.test(n) ? 1.5 : 0) - (/-\d{3,}$/.test(n) ? 0.5 : 0);
  modelList = names.sort((a, b) => score(b) - score(a));
  if (!modelList.length) modelList = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  return modelList;
}
export async function listModels() { modelList = null; return geminiModels(); }

async function errText(r) {
  try { const j = await r.json(); return (j.error && j.error.message) || JSON.stringify(j).slice(0, 200); } catch { return 'HTTP ' + r.status; }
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
    try {
      let r = await fetch(`${GEM}/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
      });
      if (r.status === 400 && body.generationConfig.thinkingConfig) {
        delete body.generationConfig.thinkingConfig;
        r = await fetch(`${GEM}/models/${m}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
        });
      }
      if (!r.ok) {
        lastErr = new Error(await errText(r));
        lastErr.status = r.status;
        if (r.status === 400 || r.status === 401 || r.status === 403) throw lastErr;
        continue; // 429 / 5xx / 404 -> try next model
      }
      const js = await r.json();
      const txt = (js.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      if (!txt) { lastErr = new Error('Empty answer from ' + m); continue; }
      return txt;
    } catch (e) {
      lastErr = e;
      if (e.status === 400 || e.status === 401 || e.status === 403) break;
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

// Generic text call. messages: [{role:'user'|'assistant', text}]
export async function ask({ system, messages, json = false, temperature, maxTokens, image }) {
  if (!hasAI()) throw new Error('Add a free Gemini key in Me → Settings to use AI features.');
  const s = settings();
  const tryGemini = async () => geminiCall({
    system, json, temperature, maxTokens,
    contents: messages.map((m, i) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [
        ...(image && i === messages.length - 1 ? [{ inline_data: { mime_type: image.mime, data: image.data } }] : []),
        { text: m.text },
      ],
    })),
  });
  const tryGroq = async () => groqCall({ system, json, temperature, maxTokens, messages: messages.map((m) => ({ role: m.role, content: m.text })) });
  let out;
  if (s.geminiKey) {
    try { out = await tryGemini(); } catch (e) { if (s.groqKey && !image) out = await tryGroq(); else throw e; }
  } else {
    if (image) throw new Error('Scanning needs a Gemini key (free). Add it in Me → Settings.');
    out = await tryGroq();
  }
  return json ? parseJson(out) : out.trim();
}

export function parseJson(t) {
  t = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  const a2 = t.indexOf('['), b2 = t.lastIndexOf(']');
  if (a2 >= 0 && (a < 0 || a2 < a)) return JSON.parse(t.slice(a2, b2 + 1));
  return JSON.parse(t.slice(a, b + 1));
}

// ----- learner profile for personalization -----
export function learnerProfile() {
  const st = S();
  const c = counts();
  const lv = level();
  const learnedIds = Object.entries(st.cards).filter(([, x]) => x.r > 0).sort((a, b) => b[1].s - a[1].s).map(([id]) => id);
  const sample = learnedIds.slice(0, 120).map((id) => D.byId.get(id)).filter(Boolean).map((w) => w.w);
  const weak = Object.entries(st.cards).filter(([, x]) => x.l >= 2).sort((a, b) => b[1].l - a[1].l).slice(0, 20).map(([id]) => D.byId.get(id)?.w).filter(Boolean);
  return [
    `Learner level: ${lv.level} (estimated). Words learned: ${c.learned}. Mastered: ${c.mastered}.`,
    st.settings.about ? `About the learner: ${st.settings.about}` : 'The learner is Ukrainian, speaks English well, works in AI automation.',
    sample.length ? `Words they know (use these, plus very common words): ${sample.join(', ')}` : 'They know almost no Norwegian yet; use only the most basic words.',
    weak.length ? `Words they struggle with (reuse naturally): ${weak.join(', ')}` : '',
  ].filter(Boolean).join('\n');
}

const LEVEL_RULES = {
  A0: 'Use extremely simple Norwegian: 3-7 word sentences, present tense, top 300 words.',
  A1: 'Use simple Norwegian: short sentences, present tense mostly, common everyday words.',
  A2: 'Use clear everyday Norwegian, short sentences, present and past tense.',
  B1: 'Use natural everyday Norwegian with some idioms.',
  B2: 'Use natural Norwegian like a native talking to a friend.',
  C1: 'Use fully natural native Norwegian.',
};
export const levelRule = () => LEVEL_RULES[level().level] || LEVEL_RULES.A1;

// ----- features -----
export async function translateWord(wordText, sentence) {
  const k = 'w:' + wordText.toLowerCase() + '|' + (sentence || '').slice(0, 120);
  if (cache[k]) return cache[k];
  const res = await ask({
    json: true, temperature: 0.2, maxTokens: 400,
    system: 'You are a precise Norwegian Bokmål to English dictionary for a beginner. Answer only JSON.',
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
    temperature: 0.4, maxTokens: 700,
    system: 'You are a friendly, concise Norwegian teacher. The learner is a beginner. Answer in English in 2-5 short sentences, with 1-2 Norwegian examples. Plain text, no markdown headers.',
    messages: [{ role: 'user', text: question ? `${question}\n\nText: ${text}` : `Explain this Norwegian simply (meaning, grammar, how natives use it): ${text}` }],
  });
}

export async function makeStory(themeHint) {
  const prof = learnerProfile();
  return ask({
    json: true, temperature: 0.9, maxTokens: 2500,
    system: `You write short graded reading texts in Norwegian Bokmål for a learner. ${levelRule()} Make it interesting with a small twist or humour. Natural Norwegian a native would write.`,
    messages: [{ role: 'user', text: `${prof}\n\nTheme: ${themeHint || 'surprise me, everyday life in Norway'}\nWrite 7-12 sentences. Return JSON: {"title": "...", "titleEn": "...", "sentences": [{"no": "...", "en": "..."}], "questions": [{"q": "simple Norwegian question", "en": "...", "options": ["...","...","..."], "answer": 0}]} with 3 questions.` }],
  });
}

export async function scanImage(image) {
  return ask({
    json: true, temperature: 0.2, maxTokens: 2000, image,
    system: 'You are an object detector and Norwegian teacher. Detect the main distinct objects in the photo (up to 10). Use Norwegian Bokmål names a native would use.',
    messages: [{ role: 'user', text: 'Return JSON: {"scene_no": "one short simple Norwegian sentence describing the photo", "scene_en": "English translation", "objects": [{"no": "noun without article", "art": "en|ei|et", "en": "english", "forms": "definite sg, indefinite pl, definite pl", "box_2d": [ymin, xmin, ymax, xmax], "ex": "short simple Norwegian example sentence using the word", "exEn": "English"}]}. box_2d values are integers normalized 0-1000.' }],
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
  return ask({ system, messages, json: true, temperature: 0.8, maxTokens: 700 });
}

export async function checkWriting(task, text) {
  return ask({
    json: true, temperature: 0.3, maxTokens: 1200,
    system: `You are a kind but precise Norwegian writing coach for a ${level().level} learner. Explain in English, keep it short.`,
    messages: [{ role: 'user', text: `Task: ${task}\nLearner wrote: ${text}\nReturn JSON: {"score": 0-100, "corrected": "fully corrected natural Norwegian version", "native": "how a native would naturally say it (can be same)", "notes": ["short English note per important mistake (max 4)"], "praise": "one short encouraging line"}` }],
  });
}

export async function writingTask() {
  return ask({
    json: true, temperature: 1, maxTokens: 300,
    system: `You create short writing tasks for a ${level().level} Norwegian learner.`,
    messages: [{ role: 'user', text: `${learnerProfile()}\nReturn JSON: {"task_en": "a short, concrete, fun writing task in English (1-3 sentences to write)", "task_no": "same task in simple Norwegian", "hint": "2-4 useful Norwegian words or a starter phrase"}` }],
  });
}

export { disp };
export function clearCache() { cache = {}; localStorage.removeItem(CACHE_KEY); }
export const _setModel = (m) => setSetting('model', m);
