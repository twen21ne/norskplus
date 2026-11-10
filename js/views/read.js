import { h, icon, header, toast, spinner } from '../ui.js';
import { D } from '../data.js';
import { S, save, addXp, award, ping } from '../store.js';
import { speak } from '../speech.js';
import { tappable } from '../tap.js';
import { hasAI, makeStory, translateSentence } from '../ai.js';

const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'];

export function read(v) {
  v.append(header('Read', { sub: 'Tap any word to translate it' }));
  const gen = h('div', { class: 'col gap6' });
  const theme = h('input', { class: 'field', placeholder: 'Theme (optional): gym, a date, Bergen rain…' });
  if (hasAI()) {
    gen.append(h('div', { class: 'card col gap12' },
      h('b', null, 'A new story made for you'),
      h('div', { class: 'small muted' }, 'Written at your level, using the words you are learning.'),
      theme,
      h('button', { class: 'btn', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; b.replaceChildren(spinner(), 'Writing…');
        try {
          const s = await makeStory(theme.value.trim());
          if (!s || !Array.isArray(s.sentences)) throw new Error('Could not write a story, try again.');
          S().myStories.unshift({ ...s, id: 'm' + Date.now(), ts: Date.now() });
          S().myStories = S().myStories.slice(0, 40); save();
          location.hash = '#/mystory/0';
        } catch (err) { toast(err.message); b.disabled = false; b.replaceChildren('Write a story'); }
      } }, 'Write a story')));
  }
  v.append(gen);
  v.append(h('a', { class: 'card tap row mt12', href: '#/paste' }, h('div', { class: 'tile', style: { minHeight: 0, padding: 0, border: 0, background: 'none' } }, h('div', { class: 'ic' }, icon('translate'))),
    h('div', { class: 'grow' }, h('b', null, 'Read anything'), h('div', { class: 'small muted' }, 'Paste a Norwegian article, message or post and tap words'))));

  if (S().myStories.length) {
    v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'My stories'),
      h('div', { class: 'list' }, ...S().myStories.slice(0, 8).map((s, i) => item('#/mystory/' + i, s.title, s.titleEn, null, S().stories[s.id])))));
  }
  for (const lv of LEVELS) {
    const ss = D.stories.filter((s) => s.level === lv);
    const dd = D.dialogues.filter((s) => s.level === lv);
    if (!ss.length && !dd.length) continue;
    v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, lv + (lv === 'A0' ? ' · first steps' : lv === 'A1' ? ' · beginner' : lv === 'A2' ? ' · elementary' : ' · intermediate')),
      h('div', { class: 'list' },
        ...ss.map((s) => item('#/story/' + s.id, s.title, s.titleEn, 'Story', S().stories[s.id])),
        ...dd.map((s) => item('#/dialogue/' + s.id, s.title, s.titleEn, 'Dialogue', S().stories[s.id])))));
  }
}
function item(href, t, en, kind, done) {
  return h('a', { class: 'card tap row', href },
    h('div', { class: 'grow' }, h('b', null, t), h('div', { class: 'small muted' }, en || '')),
    kind ? h('span', { class: 'pill' }, kind) : null,
    done ? h('span', { class: 'pill ok' }, '✓') : null);
}

function reader(v, { id, title, titleEn, level, sentences, questions, notes, back = '#/read', dialogue }) {
  let showEn = false;
  const eyeBtn = h('button', { class: 'iconbtn', onclick: () => { showEn = !showEn; eyeBtn.classList.toggle('on', showEn); v.querySelectorAll('.sent .en').forEach((e) => e.classList.toggle('hide', !showEn)); } }, icon('eye'));
  let playing = false;
  const playBtn = h('button', { class: 'iconbtn', onclick: async () => {
    if (playing) { playing = false; speechSynthesis.cancel(); return; }
    playing = true; playBtn.classList.add('on');
    const rows = [...v.querySelectorAll('.sent')];
    for (const r of rows) {
      if (!playing) break;
      r.style.background = 'var(--acbg)'; r.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await speak(r.dataset.no);
      r.style.background = '';
      ping();
    }
    playing = false; playBtn.classList.remove('on');
  } }, icon('sound'));
  v.append(header(title, { back: () => (location.hash = back), sub: [level, titleEn].filter(Boolean).join(' · '), right: h('div', { class: 'row gap6' }, playBtn, eyeBtn) }));
  const box = h('div', { class: 'card reader' });
  for (const s of sentences) {
    const en = h('div', { class: 'en hide' }, s.en || '');
    const row = h('div', { class: 'sent', 'data-no': s.no },
      dialogue && s.name ? h('div', { class: 'tiny', style: { color: s.s === 'B' ? 'var(--ac)' : 'var(--tx3)', fontWeight: 650, marginBottom: '2px' } }, s.name) : null,
      h('div', { class: 'row', style: { alignItems: 'flex-start' } },
        tappable(s.no, { tag: 'div', cls: 'no grow' }),
        h('div', { class: 'col gap4' },
          h('button', { class: 'iconbtn', style: { width: '32px', height: '32px' }, onclick: () => { speak(s.no); ping(); } }, icon('sound')),
          h('button', { class: 'iconbtn', style: { width: '32px', height: '32px' }, onclick: () => en.classList.toggle('hide') }, icon('translate')))),
      en);
    box.appendChild(row);
  }
  v.append(box);
  if (notes?.length) v.append(h('div', { class: 'card col gap6 mt12' }, h('div', { class: 'small', style: { color: 'var(--warn)', fontWeight: 650 } }, 'GOOD TO KNOW'), ...notes.map((n) => h('div', { class: 'small muted' }, n))));

  if (questions?.length) {
    const qbox = h('div', { class: 'col gap12' });
    questions.forEach((q, qi) => {
      const opts = h('div', { class: 'opts' });
      q.options.forEach((o, k) => opts.appendChild(h('button', { class: 'opt', onclick: (e) => {
        opts.querySelectorAll('.opt').forEach((b, kk) => { b.disabled = true; if (kk === q.answer) b.classList.add('ok'); });
        if (k !== q.answer) e.currentTarget.classList.add('bad'); else addXp(2);
      } }, o)));
      qbox.append(h('div', { class: 'card col gap12' }, tappable(q.q, { tag: 'b' }), q.en ? h('div', { class: 'small dim' }, q.en) : null, opts));
    });
    v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Did you understand?'), qbox));
  }
  v.append(h('div', { class: 'mt24' }, h('button', { class: 'btn', onclick: () => {
    if (!S().stories[id]) addXp(5);
    S().stories[id] = Date.now(); save();
    award('read1');
    toast('Ferdig! Story marked as read');
    location.hash = back;
  } }, icon('check'), 'Finish')));
}

export function story(v, id) {
  const s = D.stories.find((x) => x.id === id);
  if (!s) return v.append(h('div', { class: 'empty' }, 'Not found'));
  reader(v, { ...s });
}
export function dialogue(v, id) {
  const d = D.dialogues.find((x) => x.id === id);
  if (!d) return v.append(h('div', { class: 'empty' }, 'Not found'));
  v.append(h('div', { class: 'small muted', style: { marginBottom: '0' } }));
  reader(v, { id: d.id, title: d.title, titleEn: d.titleEn, level: d.level, sentences: d.lines, notes: [d.situation, ...(d.notes || [])].filter(Boolean), dialogue: true });
}
export function myStory(v, idx) {
  const s = S().myStories[+idx];
  if (!s) return v.append(h('div', { class: 'empty' }, 'Not found'));
  reader(v, { id: s.id, title: s.title, titleEn: s.titleEn, level: 'For you', sentences: s.sentences, questions: s.questions });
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
          h('div', { class: 'col gap4' },
            h('button', { class: 'iconbtn', style: { width: '32px', height: '32px' }, onclick: () => speak(s) }, icon('sound')),
            hasAI() ? h('button', { class: 'iconbtn', style: { width: '32px', height: '32px' }, onclick: async () => {
              if (!en.classList.contains('hide')) return en.classList.add('hide');
              en.classList.remove('hide'); if (en.textContent) return;
              en.replaceChildren(spinner());
              try { en.textContent = await translateSentence(s); } catch (e) { en.textContent = e.message; }
            } }, icon('translate')) : null)),
        en));
    }
    out.replaceChildren(box);
  };
  v.append(ta, h('div', { class: 'grid2 mt12' },
    h('button', { class: 'btn', onclick: render }, 'Show tappable'),
    h('button', { class: 'btn ghost', onclick: async () => { try { ta.value = await navigator.clipboard.readText(); render(); } catch { toast('Paste manually: long-press the box'); } } }, 'Paste')), out);
  if (ta.value) render();
}
