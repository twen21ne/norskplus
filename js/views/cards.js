// Cards: swipe through words (Norwegian first, tap to flip: English + picture + example),
// then practice the same words right away.
//   swipe down = I know it · swipe up = again (comes back in this round) · swipe left = almost
import { h, icon, header, haptic, shuffle, sheet, closeSheet } from '../ui.js';
import { D, TOPICS, topic, disp, word } from '../data.js';
import { S, settings, card, introduce, grade, save, counts, addXp, today, logActivity } from '../store.js';
import { plan, buildSession, runSession, levelSpan } from '../session.js';
import { speak } from '../speech.js';
import { tappable } from '../tap.js';
import { pic } from '../pics.js';

const LEVELS = [['all', 'All levels'], ['1', 'A1-A2'], ['2', 'B1'], ['3', 'B2']];
const SIZES = [10, 20, 30, 50];

export function cards(v) {
  const st = S();
  const c = counts();
  const opt = st.cardOpts || (st.cardOpts = { lvl: 'all', topic: '', size: 20 });
  const due = plan().due.length;
  const fresh = D.words.filter((w) => !st.cards[w.id]).length;
  v.append(header('Cards', { sub: `${c.learned} words learned · ${fresh} new to discover` }));

  const lvlChips = h('div', { class: 'chips' });
  const sizeChips = h('div', { class: 'chips' });
  const topicBtn = h('button', { class: 'btn line sm', onclick: pickTopic }, icon('layers'), opt.topic ? topic(opt.topic).em + ' ' + topic(opt.topic).name : 'Any topic');
  const draw = () => {
    lvlChips.replaceChildren(...LEVELS.map(([k, l]) => h('button', { class: 'chip' + (opt.lvl === k ? ' on' : ''), onclick: () => { opt.lvl = k; save(); draw(); } }, l)));
    sizeChips.replaceChildren(...SIZES.map((n) => h('button', { class: 'chip' + (opt.size === n ? ' on' : ''), onclick: () => { opt.size = n; save(); draw(); } }, n + ' cards')));
  };
  draw();

  v.append(
    h('div', { class: 'hero col gap12' },
      h('b', null, 'New words'),
      h('div', { class: 'small muted' }, 'Most useful words first. Tap a card to see the meaning and picture.'),
      lvlChips, sizeChips, h('div', { class: 'row gap8' }, topicBtn),
      h('a', { class: 'btn', href: '#/deck?src=new' }, icon('bolt'), 'Start ' + opt.size + ' new cards')),
    h('div', { class: 'grid2 mt16' },
      h('a', { class: 'tile', href: due ? '#/deck?src=due' : '#/deck?src=weak' }, h('div', { class: 'ic' }, icon('repeat')), h('b', null, 'Review'), h('div', { class: 'small muted' }, due ? `${due} due now` : 'Weakest words')),
      h('a', { class: 'tile', href: '#/deck?src=hard' }, h('div', { class: 'ic' }, icon('bolt')), h('b', null, 'Hard words'), h('div', { class: 'small muted' }, 'Ones you keep missing'))),
    h('div', { class: 'card col gap8 mt16 small muted' },
      h('b', { style: { color: 'var(--tx)' } }, 'How to swipe'),
      h('div', null, '👉 Tap: flip the card'),
      h('div', null, '⬇️ Swipe down: I know it (without flipping = easy, it comes back much later)'),
      h('div', null, '⬅️ Swipe left: almost (comes back soon)'),
      h('div', null, '⬆️ Swipe up: don’t know (comes back in this round)'),
      h('div', null, 'After the round you practice the same words: match, listen and type, fill the gap.')));

  function pickTopic() {
    const list = h('div', { class: 'list' },
      h('button', { class: 'card tap row', onclick: () => { opt.topic = ''; save(); redraw(); } }, h('b', null, 'Any topic')),
      ...TOPICS.filter((t) => t.id !== 'mine' && (D.byTopic.get(t.id) || []).length).map((t) => {
        const ws = D.byTopic.get(t.id);
        const n = ws.filter((w) => !st.cards[w.id]).length;
        return h('button', { class: 'card tap row', onclick: () => { opt.topic = t.id; save(); redraw(); } },
          h('span', { style: { fontSize: '22px' } }, t.em), h('div', { class: 'grow', style: { textAlign: 'left' } }, h('b', null, t.name), h('div', { class: 'small muted' }, `${n} new of ${ws.length}`)));
      }));
    sheet(h('div', { class: 'col gap12' }, h('h2', null, 'Topic'), list));
  }
  function redraw() { closeSheet(); v.replaceChildren(); cards(v); }
}

function deckIds(src) {
  const st = S();
  const opt = st.cardOpts || { lvl: 'all', topic: '', size: 20 };
  const n = opt.size || 20;
  const learned = Object.entries(st.cards).filter(([id, c]) => c.r > 0 && D.byId.has(id));
  if (src === 'due') return plan().due.slice(0, n);
  if (src === 'weak') return learned.sort((a, b) => (a[1].fs ?? a[1].i) - (b[1].fs ?? b[1].i)).slice(0, n).map(([id]) => id);
  if (src === 'hard') return learned.filter(([, c]) => c.l > 0).sort((a, b) => b[1].l - a[1].l).slice(0, n).map(([id]) => id);
  // new: most useful first, with the level / topic filters
  const pool = (opt.topic ? (D.byTopic.get(opt.topic) || []).slice().sort((a, b) => (a.rank || 1e6) - (b.rank || 1e6)) : D.path)
    .filter((w) => opt.lvl === 'all' || String(w.lvl) === opt.lvl);
  const out = [];
  for (const w of pool) { if (out.length >= n) break; if (!st.cards[w.id] || st.cards[w.id].r === 0) out.push(w.id); }
  return out;
}

export function deck(v, qs) {
  const p = new URLSearchParams(qs || '');
  const src = p.get('src') || 'new';
  const ids = deckIds(src);
  const queue = ids.map((id) => ({ id, again: 0 }));
  const seen = new Map(); // id -> last result
  const undo = [];
  let flipped = false, done = 0, pending = 0;
  const total = ids.length;
  const t0 = Date.now();
  const onExit = () => { location.hash = '#/cards'; };

  const bar = h('i', { style: { width: '0%' } });
  const counter = h('div', { class: 'small dim' }, '');
  const undoBtn = h('button', { class: 'iconbtn', 'aria-label': 'Undo', onclick: doUndo, disabled: true }, '↶');
  const top = h('div', { class: 'sess-top' }, h('button', { class: 'back', onclick: onExit }, icon('close')), h('div', { class: 'bar' }, bar), counter, undoBtn);
  const area = h('div', { class: 'deck-area' });
  const btns = h('div', { class: 'deck-btns' },
    h('button', { class: 'dbtn again', onclick: () => act('again') }, '↑', h('span', null, 'Again')),
    h('button', { class: 'dbtn almost', onclick: () => act('almost') }, '←', h('span', null, 'Almost')),
    h('button', { class: 'dbtn know', onclick: () => act('know') }, '↓', h('span', null, 'Know')));
  v.classList.add('deck-view');
  v.replaceChildren(top, area, btns);

  if (!total) {
    area.replaceChildren(h('div', { class: 'empty col' }, h('div', { class: 'done-big' }, '✓'),
      h('h2', null, src === 'new' ? 'No new words with these filters' : 'Nothing to review here'),
      h('p', { class: 'muted' }, src === 'new' ? 'Pick another level or topic.' : 'Learn some new words first.'),
      h('button', { class: 'btn mt16', onclick: onExit }, 'Back')));
    btns.remove();
    return;
  }

  const keys = (e) => {
    // only while the deck is on screen (not in the practice round, not while typing)
    if (!v.classList.contains('deck-view') || !queue.length || e.target.closest?.('input,textarea,select')) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
    else if (e.key === 'ArrowDown') act('know');
    else if (e.key === 'ArrowUp') act('again');
    else if (e.key === 'ArrowLeft') act('almost');
  };
  document.addEventListener('keydown', keys);
  show();
  return () => document.removeEventListener('keydown', keys);

  function show() {
    bar.style.width = (done / total) * 100 + '%';
    counter.textContent = `${Math.min(done + 1, total)} / ${total}`;
    undoBtn.disabled = !undo.length;
    if (!queue.length) return finish();
    const it = queue[0];
    const w = word(it.id);
    if (!w) { queue.shift(); done++; return show(); }
    flipped = false;
    const c = card(w.id);
    const isNew = !c || c.r === 0;
    const front = h('div', { class: 'face front' },
      h('div', { class: 'row between' },
        h('span', { class: 'pill' + (isNew ? ' ac' : '') }, isNew ? 'New' : 'Review'),
        h('span', { class: 'small dim' }, topic(w.t).em + ' ' + ['', 'A1-A2', 'B1', 'B2'][w.lvl || 1])),
      h('div', { class: 'grow col center-v' },
        h('div', { class: 'cw' }, disp(w)),
        h('div', { class: 'small dim center' }, posName(w))),
      h('div', { class: 'small dim center' }, 'Tap to flip'));
    const back = h('div', { class: 'face rear' },
      pic(w, 'pic card-pic'),
      h('div', { class: 'cw-sm' }, disp(w)),
      h('div', { class: 'cen' }, w.en),
      w.forms ? h('div', { class: 'tiny dim center' }, w.forms) : null,
      w.ex ? h('div', { class: 'cex col gap4' },
        h('div', { class: 'row between' }, tappable(w.ex, { cls: 'grow' }), h('button', { class: 'iconbtn', onclick: (e) => { e.stopPropagation(); speak(w.ex); } }, icon('sound'))),
        w.exEn ? h('div', { class: 'small dim' }, w.exEn) : null) : null);
    const say = h('button', { class: 'speakbtn card-say', onclick: (e) => { e.stopPropagation(); speak(disp(w)); } }, icon('sound'));
    const label = h('div', { class: 'swipe-label' });
    const el = h('div', { class: 'fcard' + (it.again ? ' again' : '') }, h('div', { class: 'inner' }, front, back), say, label);
    area.replaceChildren(el);
    gestures(el, label);
    if (settings().autoplay) setTimeout(() => speak(disp(w)), 120);
  }

  function flip() {
    const el = area.querySelector('.fcard');
    if (!el) return;
    flipped = !flipped;
    el.classList.toggle('flipped', flipped);
    if (flipped) introduce(queue[0].id, false);
  }

  function act(kind, el = area.querySelector('.fcard')) {
    if (!queue.length || !el || el.dataset.gone) return;
    el.dataset.gone = '1';
    const it = queue[0];
    const before = card(it.id) ? { ...card(it.id) } : undefined;
    const d = today();
    undo.push({ it: { ...it }, before, day: { n: d.n, rv: d.rv, xp: d.xp }, queue: queue.map((x) => ({ ...x })), done, seen: new Map(seen) });
    introduce(it.id, false);
    const c = card(it.id);
    // "Easy" only for a brand-new word known at first sight (not flipped, not missed earlier in this round)
    const firstSight = c.r === 0 && !c.l && !flipped && !seen.has(it.id);
    if (kind === 'know') grade(it.id, firstSight ? 3 : 2);
    else if (kind === 'almost') grade(it.id, 1);
    else grade(it.id, 0);
    seen.set(it.id, kind);
    queue.shift();
    if (kind === 'again' && it.again < 3) queue.splice(Math.min(queue.length, 3), 0, { id: it.id, again: it.again + 1 });
    else if (kind === 'almost' && it.again < 2) queue.splice(Math.min(queue.length, 7), 0, { id: it.id, again: it.again + 1 });
    else done++;
    addXp(kind === 'know' ? 1 : 0);
    haptic();
    el.classList.add('fly-' + kind);
    undoBtn.disabled = true;
    pending = setTimeout(() => { pending = 0; show(); }, 220);
  }

  function doUndo() {
    if (pending) return; // the last card is still flying out
    const u = undo.pop();
    if (!u) return;
    if (u.before) S().cards[u.it.id] = u.before; else delete S().cards[u.it.id];
    Object.assign(today(), u.day);
    save();
    queue.length = 0; queue.push(...u.queue);
    done = u.done;
    seen.clear(); for (const [k, x] of u.seen) seen.set(k, x);
    show();
  }

  function gestures(el, label) {
    let x0 = 0, y0 = 0, dx = 0, dy = 0, down = false, moved = false;
    const kindOf = () => (Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 'know' : 'again') : dx < 0 ? 'almost' : null);
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.closest('.t')) return;
      down = true; moved = false; x0 = e.clientX; y0 = e.clientY; dx = dy = 0;
      el.setPointerCapture(e.pointerId);
      el.style.transition = 'none';
    });
    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      dx = e.clientX - x0; dy = e.clientY - y0;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 25}deg)`;
      const k = Math.max(Math.abs(dx), Math.abs(dy)) > 40 ? kindOf() : null;
      label.className = 'swipe-label' + (k ? ' on ' + k : '');
      label.textContent = k === 'know' ? 'Know ✓' : k === 'again' ? 'Again' : k === 'almost' ? 'Almost' : '';
    });
    const end = () => {
      if (!down) return;
      down = false;
      el.style.transition = '';
      const far = Math.max(Math.abs(dx), Math.abs(dy)) > 90;
      const k = far ? kindOf() : null;
      if (k) { act(k, el); return; }
      el.style.transform = '';
      label.className = 'swipe-label';
      if (!moved) flip();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  function finish() {
    bar.style.width = '100%';
    btns.remove();
    undoBtn.disabled = true;
    const list = [...seen.entries()];
    const know = list.filter(([, k]) => k === 'know').length;
    const practiceIds = shuffle(list.map(([id]) => id)).slice(0, 18);
    const opt = S().cardOpts || {};
    logActivity({
      kind: 'cards', title: 'Cards: ' + ({ new: 'new words', due: 'review', weak: 'weakest words', hard: 'hard words' }[src] || src),
      topic: src === 'new' && opt.topic ? opt.topic : undefined,
      lvl: src === 'new' && opt.lvl && opt.lvl !== 'all' ? ['', 'A1-A2', 'B1', 'B2'][+opt.lvl] : levelSpan(list.map(([id]) => id)),
      n: list.length, know, ph: list.filter(([id]) => word(id)?.pos === 'phrase').length,
      min: Math.max(1, Math.round((Date.now() - t0) / 60000)),
    });
    area.replaceChildren(h('div', { class: 'col gap16', style: { paddingTop: '24px' } },
      h('div', { class: 'done-big' }, '🃏'),
      h('h1', { class: 'center' }, 'Round done'),
      h('div', { class: 'stats3' },
        h('div', { class: 'card stat' }, h('b', null, String(list.length)), h('span', null, 'cards')),
        h('div', { class: 'card stat' }, h('b', null, String(know)), h('span', null, 'knew')),
        h('div', { class: 'card stat' }, h('b', null, String(list.length - know)), h('span', null, 'to learn'))),
      h('p', { class: 'center muted' }, 'Now use them right away. This is what makes them stick.'),
      h('button', { class: 'btn', onclick: () => {
        v.classList.remove('deck-view');
        document.removeEventListener('keydown', keys);
        const sess = buildSession({ mode: 'practice', ids: practiceIds });
        runSession(v, sess, { onExit });
      } }, icon('bolt'), `Practice these ${practiceIds.length} words`),
      h('a', { class: 'btn ghost', href: '#/deck?src=' + src + '&n=' + Date.now() }, 'Another round'),
      h('button', { class: 'btn line', onclick: onExit }, 'Done')));
    save(true);
  }
}

function posName(w) {
  return { noun: 'noun', verb: 'verb', adj: 'adjective', adv: 'adverb', pron: 'pronoun', prep: 'preposition', conj: 'conjunction', num: 'number', phrase: 'phrase', interj: 'interjection', det: 'determiner' }[w.pos] || '';
}
