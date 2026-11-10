// Text to speech (Norwegian voice) and speech recognition.
import { settings } from './store.js';

let voices = [];
function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = speechSynthesis.getVoices();
}
if ('speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}

export function norVoices() {
  loadVoices();
  return voices.filter((v) => /^(nb|no|nn)([-_]|$)/i.test(v.lang));
}

function pickVoice() {
  const list = norVoices();
  const want = settings().voice;
  return list.find((v) => v.name === want) || list.find((v) => /nb/i.test(v.lang)) || list[0] || null;
}

export const canSpeak = () => 'speechSynthesis' in window;

export function speak(text, { rate } = {}) {
  if (!canSpeak() || !text) return Promise.resolve();
  return new Promise((res) => {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text).replace(/\s*\/\s*/g, ', '));
      const v = pickVoice();
      if (v) u.voice = v;
      u.lang = v ? v.lang : 'nb-NO';
      u.rate = rate ?? settings().rate ?? 0.9;
      u.onend = u.onerror = () => res();
      speechSynthesis.speak(u);
      setTimeout(res, 8000);
    } catch { res(); }
  });
}

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = () => !!SR;

// Returns a controller: { stop() } ; calls onResult(text, final) and onEnd()
export function listen({ onResult, onEnd, onError, lang = 'nb-NO', interim = true } = {}) {
  if (!SR) { onError && onError(new Error('Speech recognition not supported in this browser')); return { stop() {} }; }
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
