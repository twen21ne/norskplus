// Speech: a real Norwegian voice.
// 1) Pre-recorded neural voice (young female, Oslo Bokmål) for all built-in content -> works offline, no key.
// 2) Text made on the fly (AI stories, chat, scans): Gemini natural voice (cached on device).
// 3) Fallback: the best Norwegian voice on the device.
import { settings } from './store.js';
import { textId, normSpeech } from './hash.js';
import { openBlob } from './vault.js';
import { geminiTTS, hasGemini } from './ai.js';

let pub = new Set();
const priv = new Set();
export async function initAudio() {
  try { const r = await fetch('data/audio.json'); if (r.ok) pub = new Set((await r.json()).ids || []); } catch {}
}
export function addPrivateAudio(ids) { for (const i of ids || []) priv.add(i); }
export const hasRecording = (t) => { const id = textId(t); return pub.has(id) || priv.has(id); };

// ---- one shared <audio> element, unlocked on first touch (iOS needs that) ----
const el = new Audio();
el.preload = 'auto';
el.setAttribute('playsinline', '');
let unlocked = false;
function silentWav() {
  const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  try { el.src = silentWav(); el.play().catch(() => {}); } catch {}
  try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch {}
}
document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
document.addEventListener('touchend', unlockAudio, { once: true, capture: true });

let token = 0;
let speaking = false;
export const isSpeaking = () => speaking;
export function stopSpeaking() {
  token++;
  try { el.pause(); } catch {}
  try { speechSynthesis.cancel(); } catch {}
  speaking = false;
}

// rate setting: 0.7 slow · 0.9 normal · 1 fast
const playRate = (r) => (r <= 0.6 ? 0.65 : r <= 0.75 ? 0.78 : r >= 1 ? 1.12 : 1);

// fetch -> blob URL: works offline via the service worker and avoids iOS range-request issues
const pubCache = new Map();
async function pubUrl(id) {
  if (pubCache.has(id)) return pubCache.get(id);
  const r = await fetch('audio/' + id + '.mp3');
  if (!r.ok) throw new Error('audio ' + r.status);
  const url = URL.createObjectURL(await r.blob());
  if (pubCache.size > 300) { const [k, u] = pubCache.entries().next().value; URL.revokeObjectURL(u); pubCache.delete(k); }
  pubCache.set(id, url);
  return url;
}
export function preload(texts) { for (const t of texts || []) { const id = textId(t); if (pub.has(id)) pubUrl(id).catch(() => {}); } }
const privCache = new Map();
async function privUrl(id) {
  if (privCache.has(id)) return privCache.get(id);
  const r = await fetch('audio/b/' + id + '.bin');
  if (!r.ok) throw new Error('audio ' + r.status);
  const plain = await openBlob(await r.arrayBuffer());
  const url = URL.createObjectURL(new Blob([plain], { type: 'audio/mpeg' }));
  privCache.set(id, url);
  return url;
}

function playUrl(url, rate, my) {
  return new Promise((res, rej) => {
    let done = false;
    const fin = (ok, e) => { if (done) return; done = true; el.onended = el.onerror = el.onpause = null; ok ? res() : rej(e); };
    el.onended = () => fin(true);
    el.onpause = () => fin(true);
    el.onerror = () => fin(false, new Error('audio error'));
    el.src = url;
    el.playbackRate = rate;
    try { el.preservesPitch = true; el.webkitPreservesPitch = true; } catch {}
    const p = el.play();
    if (p && p.catch) p.catch((e) => fin(false, e));
    if (my !== token) fin(true);
  });
}

export function speak(text, { rate, slow } = {}) {
  text = normSpeech(text);
  if (!text) return Promise.resolve();
  stopSpeaking();
  const my = token;
  let r = rate ?? settings().rate ?? 0.9;
  if (slow) r = 0.6;
  speaking = true;
  return (async () => {
    try {
      const id = textId(text);
      let url = null;
      if (pub.has(id)) url = await pubUrl(id).catch(() => null);
      else if (priv.has(id)) url = await privUrl(id).catch(() => null);
      else if (settings().aiVoice !== false && hasGemini() && navigator.onLine !== false) url = await geminiTTS(text, id).catch(() => null);
      if (my !== token) return;
      if (url) {
        try { await playUrl(url, playRate(r), my); return; } catch (e) { if (my !== token) return; }
      }
      await deviceSpeak(text, r);
    } finally { if (my === token) speaking = false; }
  })();
}

// ---------- device voice ----------
let voices = [];
function loadVoices() { if ('speechSynthesis' in window) voices = speechSynthesis.getVoices(); }
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

export function norVoices() {
  loadVoices();
  return voices.filter((v) => /^(nb|no|nn)([-_]|$)/i.test(v.lang));
}
function pickVoice() {
  const list = norVoices();
  const want = settings().voice;
  const score = (v) => (/premium/i.test(v.name) ? 30 : 0) + (/enhanced|forbedret|neural|natural/i.test(v.name) ? 20 : 0) + (/nora|pernille|iselin|female/i.test(v.name) ? 8 : 0) + (/google/i.test(v.name) ? 5 : 0) + (/nb/i.test(v.lang) ? 2 : 0);
  return list.find((v) => v.name === want) || list.slice().sort((a, b) => score(b) - score(a))[0] || null;
}
export const canSpeak = () => true;

function deviceSpeak(text, rate) {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  return new Promise((res) => {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice();
      if (v) u.voice = v;
      u.lang = v ? v.lang : 'nb-NO';
      u.rate = rate;
      u.onend = u.onerror = () => res();
      speechSynthesis.speak(u);
      setTimeout(res, 1500 + text.length * 120);
    } catch { res(); }
  });
}

// ---------- listening (browser speech recognition) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !!SR;

export function listen({ onResult, onEnd, onError, lang = 'nb-NO', interim = true } = {}) {
  if (!SR) { onError && onError(new Error('Speech recognition not supported in this browser')); onEnd && onEnd(); return { stop() {} }; }
  const r = new SR();
  r.lang = lang;
  r.interimResults = interim;
  r.continuous = false;
  r.maxAlternatives = 3;
  let ended = false;
  r.onresult = (e) => {
    let txt = '', fin = false;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      txt += e.results[i][0].transcript;
      if (e.results[i].isFinal) fin = true;
    }
    const alts = [];
    const last = e.results[e.results.length - 1];
    if (last) for (let k = 0; k < last.length; k++) alts.push(last[k].transcript);
    onResult && onResult(txt, fin, alts);
  };
  r.onerror = (e) => { onError && onError(e); };
  r.onend = () => { if (!ended) { ended = true; onEnd && onEnd(); } };
  try { r.start(); } catch (e) { onError && onError(e); }
  return { stop() { try { r.stop(); } catch {} } };
}

// ---------- recording (for AI transcription, works in iPhone home-screen apps) ----------
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

export async function record({ onLevel, maxMs = 45000 } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/aac'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  let ctx, raf;
  if (onLevel) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser(); an.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x - 128)); onLevel(m / 128); raf = requestAnimationFrame(tick); };
      tick();
    } catch {}
  }
  rec.start();
  const t0 = Date.now();
  let resolveStop;
  const stopped = new Promise((r) => (resolveStop = r));
  rec.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (raf) cancelAnimationFrame(raf);
    try { ctx && ctx.close(); } catch {}
    const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
    resolveStop({ blob: new Blob(chunks, { type }), mime: type, ms: Date.now() - t0 });
  };
  const timer = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, maxMs);
  return {
    stop() { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); return stopped; },
    cancel() { clearTimeout(timer); chunks.length = 0; if (rec.state !== 'inactive') rec.stop(); },
  };
}
