import { h, icon, ring, bar, header, toast, sheet, closeSheet, spinner } from '../ui.js';
import { D, disp, TOPICS, topicWords } from '../data.js';
import { S, settings, setSetting, today, streak, bestStreak, counts, level, dayKey, isActive, TROPHIES, exportData, importData, resetAll, card } from '../store.js';
import { plan } from '../session.js';
import { speak, norVoices, canListen } from '../speech.js';
import { wordSheet, tappable } from '../tap.js';
import { listModels, clearCache, aiMode } from '../ai.js';
import { nextUp, courseStats } from './kurs.js';
import { nextRead } from './read.js';
import { isUnlocked, lock } from '../vault.js';

function greet() {
  const hr = new Date().getHours();
  return hr < 10 ? 'God morgen' : hr < 17 ? 'God dag' : 'God kveld';
}
function hash(s) { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; }

export function wordOfDay() {
  const pool = D.path.filter((w) => w.lvl <= 2 && w.pos !== 'phrase');
  if (!pool.length) return null;
  const fresh = pool.filter((w) => !card(w.id));
  const list = (fresh.length ? fresh : pool).slice(0, 250);
  return list[hash(dayKey()) % list.length];
}
export function phraseOfDay() {
  if (!D.phrases.length) return null;
  return D.phrases[hash('p' + dayKey()) % D.phrases.length];
}

export function home(v) {
  const s = settings();
  const d = today();
  const mins = d.sec / 60;
  const p = plan();
  const lv = level();
  const goalDone = mins >= s.goal;
  const st = streak();
  const reviews = Math.min(20, p.due.length);
  const news = p.newIds.length;

  const startLabel = reviews + news === 0 ? 'Practice' : 'Start today’s lesson';
  const sub = reviews + news === 0 ? 'All caught up. A quick review keeps words fresh.' : [reviews ? `${reviews} review${reviews > 1 ? 's' : ''}` : '', news ? `${news} new word${news > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');

  const wotd = wordOfDay();
  const pod = phraseOfDay();
  const nextG = D.grammar.find((g) => !(S().grammar[g.id] >= 0.6));

  v.append(
    h('div', { class: 'head' },
      h('div', { class: 'title' }, h('h1', null, greet()), h('div', { class: 'small muted' }, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))),
      h('div', { class: 'row gap6' },
        h('a', { class: 'iconbtn', href: '#/scan', 'aria-label': 'Scan' }, icon('camera')),
        h('a', { class: 'iconbtn', href: '#/me', 'aria-label': 'Progress' }, icon('me')))),

    h('div', { class: 'hero col gap16' },
      h('div', { class: 'row gap16' },
        ring(Math.min(1, mins / s.goal), goalDone ? '✓' : `${Math.floor(mins)}/${s.goal}`, goalDone ? 'var(--ok)' : 'var(--ac)'),
        h('div', { class: 'grow col gap4' },
          h('div', { class: 'row gap6' }, icon('fire'), h('b', null, st + (st === 1 ? ' day' : ' days')), h('span', { class: 'dim small' }, 'streak')),
          h('div', { class: 'small muted' }, goalDone ? 'Daily goal reached. Fantastisk!' : `${Math.max(1, Math.ceil(s.goal - mins))} min to today’s goal`)),
        h('a', { href: '#/me', class: 'pill ac', style: { fontSize: '14px', padding: '6px 12px' } }, lv.level)),
      h('div', { class: 'col gap6' },
        h('a', { class: 'btn', href: '#/session?mode=daily' }, icon('bolt'), startLabel),
        h('div', { class: 'small muted center' }, sub))),

    continueCards(),

    wotd ? h('div', { class: 'sect' },
      h('div', { class: 'label' }, 'Word of the day'),
      h('div', { class: 'card tap wotd col gap6', onclick: () => wordSheet(wotd) },
        h('div', { class: 'row between' }, h('div', { class: 'big' }, disp(wotd)), h('button', { class: 'speakbtn', onclick: (e) => { e.stopPropagation(); speak(disp(wotd)); } }, icon('sound'))),
        h('div', { style: { fontSize: '17px' } }, wotd.en),
        wotd.ex ? h('div', { class: 'small muted' }, wotd.ex) : null)) : null,

    h('div', { class: 'sect' },
      h('div', { class: 'grid2' },
        tile('#/scan', 'camera', 'Scan', 'Point at things, learn their names'),
        tile('#/talk', 'talk', 'Talk', 'Chat with an AI native'),
        tile('#/drill', 'shuffle', 'Sentences', 'Listen, build, understand'),
        tile('#/phrases', 'quote', 'Native talk', 'How Norwegians really speak'))),

    pod ? h('div', { class: 'sect' },
      h('div', { class: 'label' }, 'Phrase of the day'),
      h('div', { class: 'card col gap6' },
        h('div', { class: 'row between' }, tappable(pod.no, { tag: 'div', cls: 'grow' }), h('button', { class: 'speakbtn', onclick: () => speak(pod.no) }, icon('sound'))),
        h('div', { class: 'muted' }, pod.en),
        pod.note ? h('div', { class: 'small dim' }, pod.note) : null)) : null,

    nextG ? h('div', { class: 'sect' },
      h('div', { class: 'label' }, 'Next grammar step'),
      h('a', { class: 'card tap row', href: '#/grammar/' + nextG.id },
        h('div', { class: 'tile', style: { minHeight: 0, padding: 0, border: 0, background: 'none' } }, h('div', { class: 'ic' }, icon('layers'))),
        h('div', { class: 'grow' }, h('b', null, nextG.title), h('div', { class: 'small muted' }, nextG.summary || '')),
        h('span', { class: 'pill' }, nextG.level))) : null,
  );
  if (!S().settings.geminiKey) {
    v.append(h('div', { class: 'sect' }, h('a', { class: 'card tap col gap6', href: '#/settings' },
      h('b', null, 'Turn on full AI (free, 1 minute)'),
      h('div', { class: 'small muted' }, 'Add a free Google Gemini key on this phone: instant chat, speaking with your voice, scan, natural voice for AI stories. Works with your laptop off.'))));
  }
}

function continueCards() {
  const nx = nextUp();
  const rd = nextRead();
  const st = courseStats();
  return h('div', { class: 'sect col gap12' },
    nx ? h('a', { class: 'card tap row', href: '#/sec/' + nx.s.id },
      h('div', { class: 'unit-n ac' }, String(nx.u.n)),
      h('div', { class: 'grow' }, h('div', { class: 'tiny', style: { color: 'var(--ac)', fontWeight: 650 } }, `COURSE · ${st.done}/${st.total}`), h('b', null, nx.s.title), h('div', { class: 'small muted' }, nx.u.title)),
      icon('send')) : D.bookLocked ? h('a', { class: 'card tap row', href: '#/kurs' }, h('div', { class: 'unit-n' }, '🔒'), h('div', { class: 'grow' }, h('b', null, 'Unlock your course book'), h('div', { class: 'small muted' }, 'Enter your code once'))) : null,
    rd ? h('a', { class: 'card tap row', href: rd.href },
      h('div', { class: 'unit-n' }, rd.level),
      h('div', { class: 'grow' }, h('div', { class: 'tiny', style: { color: 'var(--ac)', fontWeight: 650 } }, 'READ NEXT'), h('b', null, rd.title), h('div', { class: 'small muted' }, rd.titleEn || '')),
      icon('send')) : null);
}

function tile(href, ic, title, sub) {
  return h('a', { class: 'tile', href }, h('div', { class: 'ic' }, icon(ic)), h('b', null, title), h('div', { class: 'small muted' }, sub));
}

// ---------------- Me / progress ----------------
export function me(v) {
  const c = counts();
  const lv = level();
  const s = settings();
  v.append(header('Progress', { back: () => (location.hash = '#/'), right: h('a', { class: 'iconbtn', href: '#/settings' }, icon('gear')) }));

  v.append(h('div', { class: 'hero col gap12' },
    h('div', { class: 'row between' },
      h('div', { class: 'col gap4' }, h('span', { class: 'small muted' }, 'Estimated level'), h('h1', null, lv.level)),
      lv.next ? h('div', { class: 'small muted', style: { textAlign: 'right' } }, `${Math.round(lv.pct * 100)}% to ${lv.next}`) : null),
    bar(lv.pct * 100),
    h('div', { class: 'tiny dim' }, 'Based on words you remember and grammar lessons passed. Real fluency also needs listening and speaking, so use Talk and Read too.')));

  v.append(h('div', { class: 'stats3 mt12' },
    statCard(streak(), 'day streak'), statCard(bestStreak(), 'best streak'), statCard(c.learned, 'words learned')));
  v.append(h('div', { class: 'stats3 mt12' },
    statCard(c.mastered, 'mastered'), statCard(c.due, 'due now'), statCard(Object.values(S().grammar).filter((x) => x >= 0.6).length, 'grammar')));

  // this week
  const wk = h('div', { class: 'week' });
  const now = new Date(); const dow = (now.getDay() + 6) % 7;
  const max = Math.max(s.goal, ...[...Array(7)].map((_, i) => (S().days[dayKey(now.getTime() - (dow - i) * 864e5)]?.sec || 0) / 60));
  let weekMin = 0;
  for (let i = 0; i < 7; i++) {
    const t = now.getTime() - (dow - i) * 864e5;
    const dd = S().days[dayKey(t)];
    const m = (dd?.sec || 0) / 60; weekMin += m;
    wk.appendChild(h('div', { class: 'd' + (i === dow ? ' today' : '') },
      h('i', { class: m >= s.goal ? 'hit' : '', style: { height: Math.max(4, (m / max) * 80) + 'px' } }),
      h('span', null, 'MTWTFSS'[i])));
  }
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'This week'),
    h('div', { class: 'card col gap12' }, h('div', { class: 'row between' }, h('b', null, Math.round(weekMin) + ' min'), h('span', { class: 'small muted' }, `goal ${s.goal} min / day`)), wk)));

  // heatmap: last 20 weeks
  const heat = h('div', { class: 'heat' });
  const weeks = 20;
  const start = new Date(); start.setHours(12); start.setDate(start.getDate() - dow - (weeks - 1) * 7);
  for (let i = 0; i < weeks * 7; i++) {
    const t = new Date(start.getTime() + i * 864e5);
    const dd = S().days[dayKey(t)];
    const m = (dd?.sec || 0) / 60;
    const lvl = !dd || !isActive(dayKey(t)) ? 0 : m < s.goal / 2 ? 1 : m < s.goal ? 2 : m < s.goal * 2 ? 3 : 4;
    heat.appendChild(h('i', { class: t > new Date() ? '' : 'h' + lvl, title: dayKey(t), style: t > new Date() ? { opacity: 0.25 } : null }));
  }
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Consistency'), h('div', { class: 'card' }, heat)));

  // topics
  const tl = h('div', { class: 'list' });
  for (const t of TOPICS) {
    const ws = topicWords(t.id);
    if (!ws.length) continue;
    const ln = ws.filter((w) => card(w.id)?.r > 0).length;
    if (!ln) continue;
    tl.appendChild(h('a', { class: 'card tap topic', href: '#/topic/' + t.id }, h('div', { class: 'em' }, t.em),
      h('div', { class: 'meta' }, h('div', { class: 'row between' }, h('b', null, t.name), h('span', { class: 'small dim' }, `${ln}/${ws.length}`)), bar((ln / ws.length) * 100, ln === ws.length ? 'ok' : ''))));
  }
  if (tl.children.length) v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Topics in progress'), tl));

  v.append(h('div', { class: 'sect' }, h('a', { class: 'btn ghost', href: '#/words' }, icon('book'), 'All my words')));

  const tr = h('div', { class: 'list' });
  for (const t of TROPHIES) {
    const got = S().trophies[t.id];
    tr.appendChild(h('div', { class: 'card trophy' + (got ? '' : ' lock') }, h('div', { class: 'em' }, t.em), h('div', { class: 'grow' }, h('b', null, t.t), h('div', { class: 'small muted' }, t.d))));
  }
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Trophies'), tr));
}
function statCard(n, l) { return h('div', { class: 'card stat' }, h('b', null, String(n)), h('span', null, l)); }

// ---------------- Settings ----------------
export function settingsView(v) {
  const s = settings();
  const seg = (key, vals, fmt = (x) => x) => {
    const el = h('div', { class: 'seg' });
    const draw = () => el.replaceChildren(...vals.map((x) => h('button', { class: s[key] === x ? 'on' : '', onclick: () => { setSetting(key, x); draw(); } }, fmt(x))));
    draw(); return el;
  };
  const sw = (key) => { const el = h('button', { class: 'switch' + (s[key] ? ' on' : ''), onclick: () => { setSetting(key, !s[key]); el.classList.toggle('on', s[key]); } }); return el; };
  const row = (label, ctl, sub) => h('div', { class: 'setrow' }, h('div', { class: 'grow' }, h('div', null, label), sub ? h('div', { class: 'tiny dim' }, sub) : null), ctl);

  v.append(header('Settings', { back: () => (location.hash = '#/me') }));

  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Learning'), h('div', { class: 'setgroup' },
    row('Daily goal', seg('goal', [5, 10, 15, 20], (x) => x + 'm')),
    row('New words per day', seg('newPerDay', [3, 5, 7, 10, 15])),
    row('My level', seg('level', ['A1', 'A2', 'B1', 'B2']), 'AI stories and chats use this (or higher if the app sees you know more)'),
    row('Auto-play audio', sw('autoplay')),
    row('Speaking exercises', sw('speaking'), canListen() ? 'Uses your microphone' : 'Speech recognition is not available in this browser'),
  )));

  const vs = norVoices();
  const voiceSel = h('select', { class: 'field', style: { width: '170px', height: '38px' }, onchange: (e) => { setSetting('voice', e.target.value); speak('Hei! Jeg snakker norsk.'); } },
    h('option', { value: '' }, vs.length ? 'Default' : 'No Norwegian voice'),
    ...vs.map((x) => h('option', { value: x.name, selected: x.name === s.voice }, x.name)));
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Voice'), h('div', { class: 'setgroup' },
    row('Speech speed', seg('rate', [0.7, 0.9, 1], (x) => (x === 0.7 ? 'Slow' : x === 0.9 ? 'Normal' : 'Fast'))),
    row('Natural voice for AI text', sw('aiVoice'), 'Built-in texts use a recorded native voice. AI-made text (chat, new stories) uses Gemini’s natural voice when you have a key.'),
    row('Backup device voice', voiceSel, vs.length ? 'Used only when offline. Best: iPhone Settings → Accessibility → Spoken Content → Voices → Norwegian → Nora (Enhanced)' : 'On iPhone: Settings → Accessibility → Spoken Content → Voices → Norwegian → Nora (Enhanced)'),
    row('Test', h('button', { class: 'btn sm ghost', onclick: () => speak('Hei! Hyggelig å møte deg.') }, icon('sound'), 'Play')),
  )));

  // AI
  const key = h('input', { class: 'field', type: 'password', placeholder: 'Gemini API key', value: s.geminiKey, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const gkey = h('input', { class: 'field', type: 'password', placeholder: 'Groq API key (optional backup)', value: s.groqKey, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const status = h('div', { class: 'small muted' });
  const about = h('textarea', { class: 'field', placeholder: 'E.g. I am Ukrainian, I work in AI automation, I like fitness and travel. I want to move to Norway.' }, s.about);
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'AI (free)'), h('div', { class: 'card col gap12' },
    h('div', { class: 'small muted' }, 'Powers scan, chat, writing coach, tap-to-translate any word and custom stories. Get a free key at aistudio.google.com → Get API key. The key stays only on this device.'),
    h('a', { class: 'btn sm ghost', href: 'https://aistudio.google.com/app/apikey', target: '_blank', rel: 'noopener' }, 'Open Google AI Studio'),
    key, gkey,
    h('div', { class: 'setrow', style: { padding: 0, border: 0 } }, h('div', { class: 'grow' }, h('div', null, 'Free backup AI (no key)'), h('div', { class: 'tiny dim' }, 'If no key works: slow, 1 answer per ~45 s, text only')), sw('freeAI')),
    h('div', { class: 'tiny dim' }, 'Now using: ' + ({ gemini: 'Gemini', groq: 'Groq', free: 'free backup AI', none: 'no AI' })[aiMode()]),
    h('div', { class: 'row' },
      h('button', { class: 'btn sm', onclick: async () => {
        setSetting('geminiKey', key.value.trim()); setSetting('groqKey', gkey.value.trim()); setSetting('model', '');
        if (!key.value.trim()) { status.textContent = gkey.value.trim() ? 'Saved. Groq works for text only, scan needs Gemini.' : 'Saved.'; return; }
        status.replaceChildren(spinner());
        try { const ms = await listModels(); status.textContent = 'Connected ✓ Using ' + ms[0] + (ms[1] ? ' (backup: ' + ms[1] + ')' : ''); }
        catch (e) { status.textContent = 'Error: ' + e.message; }
      } }, 'Save & test'),
      status),
    h('div', { class: 'small' }, 'About you (helps the AI make lessons and stories personal)'),
    about,
    h('button', { class: 'btn sm ghost', onclick: () => { setSetting('about', about.value.trim()); toast('Saved'); } }, 'Save'),
  )));

  // course
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Course book'), h('div', { class: 'card col gap6' },
    h('div', { class: 'small muted' }, isUnlocked() ? 'Unlocked on this device ✓' : 'Locked. Open the Course tab to enter your code.'),
    isUnlocked() ? h('button', { class: 'btn sm ghost', onclick: () => { lock(); toast('Locked'); setTimeout(() => location.reload(), 500); } }, 'Lock on this device') : h('a', { class: 'btn sm ghost', href: '#/kurs' }, 'Unlock')))); 

  // data
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'hide', onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { importData(await f.text()); toast('Backup restored'); setTimeout(() => location.reload(), 600); } catch (err) { toast('Import failed: ' + err.message); }
  } });
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Your data'), h('div', { class: 'card col gap12' },
    h('div', { class: 'small muted' }, 'Progress is saved on this device. Export a backup now and then, or to move to another device.'),
    h('div', { class: 'grid2' },
      h('button', { class: 'btn ghost sm', style: { width: '100%' }, onclick: () => {
        const blob = new Blob([exportData()], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `norskplus-backup-${dayKey()}.json` });
        document.body.appendChild(a); a.click(); a.remove();
      } }, 'Export backup'),
      h('button', { class: 'btn ghost sm', style: { width: '100%' }, onclick: () => file.click() }, 'Import backup')),
    file,
    h('button', { class: 'btn line sm', style: { color: 'var(--bad)' }, onclick: () => {
      sheet(h('div', { class: 'col gap12' }, h('h2', null, 'Reset all progress?'), h('p', { class: 'muted' }, 'This deletes all words, streaks and stats on this device. Your AI keys are kept. Export a backup first if unsure.'),
        h('button', { class: 'btn bad', onclick: () => { resetAll(); clearCache(); closeSheet(); location.hash = '#/'; location.reload(); } }, 'Yes, reset everything'),
        h('button', { class: 'btn ghost', onclick: closeSheet }, 'Cancel')));
    } }, 'Reset progress'),
  )));

  v.append(h('div', { class: 'sect small dim center' }, 'Norsk+ · ', String(D.words.length), ' words · ', String(D.grammar.length), ' grammar lessons · ', String(D.stories.length + D.dialogues.length), ' texts'));
  v.append(h('div', { class: 'small dim center mt8' }, 'Install on iPhone: open in Safari → Share → Add to Home Screen.'));
}
