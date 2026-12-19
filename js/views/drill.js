// Sentence trainer: real sentences from what you have read (stories + course), Duolingo-style.
// Types: listen & type (dictation), build the sentence from tiles, hear it & pick the meaning.
import { h, icon, shuffle, haptic } from '../ui.js';
import { D, norm } from '../data.js';
import { S, addXp, save, streak, logActivity } from '../store.js';
import { speak, stopSpeaking } from '../speech.js';
import { EX, pickPraise, frame, continueBtn } from '../session.js';
import { userLevel } from '../ai.js';

const words = (t) => String(t).trim().split(/\s+/).length;

export function sentencePool() {
  const st = S();
  const pool = [];
  const add = (no, en, src) => { if (no && en && words(no) >= 2 && words(no) <= 12 && !/___|\(|\)|…/.test(no)) pool.push({ no: no.trim(), en: en.trim(), src }); };
  for (const s of D.stories) if (st.stories[s.id]) for (const x of s.sentences || []) add(x.no, x.en, s.title);
  for (const s of D.dialogues) if (st.stories[s.id]) for (const x of s.lines || []) add(x.no, x.en, s.title);
  for (const u of D.book?.units || []) for (const sec of u.sections) {
    if (!st.book[sec.id]) continue;
    for (const l of sec.lines || []) if (!l.task) add(l.no, l.en, 'Unit ' + u.n);
    if (sec.type === 'phrases') for (const p of sec.items || []) add(p.no, p.en, 'Unit ' + u.n);
  }
  if (pool.length < 15) {
    const lv = userLevel();
    for (const s of D.stories.filter((x) => x.level === lv || x.level === 'A1')) for (const x of s.sentences || []) add(x.no, x.en, s.title);
  }
  const seen = new Set();
  return pool.filter((x) => !seen.has(x.no) && seen.add(x.no));
}

export function drill(v) {
  const pool = shuffle(sentencePool());
  const items = pool.slice(0, 10).map((x, i) => ({ ...x, type: ['listenType', 'build', 'meaning'][i % 3] }));
  let i = 0, ok = 0;
  const t0 = Date.now();
  const exit = () => { stopSpeaking(); if (history.length > 1) history.back(); else location.hash = '#/learn'; };
  const top = h('div', { class: 'sess-top' }, h('button', { class: 'back', onclick: exit }, icon('close')), h('div', { class: 'bar' }, h('i', { style: { width: '0%' } })));
  const stage = h('div');
  v.replaceChildren(top, stage);
  if (items.length < 3) {
    stage.replaceChildren(h('div', { class: 'empty col' }, h('h2', null, 'Read a little first'), h('p', null, 'The trainer uses sentences from stories and course parts you have finished.'), h('a', { class: 'btn mt16', href: '#/read' }, 'Go to Read')));
    return;
  }
  const next = async () => {
    top.querySelector('.bar i').style.width = (i / items.length) * 100 + '%';
    if (i >= items.length) return finish();
    const it = items[i];
    let r;
    if (it.type === 'build' && words(it.no) <= 10) r = await EX.build(stage, { ex: it.no, exEn: it.en, en: it.en, w: it.no, id: 'drill' });
    else if (it.type === 'meaning') r = await meaning(stage, it, pool);
    else r = await dictation(stage, it);
    if (r === 'ok' || r === 'typo') { ok++; addXp(2); } else addXp(0);
    i++; next();
  };
  const finish = () => {
    top.classList.add('hide');
    logActivity({ kind: 'drill', title: 'Sentences', n: items.length, acc: Math.round((ok / items.length) * 100), min: Math.max(1, Math.round((Date.now() - t0) / 60000)) });
    stage.replaceChildren(h('div', { class: 'col gap16', style: { paddingTop: '40px' } },
      h('div', { class: 'done-big' }, ok >= 8 ? '🎉' : ok >= 5 ? '💪' : '🌱'),
      h('h1', { class: 'center' }, `${ok} / ${items.length}`),
      h('p', { class: 'center muted' }, 'Real sentences from your own reading. 🔥 ' + streak() + ' day streak'),
      h('button', { class: 'btn', onclick: () => drill(v) }, 'Again'),
      h('button', { class: 'btn ghost', onclick: exit }, 'Done')));
  };
  next();
}

function dictation(stage, it) {
  return new Promise((resolve) => {
    const inp = h('textarea', { class: 'input', rows: 2, placeholder: 'Type what you hear', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', lang: 'nb' });
    const foot = h('div', { class: 'exfoot' });
    let done = false;
    const sub = () => {
      if (done || !inp.value.trim()) return; done = true;
      const a = norm(inp.value), b = norm(it.no);
      const wa = a.split(' '), wb = b.split(' ');
      const wrong = wb.filter((w, k) => wa[k] !== w).length;
      const res = a === b ? 'ok' : wrong <= 1 && wb.length >= 5 ? 'typo' : 'bad';
      inp.disabled = true; inp.classList.add(res === 'bad' ? 'bad' : 'ok');
      haptic();
      foot.before(h('div', { class: 'feedback ' + (res === 'bad' ? 'bad' : 'ok') }, h('b', null, res === 'bad' ? 'Correct:' : res === 'typo' ? 'Almost! Small slip:' : pickPraise()), h('div', { class: 'tx' }, it.no), h('div', { class: 'tx small' }, it.en)));
      foot.replaceChildren();
      continueBtn(resolve, res, foot);
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!done) sub(); else foot.querySelector('.btn')?.click(); } });
    foot.append(h('button', { class: 'btn', onclick: sub }, 'Check'), h('button', { class: 'btn line', onclick: () => { done = true; resolve('skip'); } }, "Can't listen now"));
    frame(stage, 'Write what you hear',
      h('div', { class: 'row gap12', style: { justifyContent: 'center', margin: '18px 0' } },
        h('button', { class: 'speakbtn lg', onclick: () => speak(it.no) }, icon('sound')),
        h('button', { class: 'speakbtn', onclick: () => speak(it.no, { slow: true }) }, '🐢')),
      inp, special(inp), foot);
    setTimeout(() => speak(it.no), 250);
  });
}

function meaning(stage, it, pool) {
  return new Promise((resolve) => {
    const opts = shuffle([it, ...shuffle(pool.filter((x) => x.en !== it.en)).slice(0, 3)]);
    const list = h('div', { class: 'opts' });
    const foot = h('div', { class: 'exfoot' });
    opts.forEach((o) => list.append(h('button', { class: 'opt', onclick: (e) => {
      const good = o === it;
      list.querySelectorAll('.opt').forEach((b, k) => { b.disabled = true; if (opts[k] === it) b.classList.add('ok'); });
      if (!good) e.currentTarget.classList.add('bad');
      haptic();
      continueBtn(resolve, good ? 'ok' : 'bad', foot);
    } }, o.en)));
    frame(stage, 'What does it mean?',
      h('div', { class: 'row between', style: { margin: '12px 0' } }, h('div', { class: 'prompt', style: { fontSize: '21px' } }, it.no), h('button', { class: 'speakbtn', onclick: () => speak(it.no) }, icon('sound'))),
      list, foot);
    setTimeout(() => speak(it.no), 250);
  });
}

function special(inp) {
  return h('div', { class: 'special' }, ...['æ', 'ø', 'å'].map((ch) => h('button', { onmousedown: (e) => e.preventDefault(), onclick: () => {
    const s = inp.selectionStart ?? inp.value.length;
    inp.value = inp.value.slice(0, s) + ch + inp.value.slice(inp.selectionEnd ?? s);
    inp.focus(); inp.setSelectionRange(s + 1, s + 1);
  } }, ch)));
}
