import { h, icon, bar, header, toast, sheet, closeSheet, spinner, md } from '../ui.js';
import { D, TOPICS, topic, topicWords, disp, norm } from '../data.js';
import { S, save, card, counts } from '../store.js';
import { buildSession, runSession, runQuiz, plan } from '../session.js';
import { speak, canListen } from '../speech.js';
import { wordSheet, tappable, addCustom } from '../tap.js';
import { hasAI, explain } from '../ai.js';

export function learn(v) {
  const c = counts();
  const hard = Object.values(S().cards).filter((x) => x.l > 0 && x.r > 0).length;
  v.append(header('Learn', { sub: `${c.learned} words learned · ${D.words.length} available` }));

  v.append(h('div', { class: 'grid2' },
    mode('#/session?mode=review', 'repeat', 'Review', c.due ? `${c.due} due now` : 'Refresh old words'),
    mode('#/session?mode=hard', 'bolt', 'Hard words', hard ? `${hard} tricky words` : 'None yet'),
    mode('#/drill', 'shuffle', 'Sentences', 'Listen, build, understand'),
    mode('#/session?mode=listen', 'sound', 'Listening', 'Train your ear'),
    canListen() ? mode('#/session?mode=speak', 'mic', 'Speaking', 'Say words out loud') : mode('#/write', 'pen', 'Writing', 'AI checks your text'),
    mode('#/grammar', 'layers', 'Grammar', `${D.grammar.length} short lessons`),
    mode('#/phrases', 'quote', 'Native talk', 'Slang, fillers, culture'),
    mode('#/scan', 'camera', 'Scan', 'Learn what you see'),
    mode('#/words', 'book', 'My words', 'Search and add words')));

  const list = h('div', { class: 'list' });
  for (const t of TOPICS) {
    const ws = topicWords(t.id);
    if (!ws.length && t.id !== 'mine') continue;
    if (t.id === 'mine' && !ws.length) continue;
    const ln = ws.filter((w) => card(w.id)?.r > 0).length;
    list.appendChild(h('a', { class: 'card tap topic', href: '#/topic/' + t.id }, h('div', { class: 'em' }, t.em),
      h('div', { class: 'meta' }, h('div', { class: 'row between' }, h('b', null, t.name), h('span', { class: 'small dim' }, `${ln}/${ws.length}`)), bar(ws.length ? (ln / ws.length) * 100 : 0, ln && ln === ws.length ? 'ok' : ''))));
  }
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Topics'), list));
}
function mode(href, ic, t, sub) { return h('a', { class: 'tile', href }, h('div', { class: 'ic' }, icon(ic)), h('b', null, t), h('div', { class: 'small muted' }, sub)); }

export function topicView(v, id) {
  const t = topic(id);
  const ws = topicWords(id).slice().sort((a, b) => a.lvl - b.lvl || a._i - b._i);
  const ln = ws.filter((w) => card(w.id)?.r > 0).length;
  v.append(header(t.em + '  ' + t.name, { back: () => (location.hash = '#/learn'), sub: `${ln} of ${ws.length} learned` }));
  v.append(bar(ws.length ? (ln / ws.length) * 100 : 0));
  v.append(h('div', { class: 'grid2 mt16' },
    h('a', { class: 'btn', href: `#/session?mode=topic&topic=${id}` }, ln < ws.length ? 'Learn new' : 'Practice'),
    h('a', { class: 'btn ghost', href: `#/session?mode=topic&topic=${id}&new=0` }, 'Review')));
  v.append(wordList(ws));
}

function wordList(ws) {
  const list = h('div', { class: 'list mt16' });
  for (const w of ws) {
    const c = card(w.id);
    const cls = !c ? '' : c.r === 0 ? 'l1' : c.i >= 21 ? 'l3' : 'l2';
    list.appendChild(h('div', { class: 'card tap word', onclick: () => wordSheet(w) },
      h('span', { class: 'dot ' + cls }),
      h('div', { class: 'grow' }, h('div', null, w.art ? h('span', { class: 'art' }, w.art + ' ') : w.pos === 'verb' ? h('span', { class: 'art' }, 'å ') : null, h('span', { class: 'w' }, w.w)), h('div', { class: 'small muted' }, w.en)),
      h('button', { class: 'iconbtn', onclick: (e) => { e.stopPropagation(); speak(disp(w)); } }, icon('sound'))));
  }
  if (!ws.length) list.appendChild(h('div', { class: 'empty' }, 'No words here yet.'));
  return list;
}

export function words(v) {
  let filter = 'all', q = '';
  v.append(header('Words', { back: true, right: h('button', { class: 'iconbtn', onclick: addWordSheet }, icon('plus')) }));
  const search = h('input', { class: 'search', placeholder: 'Search Norwegian or English', oninput: (e) => { q = norm(e.target.value); draw(); } });
  const chips = h('div', { class: 'chips mt12' });
  const holder = h('div');
  const F = [['all', 'All'], ['learning', 'Learning'], ['mastered', 'Mastered'], ['new', 'Not started'], ['mine', 'Mine']];
  const drawChips = () => chips.replaceChildren(...F.map(([k, l]) => h('button', { class: 'chip' + (filter === k ? ' on' : ''), onclick: () => { filter = k; drawChips(); draw(); } }, l)));
  const draw = () => {
    let ws = [...D.byId.values()];
    ws = ws.filter((w) => {
      const c = card(w.id);
      if (filter === 'learning' && !(c && c.r > 0 && c.i < 21)) return false;
      if (filter === 'mastered' && !(c && c.i >= 21)) return false;
      if (filter === 'new' && c && c.r > 0) return false;
      if (filter === 'mine' && w.t !== 'mine') return false;
      if (q && !norm(w.w).includes(q) && !norm(w.en).includes(q) && !(w.forms && norm(w.forms).includes(q))) return false;
      return true;
    });
    if (filter === 'all' && !q) ws = ws.filter((w) => card(w.id)?.r > 0 || w.t === 'mine');
    ws.sort((a, b) => (card(b.id)?.s || 0) - (card(a.id)?.s || 0));
    const shown = ws.slice(0, 200);
    holder.replaceChildren(h('div', { class: 'small dim mt12' }, `${ws.length} word${ws.length === 1 ? '' : 's'}` + (filter === 'all' && !q ? ' you have learned. Search to find any word.' : '')), wordList(shown));
  };
  drawChips(); draw();
  v.append(search, chips, holder);
}

function addWordSheet() {
  const no = h('input', { class: 'field', placeholder: 'Norwegian, e.g. en lampe / å løpe', autocapitalize: 'off', spellcheck: 'false', lang: 'nb' });
  const en = h('input', { class: 'field', placeholder: 'English meaning' });
  const ex = h('input', { class: 'field', placeholder: 'Example sentence (optional)', lang: 'nb' });
  sheet(h('div', { class: 'col gap12' }, h('h2', null, 'Add a word'), no, en, ex,
    h('button', { class: 'btn', onclick: () => {
      if (!no.value.trim() || !en.value.trim()) return toast('Fill in Norwegian and English');
      addCustom({ base: no.value.trim(), en: en.value.trim(), ex: ex.value.trim() });
      closeSheet(); location.hash = '#/topic/mine';
    } }, 'Add to my words')));
  setTimeout(() => no.focus(), 100);
}

// ---------------- grammar ----------------
export function grammarList(v) {
  v.append(header('Grammar', { back: () => (location.hash = '#/learn'), sub: 'Short lessons, one idea each' }));
  const list = h('div', { class: 'list' });
  D.grammar.forEach((g, i) => {
    const sc = S().grammar[g.id];
    list.appendChild(h('a', { class: 'card tap row', href: '#/grammar/' + g.id },
      h('div', { class: 'em', style: { width: '36px', height: '36px', borderRadius: '10px', display: 'grid', placeItems: 'center', background: sc >= 0.6 ? 'var(--okbg)' : 'var(--s2)', color: sc >= 0.6 ? 'var(--ok)' : 'var(--tx2)', fontWeight: 650, flex: 'none' } }, sc >= 0.6 ? '✓' : String(i + 1)),
      h('div', { class: 'grow' }, h('b', null, g.title), h('div', { class: 'small muted' }, g.summary || '')),
      h('span', { class: 'pill' }, g.level)));
  });
  if (!D.grammar.length) list.appendChild(h('div', { class: 'empty' }, 'Lessons are loading…'));
  v.append(list);
}

export function lesson(v, id) {
  const g = D.grammar.find((x) => x.id === id);
  if (!g) { v.append(h('div', { class: 'empty' }, 'Lesson not found')); return; }
  v.append(header(g.title, { back: () => (location.hash = '#/grammar'), sub: g.level + (S().grammar[g.id] != null ? ` · best ${Math.round(S().grammar[g.id] * 100)}%` : '') }));
  if (g.summary) v.append(h('p', { class: 'muted' }, g.summary));
  for (const s of g.sections || []) {
    const c = h('div', { class: 'card col gap6 mt12' }, h('h3', null, s.h), h('div', { class: 'md muted', html: md(s.body) }));
    for (const e of s.examples || []) {
      c.appendChild(h('div', { class: 'lesson-ex' },
        h('div', { class: 'grow' }, tappable(e.no, { tag: 'div', cls: 'no' }), h('div', { class: 'en' }, e.en)),
        h('button', { class: 'iconbtn', style: { width: '34px', height: '34px' }, onclick: () => speak(e.no) }, icon('sound'))));
    }
    v.append(c);
  }
  if (g.tip) v.append(h('div', { class: 'card mt12', style: { borderColor: 'rgba(245,194,107,.3)' } }, h('div', { class: 'small', style: { color: 'var(--warn)', fontWeight: 650 } }, 'TIP'), h('div', { class: 'mt8', html: md(g.tip) })));
  if (hasAI()) {
    const qIn = h('input', { class: 'field', placeholder: 'Ask anything about this topic…' });
    const out = h('div', { class: 'small muted md' });
    v.append(h('div', { class: 'card col gap12 mt12' }, h('b', null, 'Ask the teacher'), qIn,
      h('button', { class: 'btn sm ghost', onclick: async () => {
        if (!qIn.value.trim()) return;
        out.replaceChildren(spinner());
        try { out.innerHTML = md(await explain(g.title + ': ' + (g.summary || ''), qIn.value.trim())); } catch (e) { out.textContent = e.message; }
      } }, icon('spark'), 'Ask'), out));
  }
  if (g.quiz?.length) v.append(h('div', { class: 'mt24' }, h('button', { class: 'btn', onclick: () => {
    document.getElementById('tabs').classList.add('hide');
    v.classList.add('full');
    runQuiz(v, g.quiz, { title: g.title, onDone: (pct) => {
      if (pct != null) { S().grammar[g.id] = Math.max(S().grammar[g.id] || 0, pct); save(); }
      location.hash = '#/grammar';
    } });
  } }, 'Start quiz · ' + g.quiz.length + ' questions')));
}

// ---------------- native phrases ----------------
export function phrases(v) {
  let cat = 'all';
  v.append(header('How natives talk', { back: true, sub: `${D.phrases.length} real expressions` }));
  const cats = ['all', ...new Set(D.phrases.map((p) => p.cat))];
  const chips = h('div', { class: 'chips' });
  const list = h('div', { class: 'list mt12' });
  const drawChips = () => chips.replaceChildren(...cats.map((c) => h('button', { class: 'chip' + (cat === c ? ' on' : ''), onclick: () => { cat = c; drawChips(); draw(); } }, c === 'all' ? 'All' : c[0].toUpperCase() + c.slice(1))));
  const draw = () => {
    list.replaceChildren(...D.phrases.filter((p) => cat === 'all' || p.cat === cat).map((p) => {
      const id = 'u:' + norm(p.no);
      return h('div', { class: 'card col gap6' },
        h('div', { class: 'row between' }, tappable(p.no, { tag: 'div', cls: 'grow' }), h('button', { class: 'speakbtn', onclick: () => speak(p.no) }, icon('sound'))),
        h('div', { style: { fontSize: '16px' } }, p.en),
        p.literal ? h('div', { class: 'small dim' }, 'Literally: ' + p.literal) : null,
        p.note ? h('div', { class: 'small muted' }, p.note) : null,
        h('div', { class: 'row between mt8' }, h('span', { class: 'pill ' + (p.register === 'slang' ? 'warn' : p.register === 'casual' ? 'ac' : '') }, p.register || ''),
          S().custom[id] ? h('span', { class: 'tiny', style: { color: 'var(--ok)' } }, 'In my words ✓') :
            h('button', { class: 'btn sm ghost', onclick: (e) => { addCustom({ base: p.no, en: p.en, pos: 'phrase' }); e.currentTarget.replaceWith(h('span', { class: 'tiny', style: { color: 'var(--ok)' } }, 'Added ✓')); } }, icon('plus'), 'Learn')));
    }));
  };
  drawChips(); draw();
  v.append(chips, list);
}

// ---------------- session route ----------------
export function session(v, qs) {
  const p = new URLSearchParams(qs || '');
  const opts = { mode: p.get('mode') || 'daily', topic: p.get('topic') };
  if (p.get('new') === '0') opts.newCount = 0;
  const sess = buildSession(opts);
  runSession(v, sess, { onExit: () => { if (history.length > 1) history.back(); else location.hash = '#/'; } });
}
