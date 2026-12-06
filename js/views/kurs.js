// Kurs: the course book, unit by unit, section by section. Progress saves automatically.
import { h, icon, header, toast, spinner, md, bar, haptic } from '../ui.js';
import { D, norm, unlockBook } from '../data.js';
import { S, save, addXp, ping, award } from '../store.js';
import { speak, stopSpeaking, preload } from '../speech.js';
import { tappable, addCustom } from '../tap.js';
import { hasAI, checkAnswer, explain } from '../ai.js';

const TYPE = {
  dialogue: ['talk', 'Dialogue'], vocab: ['book', 'Words'], truefalse: ['check', 'True or false'], phrases: ['quote', 'Phrases'],
  grammar: ['layers', 'Grammar'], exercise: ['pen', 'Exercise'], culture: ['spark', 'Norway'], translate: ['translate', 'Your turn'],
};

export const units = () => (D.book?.units || []).slice().sort((a, b) => a.n - b.n);
const mainUnits = () => units().filter((u) => u.n >= 1 && u.n <= 16);
const extraUnits = () => units().filter((u) => u.n < 1 || u.n > 16);
export const isDone = (id) => !!S().book[id];
const unitDone = (u) => u.sections.filter((s) => isDone(s.id)).length;
function allSections() { const out = []; for (const u of mainUnits()) for (const s of u.sections) out.push({ u, s }); return out; }
function findSec(id) { for (const u of units()) { const i = u.sections.findIndex((s) => s.id === id); if (i >= 0) return { u, s: u.sections[i], i }; } return null; }

export function nextUp() {
  const all = allSections();
  if (!all.length) return null;
  const last = S().bookLast;
  const li = all.findIndex((x) => x.s.id === last);
  // continue right after where you were, else the first undone section
  if (li >= 0) {
    if (!isDone(all[li].s.id)) return all[li];
    for (let k = li + 1; k < all.length; k++) if (!isDone(all[k].s.id)) return all[k];
  }
  return all.find((x) => !isDone(x.s.id)) || null;
}
export function courseStats() {
  const all = allSections();
  return { done: all.filter((x) => isDone(x.s.id)).length, total: all.length };
}

function markDone(id, sc) {
  const was = S().book[id];
  S().book[id] = { d: Date.now(), sc: sc ?? was?.sc ?? null };
  if (!was) addXp(3); else ping();
  save();
}

// ---------------- overview ----------------
export function kurs(v) {
  v.append(header('Course', { sub: 'Teach Yourself Norwegian · 16 units' }));
  if (!D.book) {
    if (D.bookLocked) return v.append(unlockCard());
    return v.append(h('div', { class: 'empty' }, 'The course is not available yet.'));
  }
  const st = courseStats();
  const nx = nextUp();
  v.append(h('div', { class: 'hero col gap12' },
    h('div', { class: 'row between' }, h('b', null, nx ? 'Continue' : 'Course complete 🎉'), h('span', { class: 'small muted' }, `${st.done}/${st.total} parts`)),
    bar((st.done / Math.max(1, st.total)) * 100),
    nx ? h('a', { class: 'card tap row', href: '#/sec/' + nx.s.id, style: { background: 'var(--s2)' } },
      h('div', { class: 'unit-n' }, String(nx.u.n)),
      h('div', { class: 'grow' }, h('b', null, nx.s.title), h('div', { class: 'small muted' }, `${nx.u.title} · ${TYPE[nx.s.type]?.[1] || ''}`)),
      icon('send')) : null));

  const list = h('div', { class: 'list' });
  for (const u of mainUnits()) list.append(unitCard(u));
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Units'), list));
  const ex = extraUnits();
  if (ex.length) v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Reference'), h('div', { class: 'list' }, ...ex.map(unitCard))));
}

function unitCard(u) {
  const d = unitDone(u), t = u.sections.length;
  const full = d === t;
  return h('a', { class: 'card tap row', href: '#/unit/' + u.id },
    h('div', { class: 'unit-n' + (full ? ' ok' : d ? ' ac' : '') }, full ? '✓' : u.n >= 1 && u.n <= 16 ? String(u.n) : '★'),
    h('div', { class: 'grow col gap4' },
      h('b', null, u.title), h('div', { class: 'small muted' }, u.titleEn || ''),
      d && !full ? bar((d / t) * 100) : null),
    h('span', { class: 'small dim' }, `${d}/${t}`));
}

function unlockCard() {
  const inp = h('input', { class: 'field', placeholder: 'Unlock code', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
  const st = h('div', { class: 'small muted' });
  const go = async () => {
    if (!inp.value.trim()) return;
    st.replaceChildren(spinner());
    try { await unlockBook(inp.value); toast('Course unlocked'); location.reload(); }
    catch (e) { st.textContent = e.message; }
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('div', { class: 'card col gap12' },
    h('b', null, 'Unlock your course book'),
    h('div', { class: 'small muted' }, 'The book is stored encrypted (it is copyrighted, and the app is public). Enter your code once on this device.'),
    inp, h('button', { class: 'btn', onclick: go }, 'Unlock'), st);
}

// ---------------- unit ----------------
export function unit(v, id) {
  const u = units().find((x) => x.id === id);
  if (!u) return v.append(h('div', { class: 'empty' }, 'Unit not found'));
  const d = unitDone(u);
  v.append(header(u.title, { back: () => (location.hash = '#/kurs'), sub: [u.n >= 1 && u.n <= 16 ? 'Unit ' + u.n : '', u.titleEn].filter(Boolean).join(' · ') }));
  v.append(bar((d / u.sections.length) * 100, d === u.sections.length ? 'ok' : ''));
  const first = u.sections.find((s) => !isDone(s.id)) || u.sections[0];
  v.append(h('a', { class: 'btn mt16', href: '#/sec/' + first.id }, icon('bolt'), d ? (d === u.sections.length ? 'Go through again' : 'Continue') : 'Start unit'));
  if (u.goals?.length) v.append(h('div', { class: 'card col gap6 mt12' }, h('div', { class: 'small', style: { color: 'var(--ac)', fontWeight: 650 } }, 'IN THIS UNIT'), ...u.goals.map((g) => h('div', { class: 'small muted' }, '• ' + g))));
  const list = h('div', { class: 'list' });
  for (const s of u.sections) {
    const [ic, lab] = TYPE[s.type] || ['book', s.type];
    const done = isDone(s.id);
    const sc = S().book[s.id]?.sc;
    list.append(h('a', { class: 'card tap row' + (done ? ' done' : ''), href: '#/sec/' + s.id },
      h('div', { class: 'sec-ic' + (done ? ' ok' : '') }, done ? icon('check') : icon(ic)),
      h('div', { class: 'grow' }, h('b', null, s.title), h('div', { class: 'small muted' }, [lab, s.titleEn && s.titleEn !== s.title ? s.titleEn : ''].filter(Boolean).join(' · '))),
      sc != null ? h('span', { class: 'pill ' + (sc >= 0.8 ? 'ok' : 'ac') }, Math.round(sc * 100) + '%') : null));
  }
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, `${u.sections.length} parts`), list));
}

// ---------------- section ----------------
export function section(v, id) {
  const f = findSec(id);
  if (!f) return v.append(h('div', { class: 'empty' }, 'Not found'));
  const { u, s, i } = f;
  S().bookLast = s.id; save();
  const prev = u.sections[i - 1], next = u.sections[i + 1];
  const nextGlobal = next ? next.id : (() => { const us = units(); const k = us.indexOf(u); return us[k + 1]?.sections[0]?.id; })();
  const doneMark = h('span', { class: 'pill ok' + (isDone(s.id) ? '' : ' hide') }, '✓ saved');
  v.append(header(s.title, { back: () => (location.hash = '#/unit/' + u.id), sub: `${u.n >= 1 && u.n <= 16 ? 'Unit ' + u.n : u.title} · ${i + 1}/${u.sections.length}${s.titleEn && s.titleEn !== s.title ? ' · ' + s.titleEn : ''}`, right: doneMark }));
  const ctx = {
    s, u,
    done: (sc) => { markDone(s.id, sc); doneMark.classList.remove('hide'); },
  };
  if (s.intro) v.append(h('div', { class: 'small muted mb8', style: { fontStyle: 'italic' } }, s.intro));
  if (s.subtitle) v.append(h('div', { class: 'small muted mb8' }, s.subtitle));
  const R = RENDER[s.type] || RENDER.culture;
  R(v, s, ctx);

  // passive parts count as done once you reach the end
  const passive = ['dialogue', 'vocab', 'phrases', 'grammar', 'culture'].includes(s.type);
  const t0 = Date.now();
  const end = h('div', { style: { height: '1px' } });
  v.append(end);
  let io = null;
  if (passive && !isDone(s.id) && 'IntersectionObserver' in window) {
    io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && Date.now() - t0 > 4000) { ctx.done(); io.disconnect(); }
    });
    setTimeout(() => io && io.observe(end), 4100);
  }
  v.append(h('div', { class: 'secnav mt24' },
    prev ? h('a', { class: 'btn ghost', href: '#/sec/' + prev.id }, icon('back'), 'Back') : h('a', { class: 'btn ghost', href: '#/unit/' + u.id }, 'Unit'),
    h('button', { class: 'btn', onclick: () => { if (passive || !isDone(s.id)) ctx.done(); location.hash = nextGlobal ? '#/sec/' + nextGlobal : '#/kurs'; } },
      nextGlobal ? (next ? 'Next' : 'Next unit') : 'Finish', icon('send'))));
  return () => { if (io) io.disconnect(); stopSpeaking(); };
}

// ---------------- line player (dialogue, translate, phrases) ----------------
function toolbar(v, rowsSel) {
  let showEn = false, slow = false, playing = false;
  const enBtn = h('button', { class: 'chip', onclick: () => { showEn = !showEn; enBtn.classList.toggle('on', showEn); v.querySelectorAll(rowsSel + ' .en').forEach((e) => e.classList.toggle('hide', !showEn)); } }, icon('translate'), 'English');
  const slowBtn = h('button', { class: 'chip', onclick: () => { slow = !slow; slowBtn.classList.toggle('on', slow); } }, '🐢 Slow');
  const playBtn = h('button', { class: 'chip', onclick: async () => {
    if (playing) { playing = false; stopSpeaking(); playBtn.classList.remove('on'); return; }
    playing = true; playBtn.classList.add('on');
    for (const r of [...v.querySelectorAll(rowsSel)]) {
      if (!playing) break;
      if (!r.dataset.no) continue;
      r.classList.add('playing'); r.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await speak(r.dataset.no, { slow });
      r.classList.remove('playing');
      ping();
      await new Promise((res) => setTimeout(res, 350));
    }
    playing = false; playBtn.classList.remove('on');
  } }, icon('sound'), 'Play all');
  const el = h('div', { class: 'chips toolbar' }, playBtn, enBtn, slowBtn);
  el.isSlow = () => slow;
  return el;
}

function lineRow(l, tb, { showWho = true } = {}) {
  const en = h('div', { class: 'en hide' }, l.en || '');
  const row = h('div', { class: 'sent', 'data-no': l.no },
    showWho && l.who ? h('div', { class: 'who' }, l.who) : null,
    h('div', { class: 'row', style: { alignItems: 'flex-start' } },
      tappable(l.no, { tag: 'div', cls: 'no grow' }),
      h('div', { class: 'row gap4', style: { flex: 'none' } },
        h('button', { class: 'iconbtn sm', 'aria-label': 'Play', onclick: () => { speak(l.no, { slow: tb?.isSlow?.() }); ping(); } }, icon('sound')),
        h('button', { class: 'iconbtn sm en-btn', 'aria-label': 'Translate', onclick: (e) => { en.classList.toggle('hide'); e.currentTarget.classList.toggle('on', !en.classList.contains('hide')); ping(); } }, 'EN'))),
    en);
  return row;
}

const RENDER = {
  dialogue(v, s) {
    const tb = toolbar(v, '.reader .sent');
    v.append(tb);
    const box = h('div', { class: 'card reader' });
    for (const l of s.lines || []) box.append(lineRow(l, tb));
    v.append(box);
    preload((s.lines || []).slice(0, 4).map((l) => l.no));
    v.append(h('div', { class: 'tiny dim mt8 center' }, 'Tap a word to translate it · EN shows one line at a time'));
  },

  translate(v, s) {
    const tb = toolbar(v, '.reader .sent');
    v.append(tb);
    v.append(h('div', { class: 'small muted mb8' }, 'Say or write your part in Norwegian, then check.'));
    const box = h('div', { class: 'card reader' });
    let n = 0, ok = 0;
    const tasks = (s.lines || []).filter((l) => l.task).length;
    for (const l of s.lines || []) {
      if (!l.task) { box.append(lineRow(l, tb)); continue; }
      box.append(answerBox({ prompt: l.en, who: l.who || 'Du', expected: l.no, instructions: 'Translate into Norwegian (role-play dialogue)', onResult: (good) => { n++; if (good) ok++; if (n === tasks) { const sc = ok / tasks; RENDER._finish(v, sc); } } }));
    }
    v.append(box);
  },

  vocab(v, s, ctx) {
    let hideEn = false;
    const words = s.words || [];
    const list = h('div', { class: 'card vocab' });
    const draw = () => list.replaceChildren(...words.map((w) => {
      const en = h('div', { class: 'small muted' + (hideEn ? ' blur' : ''), onclick: (e) => e.currentTarget.classList.remove('blur') }, w.en, w.note ? h('span', { class: 'dim' }, '  ' + w.note) : null);
      return h('div', { class: 'vrow' },
        h('div', { class: 'grow' }, tappable(w.no, { tag: 'div', cls: 'vno' }), en),
        h('button', { class: 'iconbtn sm', onclick: () => { speak(w.no); ping(); } }, icon('sound')));
    }));
    draw();
    const hideBtn = h('button', { class: 'chip', onclick: () => { hideEn = !hideEn; hideBtn.classList.toggle('on', hideEn); draw(); } }, icon('eye'), 'Hide English');
    v.append(h('div', { class: 'chips toolbar' },
      h('button', { class: 'chip', onclick: async () => { for (const w of words) { await speak(w.no); await new Promise((r) => setTimeout(r, 300)); if (!document.body.contains(list)) break; } } }, icon('sound'), 'Play all'),
      hideBtn), list);
    const qz = h('div', { class: 'mt12' });
    v.append(h('div', { class: 'grid2 mt12' },
      h('button', { class: 'btn ghost', onclick: () => { qz.replaceChildren(); vocabQuiz(qz, words, (sc) => ctx.done(sc)); qz.scrollIntoView({ behavior: 'smooth' }); } }, icon('bolt'), 'Quick quiz'),
      h('button', { class: 'btn ghost', onclick: (e) => {
        let n = 0;
        for (const w of words) { const base = (w.note && (w.note.match(/\(((?:en|ei|et|å)\s+[^)]+)\)/) || [])[1]) || w.no; if (!S().custom['u:' + norm(base.replace(/^(en|ei|et|å)\s+/, ''))]) { addCustom({ base, en: w.en, silent: true }); n++; } }
        e.currentTarget.replaceWith(h('div', { class: 'small center', style: { color: 'var(--ok)', alignSelf: 'center' } }, n ? `${n} words added to your daily reviews ✓` : 'Already in your reviews ✓'));
      } }, icon('plus'), 'Add to reviews')), qz);
  },

  truefalse(v, s) {
    const items = s.items || [];
    let n = 0, ok = 0;
    const box = h('div', { class: 'col gap12' });
    items.forEach((it) => {
      const en = h('div', { class: 'small dim hide' }, it.en || '');
      const res = h('div', { class: 'small' });
      const bS = h('button', { class: 'opt' }, 'Sant ✓');
      const bU = h('button', { class: 'opt' }, 'Usant ✗');
      const pick = (val, b) => {
        if (bS.disabled) return;
        bS.disabled = bU.disabled = true;
        const good = val === it.answer;
        (it.answer ? bS : bU).classList.add('ok');
        if (!good) b.classList.add('bad');
        haptic(); n++; if (good) ok++;
        res.textContent = good ? 'Riktig!' : 'Feil – ' + (it.answer ? 'it is true' : 'it is false');
        res.style.color = good ? 'var(--ok)' : 'var(--bad)';
        en.classList.remove('hide');
        if (n === items.length) RENDER._finish(v, ok / n);
      };
      bS.onclick = () => pick(true, bS); bU.onclick = () => pick(false, bU);
      box.append(h('div', { class: 'card col gap12' },
        h('div', { class: 'row', style: { alignItems: 'flex-start' } }, tappable(it.no, { tag: 'b', cls: 'grow' }),
          h('button', { class: 'iconbtn sm', onclick: () => speak(it.no) }, icon('sound')),
          h('button', { class: 'iconbtn sm en-btn', onclick: () => en.classList.toggle('hide') }, 'EN')),
        en, h('div', { class: 'opts two' }, bS, bU), res));
    });
    v.append(box);
  },

  phrases(v, s) {
    const tb = toolbar(v, '.reader .sent');
    v.append(tb);
    const box = h('div', { class: 'card reader' });
    for (const p of s.items || []) box.append(lineRow(p, tb, { showWho: false }));
    v.append(box);
  },

  grammar(v, s) {
    for (const p of s.parts || []) {
      const c = h('div', { class: 'card col gap6 mt12' }, p.h ? h('h3', null, p.h) : null, p.body ? h('div', { class: 'md muted', html: md(p.body) }) : null);
      for (const e of p.examples || []) {
        c.append(h('div', { class: 'lesson-ex' },
          h('div', { class: 'grow' }, tappable(e.no, { tag: 'div', cls: 'no' }), e.en ? h('div', { class: 'en' }, e.en) : null),
          h('button', { class: 'iconbtn', style: { width: '34px', height: '34px' }, onclick: () => speak(e.no) }, icon('sound'))));
      }
      v.append(c);
    }
    if (s.body) v.append(h('div', { class: 'card md muted mt12', html: md(s.body) }));
    if (hasAI()) askBox(v, s.parts?.map((p) => p.h).join(', ') || s.title);
  },

  culture(v, s) {
    if (s.body) v.append(h('div', { class: 'card md culture', html: md(s.body) }));
    for (const p of s.parts || []) v.append(h('div', { class: 'card col gap6 mt12' }, p.h ? h('h3', null, p.h) : null, h('div', { class: 'md muted', html: md(p.body || '') })));
    if (s.examples?.length) {
      const box = h('div', { class: 'card reader mt12' });
      for (const e of s.examples) box.append(lineRow(e, null, { showWho: false }));
      v.append(box);
    }
    for (const l of s.lines || []) v.append(lineRow(l, null));
  },

  exercise(v, s) {
    v.append(h('div', { class: 'card col gap6' },
      h('div', { class: 'small', style: { color: 'var(--ac)', fontWeight: 650 } }, 'TASK'),
      h('div', null, s.instructions || ''),
      s.example ? h('div', { class: 'small muted' }, 'Example: ', h('span', { class: 'no-text' }, s.example.q || ''), s.example.a ? ' → ' + s.example.a : '') : null));
    if (s.body) v.append(h('div', { class: 'card md muted mt12', html: md(s.body) }));
    const items = s.items || [];
    let n = 0, ok = 0;
    const graded = items.filter((it) => !(s.free || !it.a)).length;
    const box = h('div', { class: 'col gap12 mt12' });
    items.forEach((it, k) => {
      const free = s.free || !it.a;
      box.append(answerBox({
        num: k + 1, prompt: it.q, expected: it.a, opts: it.opts, free, instructions: s.instructions,
        onResult: (good) => { if (free) return; n++; if (good) ok++; if (n === graded) RENDER._finish(v, ok / graded); },
      }));
    });
    if (!items.length && s.free) box.append(answerBox({ prompt: '', free: true, instructions: s.instructions }));
    v.append(box);
  },

  _finish(v, sc) {
    const id = location.hash.replace('#/sec/', '');
    markDone(decodeURIComponent(id), sc);
    const mark = v.querySelector('.head .pill.ok'); if (mark) mark.classList.remove('hide');
    if (sc >= 0.9) award('read1');
    toast(sc >= 0.9 ? `Perfekt! ${Math.round(sc * 100)}%` : sc >= 0.6 ? `Bra! ${Math.round(sc * 100)}%` : `${Math.round(sc * 100)}% – try again later`);
  },
};

// accept "a / b" alternatives, ignore case, punctuation and extra spaces
export function sameAnswer(input, expected) {
  const n = (x) => norm(String(x).replace(/[–—-]/g, ' ')).replace(/\s+/g, ' ').trim();
  const a = n(input);
  if (!a) return false;
  const alts = String(expected || '').split(/\s*(?:\/|;|\bor\b|\beller\b)\s*/).map(n).filter(Boolean);
  if (alts.includes(a) || n(expected) === a) return true;
  // tolerate one typo on longer answers
  return alts.some((x) => x.length >= 8 && lev(x, a) <= 1);
}
function lev(a, b) {
  const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

function answerBox({ num, prompt, who, expected, opts, free, instructions, onResult }) {
  const card = h('div', { class: 'card col gap12 answer' });
  const res = h('div', { class: 'col gap6' });
  let answered = false;
  const reveal = (good, given) => {
    if (!answered) { answered = true; onResult && onResult(good); }
    res.replaceChildren(
      h('div', { class: 'feedback-line ' + (good ? 'ok' : 'bad') }, good ? '✓ Riktig!' : '✗ Not quite'),
      expected ? h('div', { class: 'row' }, h('div', { class: 'grow' }, h('span', { class: 'small dim' }, 'Answer: '), tappable(expected, { tag: 'b' })), h('button', { class: 'iconbtn sm', onclick: () => speak(expected) }, icon('sound'))) : null,
      !good && hasAI() && given ? h('button', { class: 'btn sm ghost', onclick: async (e) => {
        const b = e.currentTarget; b.replaceWith(spinner());
        try {
          const r = await checkAnswer({ instructions, q: prompt, expected, answer: given });
          res.append(h('div', { class: 'small muted' }, r.ok ? '👍 AI: your answer is also fine. ' : '', r.why || '', r.better && r.better !== given ? h('div', { class: 'mt8' }, 'Better: ', h('b', null, r.better)) : null));
        } catch (err) { res.append(h('div', { class: 'small', style: { color: 'var(--bad)' } }, err.message)); }
        res.querySelector('.spinner')?.remove();
      } }, icon('spark'), 'Why? (AI)') : null);
    if (good) haptic();
    if (expected) speak(expected);
  };

  card.append(h('div', { class: 'row', style: { alignItems: 'flex-start' } },
    num ? h('span', { class: 'qnum' }, String(num)) : null,
    h('div', { class: 'grow' }, who ? h('div', { class: 'who' }, who) : null, prompt ? (who ? h('div', null, prompt) : tappable(prompt, { tag: 'div' })) : null)));

  if (opts?.length) {
    const box = h('div', { class: 'opts' });
    opts.forEach((o) => box.append(h('button', { class: 'opt', onclick: (e) => {
      if (answered) return;
      const good = sameAnswer(o, expected);
      box.querySelectorAll('.opt').forEach((b) => { b.disabled = true; if (sameAnswer(b.textContent, expected)) b.classList.add('ok'); });
      if (!good) e.currentTarget.classList.add('bad');
      reveal(good, o);
    } }, o)));
    card.append(box, res);
    return card;
  }

  const inp = h(free ? 'textarea' : 'input', { class: 'field', placeholder: free ? 'Skriv på norsk…' : 'Svar…', lang: 'nb', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', rows: free ? 3 : null });
  const check = async () => {
    const val = inp.value.trim();
    if (!val) return;
    if (free) {
      if (!hasAI()) { res.replaceChildren(h('div', { class: 'small muted' }, 'Saved. (Add a Gemini key to get AI feedback on free answers.)')); return; }
      res.replaceChildren(spinner());
      try {
        const r = await checkAnswer({ instructions, q: prompt, expected, answer: val });
        res.replaceChildren(h('div', { class: 'feedback-line ' + (r.ok ? 'ok' : 'bad') }, r.ok ? '✓ Good' : '✗ Some fixes'), r.better ? h('div', { class: 'row' }, tappable(r.better, { tag: 'b', cls: 'grow' }), h('button', { class: 'iconbtn sm', onclick: () => speak(r.better) }, icon('sound'))) : null, r.why ? h('div', { class: 'small muted' }, r.why) : null);
        addXp(2);
      } catch (e) { res.replaceChildren(h('div', { class: 'small', style: { color: 'var(--bad)' } }, e.message)); }
      return;
    }
    const good = sameAnswer(val, expected);
    inp.classList.toggle('ok', good); inp.classList.toggle('bad', !good);
    if (good) addXp(1);
    reveal(good, val);
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check(); } });
  card.append(inp,
    h('div', { class: 'row gap6' },
      h('button', { class: 'btn sm', onclick: check }, free ? (hasAI() ? 'Check with AI' : 'Save') : 'Check'),
      !free ? h('button', { class: 'btn sm ghost', onclick: () => reveal(false, '') }, 'Show answer') : null,
      specialKeys(inp)),
    res);
  return card;
}

function specialKeys(inp) {
  return h('div', { class: 'row gap4', style: { marginLeft: 'auto' } }, ...['æ', 'ø', 'å'].map((c) => h('button', { class: 'key', onmousedown: (e) => e.preventDefault(), onclick: () => {
    const p = inp.selectionStart ?? inp.value.length;
    inp.value = inp.value.slice(0, p) + c + inp.value.slice(inp.selectionEnd ?? p);
    inp.focus(); inp.setSelectionRange(p + 1, p + 1);
  } }, c)));
}

function askBox(v, topicText) {
  const qIn = h('input', { class: 'field', placeholder: 'Ask anything about this grammar…' });
  const out = h('div', { class: 'small muted md' });
  v.append(h('div', { class: 'card col gap12 mt12' }, h('b', null, 'Ask the teacher'), qIn,
    h('button', { class: 'btn sm ghost', onclick: async () => {
      if (!qIn.value.trim()) return;
      out.replaceChildren(spinner());
      try { out.innerHTML = md(await explain('Grammar topic: ' + topicText, qIn.value.trim())); } catch (e) { out.textContent = e.message; }
    } }, icon('spark'), 'Ask'), out));
}

// quick quiz from a word list: NO->EN choice, then EN->NO typing
function vocabQuiz(root, words, onDone) {
  const pool = words.filter((w) => w.no && w.en);
  if (pool.length < 3) return root.append(h('div', { class: 'small muted' }, 'Too few words for a quiz.'));
  const items = shuffleA(pool).slice(0, 10).map((w, k) => ({ w, kind: k % 2 ? 'type' : 'mc' }));
  let i = 0, ok = 0;
  const step = () => {
    if (i >= items.length) {
      const sc = ok / items.length;
      onDone(sc);
      root.replaceChildren(h('div', { class: 'card col gap6 center' }, h('div', { class: 'done-big' }, sc >= 0.8 ? '🎉' : '💪'), h('b', null, `${ok}/${items.length} right`), h('button', { class: 'btn ghost sm', onclick: () => { root.replaceChildren(); vocabQuiz(root, words, onDone); } }, 'Again')));
      return;
    }
    const { w, kind } = items[i];
    const head = h('div', { class: 'row between' }, h('span', { class: 'small dim' }, `${i + 1}/${items.length}`), h('span', { class: 'small dim' }, kind === 'mc' ? 'What does it mean?' : 'Write in Norwegian'));
    if (kind === 'mc') {
      const opts = shuffleA([w, ...shuffleA(pool.filter((x) => x !== w && x.en !== w.en)).slice(0, 3)]);
      const box = h('div', { class: 'opts' });
      opts.forEach((o) => box.append(h('button', { class: 'opt', onclick: (e) => {
        box.querySelectorAll('.opt').forEach((b, k) => { b.disabled = true; if (opts[k] === w) b.classList.add('ok'); });
        if (o === w) ok++; else e.currentTarget.classList.add('bad');
        setTimeout(() => { i++; step(); }, 900);
      } }, o.en)));
      root.replaceChildren(h('div', { class: 'card col gap12' }, head, h('div', { class: 'row between' }, h('div', { class: 'big' }, w.no), h('button', { class: 'speakbtn', onclick: () => speak(w.no) }, icon('sound'))), box));
      speak(w.no);
    } else {
      const inp = h('input', { class: 'field', placeholder: 'På norsk…', lang: 'nb', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' });
      const fb = h('div');
      const go = () => {
        const good = sameAnswer(inp.value, w.no);
        if (good) ok++;
        fb.replaceChildren(h('div', { class: 'feedback-line ' + (good ? 'ok' : 'bad') }, good ? '✓ ' + w.no : '✗ ' + w.no));
        speak(w.no);
        inp.disabled = true;
        setTimeout(() => { i++; step(); }, good ? 900 : 1800);
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      root.replaceChildren(h('div', { class: 'card col gap12' }, head, h('div', { class: 'big' }, w.en), inp, h('div', { class: 'row gap6' }, h('button', { class: 'btn sm', onclick: go }, 'Check'), specialKeys(inp)), fb));
      setTimeout(() => inp.focus(), 50);
    }
  };
  step();
}
function shuffleA(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
