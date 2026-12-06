import { h, icon, header, toast, spinner, sheet, closeSheet } from '../ui.js';
import { D } from '../data.js';
import { S, save, addXp, award, ping } from '../store.js';
import { speak, stopSpeaking, preload } from '../speech.js';
import { tappable } from '../tap.js';
import { hasAI, makeStory, translateSentence, userLevel, aiMode } from '../ai.js';

const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'];
const LNAME = { A0: 'first steps', A1: 'beginner', A2: 'elementary', B1: 'intermediate', B2: 'upper intermediate' };

const allTexts = () => [
  ...D.stories.map((s) => ({ ...s, kind: 'story', href: '#/story/' + s.id })),
  ...D.dialogues.map((s) => ({ ...s, kind: 'dialogue', href: '#/dialogue/' + s.id })),
];
const isRead = (id) => !!S().stories[id];

export function nextRead(level = userLevel()) {
  const all = allTexts();
  const start = Math.max(0, LEVELS.indexOf(level));
  for (let k = start; k < LEVELS.length; k++) {
    const t = all.find((x) => x.level === LEVELS[k] && !isRead(x.id));
    if (t) return t;
  }
  return all.find((x) => !isRead(x.id)) || null;
}

export function read(v) {
  const all = allTexts();
  const readN = all.filter((x) => isRead(x.id)).length;
  v.append(header('Read', { sub: `${readN} of ${all.length} read · tap any word to translate` }));

  // 1. up next
  const nx = nextRead();
  if (nx) {
    v.append(h('a', { class: 'hero tap col gap6', href: nx.href },
      h('div', { class: 'row between' }, h('span', { class: 'small', style: { color: 'var(--ac)', fontWeight: 650 } }, 'UP NEXT'), h('span', { class: 'pill ac' }, nx.level)),
      h('h2', { style: { margin: 0 } }, nx.title),
      h('div', { class: 'small muted' }, (nx.titleEn || '') + (nx.kind === 'dialogue' ? ' · dialogue' : '')),
      h('div', { class: 'btn mt8' }, icon('read'), 'Start reading')));
  }

  // 2. tools
  v.append(h('div', { class: 'grid2 mt12' },
    h('button', { class: 'tile', onclick: storySheet }, h('div', { class: 'ic' }, icon('spark')), h('b', null, 'New story for me'), h('div', { class: 'small muted' }, 'AI writes one at your level')),
    h('a', { class: 'tile', href: '#/paste' }, h('div', { class: 'ic' }, icon('translate')), h('b', null, 'Read anything'), h('div', { class: 'small muted' }, 'Paste a text, tap words'))));

  // 3. jump chips
  const groups = {};
  v.append(h('div', { class: 'chips mt16' }, ...LEVELS.filter((lv) => all.some((x) => x.level === lv)).map((lv) => h('button', { class: 'chip', onclick: () => { groups[lv].open = true; groups[lv].scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, lv))));

  // 4. my stories
  const mine = S().myStories || [];
  if (mine.length) {
    const sorted = [...mine.filter((s) => !isRead(s.id)), ...mine.filter((s) => isRead(s.id))];
    v.append(fold('mine', h('span', null, 'My stories ', h('span', { class: 'dim' }, `· ${mine.filter((s) => isRead(s.id)).length}/${mine.length} read`)),
      sorted.map((s) => item('#/mystory/' + s.id, s.title, s.titleEn, s.level || 'AI', isRead(s.id))), mine.some((s) => !isRead(s.id))));
  }

  // 5. levels: unread first, read at the bottom
  const openLv = nx ? nx.level : userLevel();
  for (const lv of LEVELS) {
    const xs = all.filter((x) => x.level === lv);
    if (!xs.length) continue;
    const unread = xs.filter((x) => !isRead(x.id));
    const done = xs.filter((x) => isRead(x.id)).sort((a, b) => S().stories[a.id] - S().stories[b.id]);
    const kids = [
      ...unread.map((x) => item(x.href, x.title, x.titleEn, x.kind === 'dialogue' ? 'Dialogue' : null, false)),
      done.length && unread.length ? h('div', { class: 'tiny dim', style: { margin: '8px 4px 0' } }, 'ALREADY READ') : null,
      ...done.map((x) => item(x.href, x.title, x.titleEn, x.kind === 'dialogue' ? 'Dialogue' : null, true)),
    ];
    const g = fold('lv:' + lv, h('span', null, `${lv} · ${LNAME[lv]} `, h('span', { class: 'dim' }, `· ${done.length}/${xs.length} read`), unread.length === 0 ? h('span', { style: { color: 'var(--ok)' } }, '  ✓') : null), kids, lv === openLv);
    groups[lv] = g;
    v.append(g);
  }
}

// foldable group, remembers open/closed
function fold(key, title, kids, defOpen) {
  const st = S().fold || (S().fold = {});
  const open = st[key] != null ? st[key] : defOpen;
  const d = h('details', { class: 'fold', open: open || null },
    h('summary', null, h('div', { class: 'label', style: { margin: 0 } }, title), icon('back', 'chev')),
    h('div', { class: 'list' }, ...kids));
  d.addEventListener('toggle', () => { st[key] = d.open; save(); });
  return d;
}

function item(href, t, en, kind, done) {
  return h('a', { class: 'card tap row' + (done ? ' done' : ''), href },
    h('div', { class: 'grow' }, h('b', null, t), h('div', { class: 'small muted' }, en || '')),
    kind ? h('span', { class: 'pill' }, kind) : null,
    done ? h('span', { class: 'pill ok' }, '✓') : h('span', { class: 'newdot' }));
}

function storySheet() {
  let lv = userLevel();
  const theme = h('input', { class: 'field', placeholder: 'Theme (optional): gym, a date, Bergen rain…' });
  const seg = h('div', { class: 'seg' });
  const drawSeg = () => seg.replaceChildren(...['A1', 'A2', 'B1', 'B2'].map((x) => h('button', { class: lv === x ? 'on' : '', onclick: () => { lv = x; drawSeg(); } }, x)));
  drawSeg();
  const st = h('div', { class: 'small muted' });
  const btn = h('button', { class: 'btn', onclick: async () => {
    btn.disabled = true; btn.replaceChildren(spinner(), 'Writing your story…');
    st.textContent = aiMode() === 'free' ? 'Using the free backup AI (can take ~20 s).' : '';
    try {
      const s = await makeStory(theme.value.trim(), lv);
      const id = 'm' + Date.now();
      S().myStories.unshift({ ...s, id, ts: Date.now() });
      S().myStories = S().myStories.slice(0, 60); save();
      closeSheet();
      location.hash = '#/mystory/' + id;
    } catch (err) {
      st.textContent = err.message; st.style.color = 'var(--bad)';
      btn.disabled = false; btn.replaceChildren('Try again');
    }
  } }, 'Write my story');
  sheet(h('div', { class: 'col gap12' }, h('h2', null, 'A new story for you'),
    h('div', { class: 'small muted' }, 'Written for your level, using words you are learning.'),
    seg, theme, btn, st,
    !hasAI() ? h('a', { class: 'small', href: '#/settings', onclick: closeSheet }, 'Turn on AI in Settings') : null));
}

function reader(v, { id, title, titleEn, level, sentences, questions, notes, back = '#/read', dialogue }) {
  let showEn = false, slow = false;
  const eyeBtn = h('button', { class: 'chip', onclick: () => { showEn = !showEn; eyeBtn.classList.toggle('on', showEn); v.querySelectorAll('.sent .en').forEach((e) => e.classList.toggle('hide', !showEn)); } }, icon('translate'), 'English');
  const slowBtn = h('button', { class: 'chip', onclick: () => { slow = !slow; slowBtn.classList.toggle('on', slow); } }, '🐢 Slow');
  let playing = false;
  const playBtn = h('button', { class: 'chip', onclick: async () => {
    if (playing) { playing = false; stopSpeaking(); playBtn.classList.remove('on'); return; }
    playing = true; playBtn.classList.add('on');
    for (const r of [...v.querySelectorAll('.sent')]) {
      if (!playing) break;
      r.classList.add('playing'); r.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await speak(r.dataset.no, { slow });
      r.classList.remove('playing');
      ping();
      await new Promise((res) => setTimeout(res, 300));
    }
    playing = false; playBtn.classList.remove('on');
  } }, icon('sound'), 'Play all');
  v.append(header(title, { back: () => (location.hash = back), sub: [level, titleEn].filter(Boolean).join(' · ') }));
  v.append(h('div', { class: 'chips toolbar' }, playBtn, eyeBtn, slowBtn));
  const box = h('div', { class: 'card reader' });
  for (const s of sentences) {
    const en = h('div', { class: 'en hide' }, s.en || '');
    const enBtn = h('button', { class: 'iconbtn sm en-btn', onclick: async () => {
      en.classList.toggle('hide'); enBtn.classList.toggle('on', !en.classList.contains('hide')); ping();
      if (!en.classList.contains('hide') && !en.textContent && hasAI()) { en.replaceChildren(spinner()); try { en.textContent = await translateSentence(s.no); } catch (e) { en.textContent = e.message; } }
    } }, 'EN');
    box.appendChild(h('div', { class: 'sent', 'data-no': s.no },
      dialogue && s.name ? h('div', { class: 'who', style: s.s === 'B' ? { color: 'var(--ac)' } : null }, s.name) : null,
      h('div', { class: 'row', style: { alignItems: 'flex-start' } },
        tappable(s.no, { tag: 'div', cls: 'no grow' }),
        h('div', { class: 'row gap4', style: { flex: 'none' } },
          h('button', { class: 'iconbtn sm', onclick: () => { speak(s.no, { slow }); ping(); } }, icon('sound')),
          enBtn)),
      en));
  }
  v.append(box);
  preload(sentences.slice(0, 6).map((x) => x.no));
  if (notes?.length) v.append(h('div', { class: 'card col gap6 mt12' }, h('div', { class: 'small', style: { color: 'var(--warn)', fontWeight: 650 } }, 'GOOD TO KNOW'), ...notes.map((n) => h('div', { class: 'small muted' }, n))));

  if (questions?.length) {
    const qbox = h('div', { class: 'col gap12' });
    questions.forEach((q) => {
      const opts = h('div', { class: 'opts' });
      q.options.forEach((o, k) => opts.appendChild(h('button', { class: 'opt', onclick: (e) => {
        opts.querySelectorAll('.opt').forEach((b, kk) => { b.disabled = true; if (kk === q.answer) b.classList.add('ok'); });
        if (k !== q.answer) e.currentTarget.classList.add('bad'); else addXp(2);
      } }, o)));
      qbox.append(h('div', { class: 'card col gap12' }, tappable(q.q, { tag: 'b' }), q.en ? h('div', { class: 'small dim' }, q.en) : null, opts));
    });
    v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Did you understand?'), qbox));
  }
  const foot = h('div', { class: 'mt24 col gap12' });
  const finish = () => {
    if (!S().stories[id]) addXp(5);
    S().stories[id] = Date.now(); save();
    award('read1');
    const nx = back === '#/read' ? nextRead(level && LEVELS.includes(level) ? level : undefined) : null;
    foot.replaceChildren(
      h('div', { class: 'card center col gap6' }, h('div', { class: 'done-big' }, '📖'), h('b', null, 'Ferdig! Saved as read.')),
      nx ? h('a', { class: 'btn', href: nx.href }, 'Next: ' + nx.title, icon('send')) : null,
      h('a', { class: 'btn ghost', href: back }, 'Back to list'));
    foot.scrollIntoView({ behavior: 'smooth' });
  };
  foot.append(h('button', { class: 'btn', onclick: finish }, icon('check'), S().stories[id] ? 'Read again ✓' : 'Finish'));
  v.append(foot);
  return () => stopSpeaking();
}

export function story(v, id) {
  const s = D.stories.find((x) => x.id === id);
  if (!s) return v.append(h('div', { class: 'empty' }, 'Not found'));
  return reader(v, { ...s });
}
export function dialogue(v, id) {
  const d = D.dialogues.find((x) => x.id === id);
  if (!d) return v.append(h('div', { class: 'empty' }, 'Not found'));
  return reader(v, { id: d.id, title: d.title, titleEn: d.titleEn, level: d.level, sentences: d.lines, questions: d.questions, notes: [d.situation, ...(d.notes || [])].filter(Boolean), dialogue: true });
}
export function myStory(v, key) {
  const ms = S().myStories || [];
  const s = ms.find((x) => x.id === key) || (/^\d+$/.test(key) ? ms[+key] : null);
  if (!s) return v.append(h('div', { class: 'empty' }, 'Not found'));
  return reader(v, { id: s.id, title: s.title, titleEn: s.titleEn, level: s.level || 'For you', sentences: s.sentences, questions: s.questions, back: '#/read' });
}

export function paste(v) {
  v.append(header('Read anything', { back: () => (location.hash = '#/read'), sub: 'Paste Norwegian text, tap any word' }));
  const ta = h('textarea', { class: 'field', style: { minHeight: '140px' }, placeholder: 'Lim inn tekst her… (paste text here)', lang: 'nb' }, S().pasted || '');
  const out = h('div', { class: 'mt16' });
  const render = () => {
    const txt = ta.value.trim();
    S().pasted = txt; save();
    if (!txt) return out.replaceChildren();
    const sents = txt.split(/(?<=[.!?])\s+|\n+/).filter((x) => x.trim());
    const box = h('div', { class: 'card reader' });
    for (const s of sents) {
      const en = h('div', { class: 'en hide' });
      box.append(h('div', { class: 'sent' },
        h('div', { class: 'row', style: { alignItems: 'flex-start' } }, tappable(s, { tag: 'div', cls: 'no grow' }),
          h('div', { class: 'row gap4', style: { flex: 'none' } },
            h('button', { class: 'iconbtn sm', onclick: () => speak(s) }, icon('sound')),
            hasAI() ? h('button', { class: 'iconbtn sm en-btn', onclick: async () => {
              if (!en.classList.contains('hide')) return en.classList.add('hide');
              en.classList.remove('hide'); if (en.textContent) return;
              en.replaceChildren(spinner());
              try { en.textContent = await translateSentence(s); } catch (e) { en.textContent = e.message; }
            } }, 'EN') : null)),
        en));
    }
    out.replaceChildren(box);
  };
  v.append(ta, h('div', { class: 'grid2 mt12' },
    h('button', { class: 'btn', onclick: render }, 'Show tappable'),
    h('button', { class: 'btn ghost', onclick: async () => { try { ta.value = await navigator.clipboard.readText(); render(); } catch { toast('Paste manually: long-press the box'); } } }, 'Paste')), out);
  if (ta.value) render();
}
