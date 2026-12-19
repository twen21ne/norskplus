// Lesson engine: builds a mixed session and runs the exercises.
import { h, icon, shuffle, toast, haptic, header } from './ui.js';
import { D, disp, norm, word } from './data.js';
import { S, settings, card, introduce, grade, cardStage, newToday, addXp, award, checkTrophies, streak, save, today, logActivity } from './store.js';
import { speak, canListen, listen, canSpeak } from './speech.js';
import { tappable } from './tap.js';
import { pic } from './pics.js';

// ---------- building ----------
export function plan() {
  const now = Date.now();
  const st = S();
  const due = Object.entries(st.cards).filter(([id, c]) => c.r > 0 && c.d <= now && D.byId.has(id)).sort((a, b) => a[1].d - b[1].d).map(([id]) => id);
  const left = Math.max(0, settings().newPerDay - newToday());
  return { due, newLeft: left, newIds: pickNew(left) };
}

export function pickNew(n, topicId) {
  const st = S();
  const out = [];
  const add = (id) => { if (out.length < n && !out.includes(id) && D.byId.has(id) && !(st.cards[id] && st.cards[id].r > 0)) out.push(id); };
  if (!topicId) for (const id of st.queue || []) add(id);
  // introduced but not yet passed
  for (const [id, c] of Object.entries(st.cards)) if (c.r === 0 && (!topicId || word(id)?.t === topicId)) add(id);
  const pool = topicId ? (D.byTopic.get(topicId) || []).slice().sort((a, b) => a.lvl - b.lvl || a._i - b._i) : D.path;
  for (const w of pool) { if (out.length >= n) break; if (!st.cards[w.id]) add(w.id); }
  return out;
}

export function buildSession(opts = {}) {
  const st = S();
  const mode = opts.mode || 'daily';
  let reviews = [], news = [], forceType = null;
  const learned = Object.entries(st.cards).filter(([id, c]) => c.r > 0 && D.byId.has(id));
  if (mode === 'daily') {
    const p = plan();
    reviews = p.due.slice(0, 40);
    news = p.newIds.slice(0, opts.extraNew || p.newIds.length);
    if (opts.extraNew) news = pickNew(opts.extraNew);
    if (!reviews.length && !news.length) reviews = learned.sort((a, b) => a[1].s - b[1].s).slice(0, 10).map(([id]) => id);
  } else if (mode === 'topic') {
    const ids = new Set((D.byTopic.get(opts.topic) || []).map((w) => w.id));
    reviews = learned.filter(([id, c]) => ids.has(id) && c.d <= Date.now()).map(([id]) => id).slice(0, 12);
    news = pickNew(opts.newCount ?? 6, opts.topic);
    if (reviews.length + news.length < 6) reviews = reviews.concat(shuffle(learned.filter(([id]) => ids.has(id) && !reviews.includes(id)).map(([id]) => id)).slice(0, 8 - reviews.length - news.length));
  } else if (mode === 'review') {
    reviews = plan().due.slice(0, 30);
    if (!reviews.length) reviews = learned.sort((a, b) => a[1].s - b[1].s).slice(0, 15).map(([id]) => id);
  } else if (mode === 'hard') {
    reviews = learned.filter(([, c]) => c.l > 0).sort((a, b) => b[1].l - a[1].l).slice(0, 15).map(([id]) => id);
  } else if (mode === 'listen') {
    reviews = shuffle(learned.map(([id]) => id)).slice(0, 15); forceType = 'listen';
  } else if (mode === 'speak') {
    reviews = shuffle(learned.map(([id]) => id)).slice(0, 12); forceType = 'speak';
  } else if (mode === 'ids') {
    reviews = (opts.ids || []).filter((id) => st.cards[id] && st.cards[id].r > 0);
    news = (opts.ids || []).filter((id) => !(st.cards[id] && st.cards[id].r > 0));
  } else if (mode === 'practice') {
    return buildPractice(opts.ids || []);
  }
  const items = [];
  for (const id of shuffle(reviews)) items.push({ id, type: forceType || chooseType(id) });
  // interleave new words: intro, a quick check 3 items later, then active recall near the end
  let pos = Math.min(2, items.length);
  for (const id of news) {
    items.splice(pos, 0, { id, type: 'intro' });
    items.splice(Math.min(items.length, pos + 3), 0, { id, type: pickFrom(['mcEnNo', 'listen'], id) });
    pos += 2;
  }
  for (const id of news) items.push({ id, type: pickFrom(['type', 'clozeType', 'listenType'], id), late: true });
  if (news.length >= 4) items.splice(Math.floor(items.length / 2), 0, { id: news[0], type: 'match', ids: shuffle(news).slice(0, 6) });
  return { items, mode, newCount: news.length, topic: opts.topic };
}

/** Right after the cards: use every word at once (match round), then recall each one twice in new ways. */
export function buildPractice(ids) {
  ids = ids.filter((id) => word(id));
  const items = [];
  for (let k = 0; k < ids.length; k += 6) {
    const grp = ids.slice(k, k + 6);
    if (grp.length >= 3) items.push({ id: grp[0], type: 'match', ids: grp });
  }
  const a = shuffle(ids).map((id) => ({ id, type: pickFrom(['listenType', 'type', 'clozeChoice'], id) }));
  const b = shuffle(ids).map((id) => ({ id, type: pickFrom(['clozeType', 'build', 'type'], id) }));
  return { items: [...items, ...a, ...b], mode: 'practice', newCount: 0 };
}

function available(type, w) {
  if (!w) return false;
  if (type === 'listen' || type === 'listenType') return canSpeak();
  if (type === 'speak') return canListen() && settings().speaking;
  if (type === 'clozeChoice' || type === 'clozeType') return !!(w.ex && w.cloze && w.ex.includes(w.cloze));
  if (type === 'build') { const n = (w.ex || '').split(/\s+/).length; return n >= 3 && n <= 10; }
  if (type === 'type') return w.w.length <= 28;
  return true;
}
function pickFrom(list, id) {
  const w = word(id);
  const ok = list.filter((t) => available(t, w));
  return ok.length ? ok[Math.floor(Math.random() * ok.length)] : 'mcNoEn';
}
// Harder by design: recall (typing, dictation, gap-fill) as soon as possible; choices only for brand-new words.
function chooseType(id) {
  const s = cardStage(id);
  if (s <= 0) return pickFrom(['mcEnNo', 'listen', 'clozeChoice'], id);
  if (s === 1) return pickFrom(['type', 'listenType', 'clozeChoice', 'clozeType', 'mcEnNo'], id);
  if (s === 2) return pickFrom(['type', 'clozeType', 'listenType', 'build', 'type'], id);
  return pickFrom(['type', 'clozeType', 'listenType', 'build', 'speak'], id);
}
const easier = { type: 'mcEnNo', clozeType: 'clozeChoice', build: 'clozeChoice', speak: 'mcNoEn', listen: 'mcNoEn', listenType: 'listen', mcEnNo: 'mcNoEn', clozeChoice: 'mcEnNo', mcNoEn: 'mcNoEn', match: 'mcEnNo' };

function distractors(w, key, n = 3) {
  const val = (x) => (key === 'en' ? x.en : key === 'cloze' ? x.cloze : disp(x));
  const mine = val(w);
  const seen = new Set([norm(mine)]);
  const same = (x) => x.id !== w.id && val(x) && !seen.has(norm(val(x))) && norm(x.en) !== norm(w.en);
  const pools = [
    D.words.filter((x) => x.t === w.t && x.pos === w.pos),
    D.words.filter((x) => x.pos === w.pos),
    D.words.filter((x) => x.t === w.t),
    D.words,
  ];
  const out = [];
  for (const p of pools) {
    for (const x of shuffle(p)) {
      if (out.length >= n) break;
      if (same(x)) { out.push(val(x)); seen.add(norm(val(x))); }
    }
    if (out.length >= n) break;
  }
  return out;
}

// ---------- answer checking ----------
function lev(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 9;
  const d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
function accepted(w) {
  const base = [w.w, disp(w)];
  if (w.art) base.push(w.art + ' ' + w.w, (w.art === 'ei' ? 'en ' : '') + w.w);
  return [...new Set(base.map((x) => norm(x)).filter(Boolean))];
}
export function check(input, answers) {
  const a = norm(input).replace(/^(en|ei|et)\s+/, (m) => m); // keep article if typed
  const opts = answers.map(norm);
  if (opts.includes(a)) return 'ok';
  const stripped = a.replace(/^(en|ei|et|å)\s+/, '');
  if (opts.some((o) => o.replace(/^(en|ei|et|å)\s+/, '') === stripped)) return 'ok';
  const fold = (s) => s.replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'aa');
  for (const o of opts) {
    const o2 = o.replace(/^(en|ei|et|å)\s+/, '');
    if (fold(o2) === fold(stripped) || fold(o2).replace(/aa/g, 'a') === fold(stripped).replace(/aa/g, 'a')) return 'typo';
    if (o2.length >= 4 && lev(o2, stripped) <= 1) return 'typo';
    if (o2.length >= 8 && lev(o2, stripped) <= 2) return 'typo';
  }
  return 'bad';
}

const SESS_TITLE = { daily: 'Daily lesson', practice: 'Practice', topic: 'Topic lesson', review: 'Review', hard: 'Hard words', listen: 'Listening', speak: 'Speaking', ids: 'Practice' };
const LV = ['', 'A1-A2', 'B1', 'B2'];
/** "A1-A2", "A1-A2 to B1" ... the level range of a set of words */
export function levelSpan(ids) {
  const ls = ids.map((id) => word(id)?.lvl || 1);
  if (!ls.length) return '';
  const lo = Math.min(...ls), hi = Math.max(...ls);
  return lo === hi ? LV[lo] : LV[lo] + ' to ' + LV[hi];
}

// ---------- running ----------
export function runSession(root, sess, { onExit }) {
  const total = () => sess.items.length;
  let i = 0, correct = 0, answered = 0, learnedNew = 0;
  const t0 = Date.now();
  const retried = new Set();
  const misses = {};
  let logged = false;
  const log = (part) => {
    if (logged || (part && answered < 3)) return;
    logged = true;
    const ids = [...new Set(sess.items.flatMap((x) => x.ids || [x.id]).filter((id) => word(id)))];
    logActivity({
      kind: sess.mode, title: SESS_TITLE[sess.mode] || 'Lesson', topic: sess.topic || undefined,
      n: ids.length, nw: learnedNew, ph: ids.filter((id) => word(id).pos === 'phrase').length,
      lvl: levelSpan(ids), acc: answered ? Math.round((correct / answered) * 100) : null,
      q: answered, min: Math.max(1, Math.round((Date.now() - t0) / 60000)), part: part || undefined,
    });
  };
  const top = h('div', { class: 'sess-top' },
    h('button', { class: 'back', onclick: () => { log(true); onExit(); } }, icon('close')),
    h('div', { class: 'bar' }, h('i', { style: { width: '0%' } })));
  const stage = h('div');
  root.replaceChildren(top, stage);
  const setBar = () => { top.querySelector('.bar i').style.width = (i / Math.max(1, total())) * 100 + '%'; };

  if (!sess.items.length) {
    stage.replaceChildren(h('div', { class: 'empty col' }, h('div', { class: 'done-big' }, '✓'), h('h2', null, 'Nothing to practice here yet'), h('p', null, 'Learn some new words first.'), h('button', { class: 'btn mt16', onclick: onExit }, 'Back')));
    return;
  }

  const next = async () => {
    setBar();
    if (i >= total()) return finish();
    const it = sess.items[i];
    const w = word(it.id);
    if (!w) { i++; return next(); }
    const res = await EX[it.type](stage, w, it);
    if (it.type === 'match') {
      // res = { ok: [ids], bad: [ids] }
      for (const id of res.bad) { retried.add(id); misses[id] = (misses[id] || 0) + 1; if (misses[id] <= 2) sess.items.splice(Math.min(sess.items.length, i + 2), 0, { id, type: 'mcEnNo', retry: true }); }
      answered += res.ok.length + res.bad.length; correct += res.ok.length;
      addXp(res.ok.length);
    } else if (it.type === 'intro') {
      if (res === 'known') {
        // remove the follow-up check, mark as known
        const j = sess.items.findIndex((x, k) => k > i && x.id === it.id);
        if (j > 0) sess.items.splice(j, 1);
        grade(it.id, 3);
        learnedNew++;
      }
    } else {
      answered++;
      const c = card(it.id);
      const firstTime = !retried.has(it.id);
      if (res === 'ok' || res === 'typo') {
        correct++;
        if (firstTime || (c && c.r === 0)) {
          const wasNew = !c || c.r === 0;
          grade(it.id, res === 'typo' || !firstTime ? 1 : 2);
          if (wasNew) learnedNew++;
        }
        addXp(wasRetry(it) ? 1 : 2);
      } else if (res === 'skip') {
        answered--;
      } else {
        if (firstTime) grade(it.id, 0);
        retried.add(it.id);
        misses[it.id] = (misses[it.id] || 0) + 1;
        if (misses[it.id] <= 2) sess.items.splice(Math.min(sess.items.length, i + 3), 0, { id: it.id, type: easier[it.type] || 'mcNoEn', retry: true });
        addXp(0);
      }
    }
    i++;
    next();
  };
  const wasRetry = (it) => !!it.retry;

  const finish = () => {
    const mins = Math.max(1, Math.round((Date.now() - t0) / 60000));
    award('first');
    const got = checkTrophies();
    const acc = answered ? Math.round((correct / answered) * 100) : 100;
    top.classList.add('hide');
    log(false);
    const d = today();
    stage.replaceChildren(h('div', { class: 'col gap16', style: { paddingTop: '40px' } },
      h('div', { class: 'done-big' }, acc >= 90 ? '🎉' : acc >= 70 ? '💪' : '🌱'),
      h('h1', { class: 'center' }, acc >= 90 ? 'Bra jobba!' : acc >= 70 ? 'Godt jobba!' : 'Fint, du lærer!'),
      h('p', { class: 'center muted' }, acc >= 90 ? 'Great work!' : acc >= 70 ? 'Good job!' : 'Mistakes are how memory grows.'),
      h('div', { class: 'stats3 mt16' },
        h('div', { class: 'card stat' }, h('b', null, String(learnedNew)), h('span', null, 'new words')),
        h('div', { class: 'card stat' }, h('b', null, acc + '%'), h('span', null, 'accuracy')),
        h('div', { class: 'card stat' }, h('b', null, String(streak())), h('span', null, 'day streak'))),
      h('div', { class: 'small muted center' }, `${Math.round(d.sec / 60)} min today · ${mins} min this lesson`),
      got.length ? h('div', { class: 'card col gap6' }, ...got.map((t) => h('div', { class: 'row' }, h('span', { style: { fontSize: '24px' } }, t.em), h('div', null, h('b', null, 'Trophy: ' + t.t), h('div', { class: 'small muted' }, t.d))))) : null,
      h('div', { class: 'col mt16' },
        h('button', { class: 'btn', onclick: onExit }, 'Done'),
        sess.mode === 'daily' ? h('button', { class: 'btn ghost', onclick: () => { const s2 = buildSession({ mode: 'daily', extraNew: 5 }); runSession(root, s2, { onExit }); } }, '+5 more new words') : null)));
    save(true);
  };
  next();
}

// ---------- exercise views ----------
function frame(stage, label, ...content) {
  const el = h('div', { class: 'ex' }, h('div', { class: 'prompt-label' }, label), ...content);
  stage.replaceChildren(el);
  window.scrollTo(0, 0);
  return el;
}
function sayBtn(text, lg) { return h('button', { class: 'speakbtn' + (lg ? ' lg' : ''), onclick: () => speak(text) }, icon('sound')); }
function auto(text) { if (settings().autoplay) setTimeout(() => speak(text), 150); }

function feedback(ok, w, extra) {
  return h('div', { class: 'feedback ' + (ok ? 'ok' : 'bad') },
    pic(w, 'pic fb-pic'),
    h('b', null, ok === 'typo' ? 'Almost! Watch the spelling' : ok ? pickPraise() : 'Not quite'),
    h('div', { class: 'tx' }, h('b', null, disp(w)), ' — ', w.en),
    extra ? h('div', { class: 'tx small' }, extra) : null);
}
const PRAISE = ['Riktig!', 'Bra!', 'Supert!', 'Flott!', 'Helt riktig!', 'Kjempebra!'];
const pickPraise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];

function continueBtn(resolve, val, foot) {
  const b = h('button', { class: 'btn', onclick: () => resolve(val) }, 'Continue');
  foot.replaceChildren(b);
  setTimeout(() => b.focus(), 50);
  return b;
}

const EX = {
  intro(stage, w) {
    return new Promise((resolve) => {
      introduce(w.id);
      const foot = h('div', { class: 'exfoot' },
        h('button', { class: 'btn', onclick: () => resolve('ok') }, 'Got it'),
        h('button', { class: 'btn line', onclick: () => resolve('known') }, 'I already know this'));
      frame(stage, 'New word',
        h('div', { class: 'intro-card' },
          pic(w, 'pic intro-pic'),
          h('div', { class: 'row between' }, h('div', { class: 'big' }, disp(w)), sayBtn(disp(w))),
          h('div', { style: { fontSize: '20px' } }, w.en),
          w.forms ? h('div', { class: 'forms' }, formsLabel(w)) : null,
          w.ex ? h('div', { class: 'exsent col gap6' },
            h('div', { class: 'row between' }, tappable(w.ex, { cls: 'grow' }), h('button', { class: 'iconbtn', onclick: () => speak(w.ex) }, icon('sound'))),
            w.exEn ? h('div', { class: 'small dim' }, w.exEn) : null) : null,
          genderTip(w)),
        foot);
      auto(disp(w));
    });
  },

  mcNoEn(stage, w) { return mc(stage, w, 'no'); },
  mcEnNo(stage, w) { return mc(stage, w, 'en'); },

  listen(stage, w) {
    return new Promise((resolve) => {
      const opts = shuffle([disp(w), ...distractors(w, 'disp')]);
      const foot = h('div', { class: 'exfoot' }, h('button', { class: 'btn line', onclick: () => resolve('skip') }, "Can't listen now"));
      const list = h('div', { class: 'opts' });
      opts.forEach((o, k) => list.appendChild(h('button', { class: 'opt', onclick: (e) => {
        const ok = o === disp(w);
        lockOpts(list, disp(w), e.currentTarget, ok);
        foot.before(feedback(ok, w));
        continueBtn(resolve, ok ? 'ok' : 'bad', foot);
      } }, h('span', { class: 'k' }, k + 1), o)));
      frame(stage, 'What do you hear?',
        h('div', { class: 'row', style: { justifyContent: 'center', padding: '16px 0' } }, sayBtn(disp(w), true),
          h('button', { class: 'iconbtn', title: 'slow', onclick: () => speak(disp(w), { rate: 0.6 }) }, '🐢')),
        list, foot);
      setTimeout(() => speak(disp(w)), 200);
    });
  },

  type(stage, w) {
    return new Promise((resolve) => {
      const inp = h('input', { class: 'input', placeholder: 'Type in Norwegian', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', lang: 'nb' });
      const foot = h('div', { class: 'exfoot' });
      let done = false;
      const submit = (giveUp) => {
        if (done) return;
        if (!giveUp && !inp.value.trim()) return;
        done = true;
        const r = giveUp ? 'bad' : check(inp.value, accepted(w));
        inp.classList.add(r === 'bad' ? 'bad' : 'ok');
        inp.disabled = true;
        speak(disp(w));
        foot.before(feedback(r === 'bad' ? false : r === 'typo' ? 'typo' : true, w, r === 'bad' && !giveUp ? 'You wrote: ' + inp.value : null));
        continueBtn(resolve, r, foot);
        haptic();
      };
      foot.append(h('button', { class: 'btn', onclick: () => submit(false) }, 'Check'), h('button', { class: 'btn line', onclick: () => submit(true) }, "I don't know"));
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!done) submit(false); else foot.querySelector('.btn')?.click(); } });
      frame(stage, 'Write in Norwegian',
        h('div', { class: 'prompt' }, w.en),
        w.pos === 'noun' ? h('div', { class: 'small dim' }, 'Noun — you can include en / ei / et') : w.pos === 'verb' ? h('div', { class: 'small dim' }, 'Verb — infinitive') : null,
        inp, specialKeys(inp), foot);
      setTimeout(() => inp.focus(), 80);
    });
  },

  // Dictation: hear the word, type it.
  listenType(stage, w) {
    return new Promise((resolve) => {
      const inp = h('input', { class: 'input', placeholder: 'Type what you hear', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', lang: 'nb' });
      const foot = h('div', { class: 'exfoot' });
      let done = false;
      const submit = (giveUp) => {
        if (done || (!giveUp && !inp.value.trim())) return;
        done = true;
        const r = giveUp ? 'bad' : check(inp.value, accepted(w));
        inp.classList.add(r === 'bad' ? 'bad' : 'ok');
        inp.disabled = true;
        foot.before(feedback(r === 'bad' ? false : r === 'typo' ? 'typo' : true, w, r === 'bad' && !giveUp ? 'You wrote: ' + inp.value : null));
        continueBtn(resolve, r, foot);
        haptic();
      };
      foot.append(h('button', { class: 'btn', onclick: () => submit(false) }, 'Check'), h('button', { class: 'btn line', onclick: () => resolve('skip') }, "Can't listen now"));
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!done) submit(false); else foot.querySelector('.btn')?.click(); } });
      frame(stage, 'Write what you hear',
        h('div', { class: 'row', style: { justifyContent: 'center', padding: '12px 0' } }, sayBtn(disp(w), true),
          h('button', { class: 'iconbtn', title: 'slow', onclick: () => speak(disp(w), { rate: 0.6 }) }, '🐢')),
        inp, specialKeys(inp), foot);
      setTimeout(() => { speak(disp(w)); inp.focus(); }, 200);
    });
  },

  // Match pairs against the clock: Norwegian <-> English. Resolves { ok, bad } (ids).
  match(stage, w, it) {
    return new Promise((resolve) => {
      const ws = (it.ids || [w.id]).map(word).filter(Boolean);
      const bad = new Set();
      let left = ws.length, sel = null;
      const t0 = Date.now();
      const clock = h('div', { class: 'small dim center' }, '0 s');
      const tick = setInterval(() => { if (Date.now() - t0 > 1500 && !clock.isConnected) return clearInterval(tick); clock.textContent = Math.round((Date.now() - t0) / 1000) + ' s'; }, 500);
      const colA = h('div', { class: 'col gap8' }), colB = h('div', { class: 'col gap8' });
      const btn = (txt, key, side) => {
        const b = h('button', { class: 'opt match', 'data-k': key, onclick: () => {
          if (b.disabled) return;
          if (side === 'no') speak(txt);
          if (!sel || sel.side === side) { if (sel) sel.b.classList.remove('sel'); sel = { b, key, side }; b.classList.add('sel'); return; }
          if (sel.key === key) {
            for (const x of [b, sel.b]) { x.classList.remove('sel'); x.classList.add('ok'); x.disabled = true; }
            sel = null; left--;
            haptic();
            if (!left) {
              clearInterval(tick);
              const secs = Math.round((Date.now() - t0) / 1000);
              foot.before(h('div', { class: 'feedback ok' }, h('b', null, `${pickPraise()} ${secs} s`), bad.size ? h('div', { class: 'tx small' }, 'Mixed up: ' + [...bad].map((id) => disp(word(id))).join(', ')) : null));
              continueBtn(resolve, { ok: ws.filter((x) => !bad.has(x.id)).map((x) => x.id), bad: [...bad] }, foot);
            }
          } else {
            bad.add(key); bad.add(sel.key);
            for (const x of [b, sel.b]) { x.classList.add('bad'); setTimeout(() => x.classList.remove('bad', 'sel'), 450); }
            sel = null;
            haptic();
          }
        } }, txt);
        return b;
      };
      for (const x of shuffle(ws.slice())) colA.append(btn(disp(x), x.id, 'no'));
      for (const x of shuffle(ws.slice())) colB.append(btn(x.en, x.id, 'en'));
      const foot = h('div', { class: 'exfoot' });
      frame(stage, 'Match the pairs, fast', clock, h('div', { class: 'grid2 match-grid' }, colA, colB), foot);
    });
  },

  clozeChoice(stage, w) { return cloze(stage, w, false); },
  clozeType(stage, w) { return cloze(stage, w, true); },

  build(stage, w) {
    return new Promise((resolve) => {
      const target = w.ex.replace(/[.!?]+$/, '');
      const toks = target.split(/\s+/);
      const ans = h('div', { class: 'tiles answer' });
      const bank = h('div', { class: 'tiles' });
      const picked = [];
      const foot = h('div', { class: 'exfoot' });
      const render = () => {
        ans.replaceChildren(...picked.map((p, k) => h('button', { class: 'tile-w', onclick: () => { p.btn.classList.remove('used'); picked.splice(k, 1); render(); } }, p.t)));
      };
      shuffle(toks.map((t, k) => ({ t, k }))).forEach((o) => {
        const b = h('button', { class: 'tile-w', onclick: () => { if (b.classList.contains('used')) return; b.classList.add('used'); picked.push({ t: o.t, btn: b }); render(); speak(o.t.replace(/[^\p{L}\p{N}'-]/gu, '').toLowerCase(), { rate: 1 }); } }, o.t);
        bank.appendChild(b);
      });
      const chk = h('button', { class: 'btn', onclick: () => {
        const got = picked.map((p) => p.t).join(' ');
        const ok = norm(got) === norm(target);
        foot.before(h('div', { class: 'feedback ' + (ok ? 'ok' : 'bad') }, h('b', null, ok ? pickPraise() : 'Correct order:'), h('div', { class: 'tx' }, w.ex)));
        speak(w.ex);
        continueBtn(resolve, ok ? 'ok' : 'bad', foot);
      } }, 'Check');
      foot.append(chk, h('button', { class: 'btn line', onclick: () => { picked.length = 0; bank.querySelectorAll('.used').forEach((x) => x.classList.remove('used')); render(); } }, 'Reset'));
      frame(stage, 'Build the sentence', h('div', { class: 'prompt md' }, w.exEn || w.en), ans, bank, foot);
    });
  },

  speak(stage, w) {
    return new Promise((resolve) => {
      const out = h('div', { class: 'center muted', style: { minHeight: '28px' } }, 'Tap the mic and say it');
      const foot = h('div', { class: 'exfoot' }, h('button', { class: 'btn line', onclick: () => resolve('skip') }, "Can't speak now"));
      let rec = null;
      const mic = h('button', { class: 'speakbtn lg', onclick: () => {
        if (rec) { rec.stop(); return; }
        mic.classList.add('rec');
        let final = '';
        rec = listen({
          onResult: (t, fin, alts) => { out.textContent = t; if (fin) final = [t, ...(alts || [])].join(' | '); },
          onError: (e) => { out.textContent = 'Mic error: ' + (e.error || e.message || 'unavailable'); },
          onEnd: () => {
            mic.classList.remove('rec'); rec = null;
            const heard = final || out.textContent;
            const forms = accepted(w).map((x) => x.replace(/^(en|ei|et|å)\s+/, ''));
            const parts = heard.split('|').map((s) => norm(s));
            const ok = parts.some((p) => forms.some((f) => p.includes(f) || lev(p.replace(/^(en|ei|et|å)\s+/, ''), f) <= Math.max(1, Math.floor(f.length / 5))));
            if (!heard || heard.startsWith('Tap') || heard.startsWith('Mic')) return;
            foot.before(h('div', { class: 'feedback ' + (ok ? 'ok' : 'bad') }, h('b', null, ok ? pickPraise() + ' Good pronunciation' : 'I heard: ' + heard.split('|')[0]), !ok ? h('div', { class: 'tx small' }, 'Listen and try again, or continue.') : null));
            foot.replaceChildren(
              h('button', { class: 'btn', onclick: () => resolve(ok ? 'ok' : 'skip') }, 'Continue'),
              !ok ? h('button', { class: 'btn line', onclick: () => speak(disp(w), { rate: 0.7 }) }, 'Hear it slowly') : null);
          },
        });
      } }, icon('mic'));
      frame(stage, 'Say it out loud',
        h('div', { class: 'row between' }, h('div', { class: 'prompt' }, disp(w)), sayBtn(disp(w))),
        h('div', { class: 'sub' }, w.en),
        h('div', { class: 'row', style: { justifyContent: 'center', padding: '24px 0 8px' } }, mic), out, foot);
    });
  },
};

function formsLabel(w) {
  if (!w.forms) return '';
  if (w.pos === 'noun') {
    const f = w.forms.split(',').map((x) => x.trim());
    const ok = (x) => x && x !== '–' && x !== '-';
    const pl = f.slice(1).filter(ok).join(', ');
    return [ok(f[0]) ? 'the: ' + f[0] : '', pl ? 'plural: ' + pl : ''].filter(Boolean).join(' · ');
  }
  if (w.pos === 'verb') return 'present / past / perfect: ' + w.forms;
  return w.forms;
}
function genderTip(w) {
  if (w.pos !== 'noun' || !w.art) return null;
  const t = { en: 'en-word (masculine) · the = -en', ei: 'ei-word (feminine) · the = -a (you can also use en)', et: 'et-word (neuter) · the = -et' }[w.art];
  return h('div', { class: 'tiny dim' }, t);
}

function mc(stage, w, dir) {
  return new Promise((resolve) => {
    const right = dir === 'no' ? w.en : disp(w);
    const opts = shuffle([right, ...distractors(w, dir === 'no' ? 'en' : 'disp')]);
    const foot = h('div', { class: 'exfoot' });
    const list = h('div', { class: 'opts' });
    opts.forEach((o, k) => list.appendChild(h('button', { class: 'opt', onclick: (e) => {
      const ok = o === right;
      lockOpts(list, right, e.currentTarget, ok);
      if (dir === 'en' || !settings().autoplay) speak(disp(w));
      foot.before(feedback(ok, w));
      continueBtn(resolve, ok ? 'ok' : 'bad', foot);
    } }, h('span', { class: 'k' }, k + 1), o)));
    frame(stage, dir === 'no' ? 'What does it mean?' : 'Choose the Norwegian',
      dir === 'no' ? h('div', { class: 'row between' }, h('div', { class: 'prompt' }, disp(w)), sayBtn(disp(w))) : h('div', { class: 'prompt' }, w.en),
      list, foot);
    if (dir === 'no') auto(disp(w));
  });
}

function lockOpts(list, right, btn, ok) {
  haptic();
  list.querySelectorAll('.opt').forEach((b) => {
    b.disabled = true;
    if (b.textContent.slice(1) === right || b.lastChild.textContent === right) b.classList.add('ok');
  });
  if (!ok) btn.classList.add('bad');
}

function cloze(stage, w, typed) {
  return new Promise((resolve) => {
    const [pre, ...rest] = w.ex.split(w.cloze);
    const post = rest.join(w.cloze);
    const blank = h('span', { class: 'blank' }, '    ');
    const sent = h('div', { class: 'prompt md' }, pre, blank, post);
    const foot = h('div', { class: 'exfoot' });
    const reveal = (ok) => {
      blank.textContent = w.cloze;
      blank.style.color = ok ? 'var(--ok)' : 'var(--bad)';
      speak(w.ex);
    };
    if (!typed) {
      const opts = shuffle([w.cloze, ...distractors(w, 'cloze')]);
      const list = h('div', { class: 'opts' });
      opts.forEach((o, k) => list.appendChild(h('button', { class: 'opt', onclick: (e) => {
        const ok = o === w.cloze;
        lockOpts(list, w.cloze, e.currentTarget, ok);
        reveal(ok);
        foot.before(feedback(ok, w));
        continueBtn(resolve, ok ? 'ok' : 'bad', foot);
      } }, h('span', { class: 'k' }, k + 1), o)));
      frame(stage, 'Fill in the blank', sent, w.exEn ? h('div', { class: 'sub' }, w.exEn) : null, list, foot);
    } else {
      const inp = h('input', { class: 'input', placeholder: 'Missing word', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', lang: 'nb' });
      let done = false;
      const submit = (giveUp) => {
        if (done || (!giveUp && !inp.value.trim())) return;
        done = true;
        const r = giveUp ? 'bad' : check(inp.value, [w.cloze]);
        inp.classList.add(r === 'bad' ? 'bad' : 'ok'); inp.disabled = true;
        reveal(r !== 'bad');
        foot.before(feedback(r === 'bad' ? false : r === 'typo' ? 'typo' : true, w));
        continueBtn(resolve, r, foot);
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!done) submit(false); else foot.querySelector('.btn')?.click(); } });
      foot.append(h('button', { class: 'btn', onclick: () => submit(false) }, 'Check'), h('button', { class: 'btn line', onclick: () => submit(true) }, "I don't know"));
      frame(stage, 'Type the missing word', sent, w.exEn ? h('div', { class: 'sub' }, w.exEn) : null,
        h('div', { class: 'small dim' }, 'Hint: ' + w.en + (w.cloze !== w.w ? ' (form of ' + w.w + ')' : '')), inp, specialKeys(inp), foot);
      setTimeout(() => inp.focus(), 80);
    }
  });
}

function specialKeys(inp) {
  return h('div', { class: 'special' }, ...['æ', 'ø', 'å'].map((ch) => h('button', { onmousedown: (e) => e.preventDefault(), onclick: () => {
    const s = inp.selectionStart ?? inp.value.length;
    inp.value = inp.value.slice(0, s) + ch + inp.value.slice(inp.selectionEnd ?? s);
    inp.focus(); inp.setSelectionRange(s + 1, s + 1);
  } }, ch)));
}

// Standalone mini quiz runner used by grammar lessons.
export { pickPraise, frame, continueBtn };
export function runQuiz(root, quiz, { onDone, title }) {
  let i = 0, score = 0;
  const top = h('div', { class: 'sess-top' }, h('button', { class: 'back', onclick: () => onDone(null) }, icon('close')), h('div', { class: 'bar' }, h('i', { style: { width: '0%' } })));
  const stage = h('div');
  root.replaceChildren(top, stage);
  const step = () => {
    top.querySelector('.bar i').style.width = (i / quiz.length) * 100 + '%';
    if (i >= quiz.length) {
      const pct = score / quiz.length;
      stage.replaceChildren(h('div', { class: 'col gap16', style: { paddingTop: '40px' } },
        h('div', { class: 'done-big' }, pct >= 0.8 ? '🎉' : pct >= 0.6 ? '💪' : '🌱'),
        h('h1', { class: 'center' }, `${score} / ${quiz.length}`),
        h('p', { class: 'center muted' }, pct >= 0.6 ? 'Lesson passed. Bra!' : 'Read the lesson once more and try again.'),
        h('button', { class: 'btn mt16', onclick: () => onDone(pct) }, 'Done')));
      return;
    }
    const q = quiz[i];
    const foot = h('div', { class: 'exfoot' });
    const done = (ok, extra) => {
      if (ok) score++;
      addXp(ok ? 2 : 0);
      foot.before(h('div', { class: 'feedback ' + (ok ? 'ok' : 'bad') }, h('b', null, ok ? pickPraise() : 'Not quite'), extra ? h('div', { class: 'tx' }, extra) : null, q.explain ? h('div', { class: 'tx small' }, q.explain) : null));
      foot.replaceChildren(h('button', { class: 'btn', onclick: () => { i++; step(); } }, 'Continue'));
    };
    if (q.type === 'mc') {
      const list = h('div', { class: 'opts' });
      q.options.forEach((o, k) => list.appendChild(h('button', { class: 'opt', onclick: (e) => {
        const ok = k === q.answer;
        list.querySelectorAll('.opt').forEach((b, kk) => { b.disabled = true; if (kk === q.answer) b.classList.add('ok'); });
        if (!ok) e.currentTarget.classList.add('bad');
        done(ok);
      } }, h('span', { class: 'k' }, k + 1), o)));
      stage.replaceChildren(h('div', { class: 'ex' }, h('div', { class: 'prompt-label' }, title || 'Quiz'), h('div', { class: 'prompt md' }, q.q), list, foot));
    } else if (q.type === 'fill') {
      const inp = h('input', { class: 'input', placeholder: 'Answer', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', lang: 'nb' });
      let fin = false;
      const sub = () => {
        if (fin || !inp.value.trim()) return; fin = true;
        const r = check(inp.value, [q.answer, ...(q.alts || [])]);
        inp.classList.add(r === 'bad' ? 'bad' : 'ok'); inp.disabled = true;
        done(r !== 'bad', 'Answer: ' + q.answer + (q.en ? ' — ' + q.en : ''));
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!fin) sub(); else foot.querySelector('.btn')?.click(); } });
      foot.append(h('button', { class: 'btn', onclick: sub }, 'Check'));
      stage.replaceChildren(h('div', { class: 'ex' }, h('div', { class: 'prompt-label' }, title || 'Fill in'), h('div', { class: 'prompt md' }, q.q), inp, specialKeys(inp), foot));
      setTimeout(() => inp.focus(), 80);
    } else if (q.type === 'order') {
      const fake = { ex: q.no, exEn: q.en, en: q.en, w: q.no, id: 'quiz' };
      const holder = h('div');
      stage.replaceChildren(holder);
      EX.build(holder, fake).then((r) => { if (r === 'ok') score++; addXp(r === 'ok' ? 2 : 0); i++; step(); });
    } else { i++; step(); }
  };
  step();
}

export { EX };
