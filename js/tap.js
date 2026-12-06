// Tap any Norwegian word to translate it. Also the shared word detail sheet.
import { h, icon, sheet, closeSheet, toast, spinner, md } from './ui.js';
import { lookup, disp, norm, topic, rebuild, D } from './data.js';
import { speak } from './speech.js';
import { hasAI, translateWord, explain, translateSentence } from './ai.js';
import { S, save, card, introduce, isLearned } from './store.js';

// Render tappable text. Returns an element with class no-text.
export function tappable(text, { tag = 'span', cls = '' } = {}) {
  const el = h(tag, { class: 'no-text ' + cls });
  const parts = String(text).split(/([\p{L}\p{N}'-]+)/u);
  for (const p of parts) {
    if (!p) continue;
    if (/^[\p{L}\p{N}'-]+$/u.test(p)) el.appendChild(h('span', { class: 't', 'data-w': p }, p));
    else el.appendChild(document.createTextNode(p));
  }
  el.dataset.sent = text;
  return el;
}

// One global listener handles all taps on .no-text .t
document.addEventListener('click', (e) => {
  const t = e.target.closest && e.target.closest('.no-text .t');
  if (!t) return;
  e.stopPropagation();
  const root = t.closest('.no-text');
  const sentence = sentenceAround(root.dataset.sent || root.textContent, t.dataset.w);
  document.querySelectorAll('.no-text .t.sel').forEach((x) => x.classList.remove('sel'));
  t.classList.add('sel');
  wordPopup(t.dataset.w, sentence, () => t.classList.remove('sel'));
}, true);

function sentenceAround(text, w) {
  const sents = String(text).split(/(?<=[.!?])\s+/);
  return sents.find((s) => s.includes(w)) || text;
}

export function wordPopup(raw, sentence, onClose) {
  const res = lookup(raw);
  const body = h('div', { class: 'col gap16' });
  const head = h('div', { class: 'row between' },
    h('div', { class: 'col gap4 grow' }, h('h1', null, raw), h('div', { class: 'small dim' }, sentence && sentence !== raw ? '' : '')),
    h('button', { class: 'speakbtn', onclick: () => speak(raw.toLowerCase()) }, icon('sound')));
  body.appendChild(head);
  speak(raw.toLowerCase());

  if (res && res.words.length) {
    for (const w of res.words.slice(0, 3)) body.appendChild(wordBlock(w));
  } else if (res && res.gloss) {
    body.appendChild(h('div', { class: 'card col gap6' },
      h('div', { class: 'row between' }, h('b', null, res.gloss.base || raw), h('span', { class: 'pill' }, 'from text')),
      h('div', { style: { fontSize: '19px' } }, res.gloss.en)));
  }
  if (res && res.gloss && res.words.length === 0) {
    body.appendChild(addCustomBtn(res.gloss.base || raw, res.gloss.en, sentence));
  }

  // AI context translation
  const aiBox = h('div', { class: 'col gap6' });
  body.appendChild(aiBox);
  const runAI = async () => {
    aiBox.replaceChildren(h('div', { class: 'row' }, spinner(), h('span', { class: 'muted small' }, 'Translating in context…')));
    try {
      const r = await translateWord(raw, sentence);
      aiBox.replaceChildren(h('div', { class: 'card col gap6' },
        h('div', { class: 'row between' }, h('b', null, r.base || raw), h('span', { class: 'pill ac' }, 'AI · in context')),
        h('div', { style: { fontSize: '19px' } }, r.en || ''),
        r.forms ? h('div', { class: 'forms' }, r.forms) : null,
        r.note ? h('div', { class: 'small muted' }, r.note) : null),
        !(res && res.words.length) ? addCustomBtn(r.base || raw, r.en, sentence, r) : null);
    } catch (e) { aiBox.replaceChildren(h('div', { class: 'small', style: { color: 'var(--bad)' } }, e.message)); }
  };
  if (!res && hasAI()) runAI();
  else if (!res) aiBox.appendChild(h('div', { class: 'small muted' }, 'Not in the built-in dictionary. Add a free Gemini key in Settings to translate any word in context.'));
  else if (hasAI()) aiBox.appendChild(h('button', { class: 'btn ghost sm', onclick: runAI }, icon('spark'), 'Meaning in this sentence'));

  if (sentence && sentence !== raw) {
    const sbox = h('div', { class: 'col gap6' });
    sbox.appendChild(h('div', { class: 'exsent col gap6' },
      h('div', { class: 'row between' }, h('span', { class: 'tiny dim' }, 'SENTENCE'), h('button', { class: 'iconbtn', style: { width: '32px', height: '32px' }, onclick: () => speak(sentence) }, icon('sound'))),
      h('div', null, sentence)));
    if (hasAI()) {
      const out = h('div', { class: 'small muted' });
      sbox.appendChild(h('div', { class: 'row gap6' },
        h('button', { class: 'btn ghost sm', onclick: async () => { out.replaceChildren(spinner()); try { out.textContent = await translateSentence(sentence); } catch (e) { out.textContent = e.message; } } }, icon('translate'), 'Translate sentence'),
        h('button', { class: 'btn ghost sm', onclick: async () => { out.replaceChildren(spinner()); try { out.innerHTML = md(await explain(sentence, `Explain the word "${raw}" in this sentence and the grammar around it.`)); } catch (e) { out.textContent = e.message; } } }, icon('spark'), 'Explain')));
      sbox.appendChild(out);
    }
    body.appendChild(sbox);
  }
  sheet(body, { onClose });
}

function addCustomBtn(base, en, sentence, ai) {
  const id = 'u:' + norm(base);
  if (S().custom[id]) return h('div', { class: 'small ok', style: { color: 'var(--ok)' } }, 'In your words ✓');
  return h('button', { class: 'btn ghost', onclick: (e) => {
    addCustom({ base, en, ex: sentence, pos: ai?.pos, forms: ai?.forms });
    e.currentTarget.replaceWith(h('div', { class: 'small', style: { color: 'var(--ok)' } }, 'Added to My words ✓'));
  } }, icon('plus'), 'Add to my words');
}

export function addCustom({ base, en, ex, exEn, pos, forms, art, silent }) {
  let w = String(base || '').trim();
  let a = art;
  const m = w.match(/^(en|ei|et)\s+(.+)$/i);
  if (m) { a = m[1].toLowerCase(); w = m[2]; pos = 'noun'; }
  if (/^å\s+/.test(w)) { w = w.replace(/^å\s+/, ''); pos = 'verb'; }
  const id = 'u:' + norm(w);
  const hasCloze = ex && new RegExp('(^|[^\\p{L}])' + escRe(w) + '([^\\p{L}]|$)', 'iu').test(ex);
  S().custom[id] = { id, w, en: en || '', pos: pos || 'other', art: a || undefined, forms: forms || '', lvl: 2, ex: ex || '', exEn: exEn || '', cloze: hasCloze ? (ex.match(new RegExp(escRe(w), 'i')) || [w])[0] : '', t: 'mine', _i: Date.now() };
  queueNew(id);
  rebuild();
  if (!silent) toast('Added to My words');
  return id;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function wordBlock(w) {
  const c = card(w.id);
  const status = !c ? 'New' : c.r === 0 ? 'Learning' : c.i >= 21 ? 'Mastered' : 'Learning';
  return h('div', { class: 'card col gap6' },
    h('div', { class: 'row between' },
      h('div', { style: { fontSize: '20px', fontWeight: 650 } }, disp(w)),
      h('span', { class: 'pill ' + (status === 'Mastered' ? 'ok' : status === 'Learning' ? 'ac' : '') }, status)),
    h('div', { style: { fontSize: '18px' } }, w.en),
    w.forms ? h('div', { class: 'forms' }, w.forms) : null,
    w.ex ? h('div', { class: 'exsent mt8' }, h('div', { class: 'row between' }, h('div', null, w.ex), h('button', { class: 'iconbtn', style: { width: '32px', height: '32px' }, onclick: () => speak(w.ex) }, icon('sound'))), w.exEn ? h('div', { class: 'small dim mt8' }, w.exEn) : null) : null,
    h('div', { class: 'row between mt8' },
      h('span', { class: 'tiny dim' }, topic(w.t).name),
      !c ? h('button', { class: 'btn sm ghost', onclick: (e) => { queueNew(w.id); e.currentTarget.replaceWith(h('span', { class: 'tiny', style: { color: 'var(--ok)' } }, 'Added to next lesson ✓')); } }, icon('plus'), 'Learn this') : null));
}

// words the user explicitly asked to learn go to the front of the next lesson
export function queueNew(id) {
  const q = S().queue || (S().queue = []);
  if (!q.includes(id)) q.push(id);
  save();
}

export function wordSheet(w) {
  speak(disp(w));
  sheet(h('div', { class: 'col gap16' },
    h('div', { class: 'row between' }, h('h1', null, disp(w)), h('button', { class: 'speakbtn', onclick: () => speak(disp(w)) }, icon('sound'))),
    wordBlock(w)));
}

export { closeSheet, isLearned, D };
