import { h, icon, header, toast, spinner, md } from '../ui.js';
import { S, save, addXp, award, ping, settings } from '../store.js';
import { speak, canListen, listen } from '../speech.js';
import { tappable, addCustom } from '../tap.js';
import { hasAI, chatTurn, checkWriting, writingTask, explain } from '../ai.js';

export const SCENARIOS = [
  { id: 'friend', em: '🙂', t: 'Free chat with Nora', d: 'A friendly 28-year-old from Oslo. Talk about anything.', prompt: 'You are Nora, a friendly, curious 28-year-old from Oslo who works as a designer and loves hiking, coffee and her cat. You chat like a real friend.' },
  { id: 'cafe', em: '☕', t: 'At the café', d: 'Order coffee and something to eat.', prompt: 'You are a barista at a busy café in Oslo. The learner is the customer. Take their order, ask about size, milk, here or take away, and payment (card or Vipps).' },
  { id: 'colleague', em: '💼', t: 'Lunch with a colleague', d: 'Small talk at work.', prompt: 'You are Jonas, a colleague at a Norwegian tech company, chatting with the learner in the lunch break (with matpakke). Talk about weekend, weather, work, hobbies.' },
  { id: 'neighbour', em: '🏠', t: 'Meeting the neighbour', d: 'Say hi to the person next door.', prompt: 'You are Kari, a 60-year-old neighbour in an apartment building in Bergen, meeting the learner in the stairway. Friendly, a bit chatty, mentions the weather and dugnad.' },
  { id: 'shop', em: '🛒', t: 'At the shop', d: 'Find things and pay.', prompt: 'You are a shop assistant at a Norwegian grocery store (Rema 1000). Help the learner find products, answer prices, ask if they need a bag (pose) and how they want to pay.' },
  { id: 'directions', em: '🗺️', t: 'Asking for directions', d: 'Find your way in the city.', prompt: 'You are a helpful local in Oslo sentrum. The learner asks for directions. Give simple directions (til venstre, til høyre, rett fram) to places like Jernbanetorget, Operaen, a pharmacy, the bus stop.' },
  { id: 'doctor', em: '🩺', t: 'At the doctor', d: 'Describe how you feel.', prompt: 'You are a calm fastlege (GP) in Norway. Ask the learner what is wrong, how long, where it hurts, and give simple advice.' },
  { id: 'interview', em: '🤝', t: 'Job interview', d: 'Present yourself for a job.', prompt: 'You are a friendly interviewer at a Norwegian company hiring for an AI automation specialist. Ask about experience, skills, why Norway, and answer questions about the job.' },
  { id: 'date', em: '🌹', t: 'A first date', d: 'Get to know someone.', prompt: 'You are Emma, on a relaxed first date with the learner at a café in Trondheim. Curious, warm, a bit funny. Ask about their life, hobbies, travel, food.' },
  { id: 'hytte', em: '🏔️', t: 'Weekend at the hytte', d: 'Plan a cabin trip with friends.', prompt: 'You are Ola, a Norwegian friend planning a weekend hyttetur with the learner: what to bring, skiing or hiking, food, who drives.' },
];

export function talk(v) {
  v.append(header('Talk', { sub: 'Practice real conversations' }));
  if (!hasAI()) {
    v.append(h('a', { class: 'card tap col gap6', href: '#/settings' }, h('b', null, 'Add a free AI key first'), h('div', { class: 'small muted' }, 'Talk uses Google Gemini (free). Open Settings → AI and paste your key.')));
  }
  v.append(h('a', { class: 'card tap row', href: '#/write' },
    h('div', { class: 'tile', style: { minHeight: 0, padding: 0, border: 0, background: 'none' } }, h('div', { class: 'ic' }, icon('pen'))),
    h('div', { class: 'grow' }, h('b', null, 'Writing coach'), h('div', { class: 'small muted' }, 'Write a few sentences, get corrections and the native way to say it'))));

  const qIn = h('input', { class: 'field', placeholder: 'How do I say… / What is the difference between…' });
  const out = h('div', { class: 'small muted md' });
  if (hasAI()) v.append(h('div', { class: 'card col gap12 mt12' }, h('b', null, 'Ask a teacher (in English)'), qIn,
    h('button', { class: 'btn sm ghost', onclick: async () => {
      if (!qIn.value.trim()) return;
      out.replaceChildren(spinner());
      try { out.innerHTML = md(await explain('', qIn.value.trim())); ping(); } catch (e) { out.textContent = e.message; }
    } }, icon('spark'), 'Ask'), out));

  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Conversations'),
    h('div', { class: 'list' }, ...SCENARIOS.map((s) => h('a', { class: 'card tap topic', href: '#/chat/' + s.id },
      h('div', { class: 'em' }, s.em),
      h('div', { class: 'meta' }, h('b', null, s.t), h('div', { class: 'small muted' }, s.d)),
      (S().chats[s.id] || []).length ? h('span', { class: 'pill ac' }, 'continue') : null)))));
}

export function chat(v, id) {
  const sc = SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
  const hist = S().chats[sc.id] || (S().chats[sc.id] = []);
  const list = h('div', { class: 'chat' });
  v.append(header(sc.em + '  ' + sc.t, { back: () => (location.hash = '#/talk'), right: h('button', { class: 'iconbtn', title: 'New conversation', onclick: () => { S().chats[sc.id] = []; save(); location.reload(); } }, icon('repeat')) }));
  v.append(list);

  const draw = () => {
    list.replaceChildren(...hist.map(msgEl));
    window.scrollTo(0, document.body.scrollHeight);
  };
  const msgEl = (m) => {
    if (m.role === 'user') {
      return h('div', { class: 'col gap4', style: { alignItems: 'flex-end' } },
        h('div', { class: 'msg me' }, m.text),
        m.correction ? h('div', { class: 'msg ai', style: { alignSelf: 'flex-end', maxWidth: '86%' } },
          h('div', { class: 'fix', style: { marginTop: 0 } }, h('b', null, 'Better: '), tappable(m.correction.better), h('div', { class: 'mt8' }, m.correction.why))) : null);
    }
    const en = h('div', { class: 'en hide' }, m.reply_en || '');
    return h('div', { class: 'msg ai' }, tappable(m.reply, { tag: 'div' }), en,
      m.words?.length ? h('div', { class: 'row wrap gap6 mt8' }, ...m.words.map((w) => h('button', { class: 'chip', style: { height: '28px', fontSize: '13px' }, onclick: (e) => { addCustom({ base: w.w, en: w.en, ex: m.reply }); e.currentTarget.classList.add('on'); } }, '+ ' + w.w + ' · ' + w.en))) : null,
      h('div', { class: 'acts' },
        h('button', { onclick: () => speak(m.reply) }, icon('sound'), 'Play'),
        h('button', { onclick: () => en.classList.toggle('hide') }, icon('translate'), 'English')));
  };

  const typing = h('div', { class: 'msg ai' }, h('div', { class: 'typing' }, h('i'), h('i'), h('i')));
  const turn = async (text) => {
    if (!hasAI()) return toast('Add a free Gemini key in Settings first');
    if (text != null) { hist.push({ role: 'user', text }); draw(); }
    list.appendChild(typing); window.scrollTo(0, document.body.scrollHeight);
    try {
      const prior = text != null ? hist.slice(0, -1) : hist;
      const r = await chatTurn(sc, prior.slice(-16), text);
      if (text != null && r.correction && r.correction.better) hist[hist.length - 1].correction = r.correction;
      hist.push({ role: 'assistant', reply: r.reply || '…', reply_en: r.reply_en || '', words: (r.words || []).slice(0, 3) });
      if (hist.length > 60) hist.splice(0, hist.length - 60);
      save(); addXp(text != null ? 3 : 0); award('talk1');
      draw();
      if (settings().autoplay) speak(r.reply);
    } catch (e) {
      typing.remove();
      list.appendChild(h('div', { class: 'msg ai', style: { color: 'var(--bad)' } }, e.message));
    }
  };

  const ta = h('textarea', { rows: 1, placeholder: 'Skriv på norsk…', lang: 'nb', autocapitalize: 'sentences', oninput: () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; } });
  const send = () => { const t = ta.value.trim(); if (!t) return; ta.value = ''; ta.style.height = ''; turn(t); };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  let rec = null;
  const mic = canListen() ? h('button', { class: 'send', style: { background: 'var(--s2)', color: 'var(--tx)' }, onclick: () => {
    if (rec) { rec.stop(); return; }
    mic.style.background = 'var(--bad)';
    const before = ta.value;
    rec = listen({
      onResult: (t) => { ta.value = (before ? before + ' ' : '') + t; },
      onError: (e) => toast('Mic: ' + (e.error || e.message)),
      onEnd: () => { rec = null; mic.style.background = 'var(--s2)'; },
    });
  } }, icon('mic')) : null;
  const comp = h('div', { class: 'composer' }, h('div', { class: 'in' }, ta, mic, h('button', { class: 'send', onclick: send }, icon('send'))));
  document.body.appendChild(comp);

  draw();
  if (!hist.length) turn(null);
  return () => comp.remove();
}

export function write(v) {
  v.append(header('Writing coach', { back: () => (location.hash = '#/talk'), sub: 'Write, get corrected, learn the native way' }));
  if (!hasAI()) { v.append(h('a', { class: 'card tap', href: '#/settings' }, 'Add a free Gemini key in Settings to use the writing coach.')); return; }
  const taskBox = h('div', { class: 'card col gap6' }, spinner());
  let task = null;
  const ta = h('textarea', { class: 'field', style: { minHeight: '140px', fontSize: '17px' }, placeholder: 'Skriv her…', lang: 'nb' });
  const res = h('div', { class: 'col gap12 mt16' });
  const loadTask = async () => {
    taskBox.replaceChildren(spinner());
    try {
      task = await writingTask();
      taskBox.replaceChildren(h('b', null, task.task_en), tappable(task.task_no || '', { tag: 'div', cls: 'muted' }), task.hint ? h('div', { class: 'small dim' }, 'Hint: ' + task.hint) : null);
    } catch (e) { taskBox.replaceChildren(h('div', { class: 'small', style: { color: 'var(--bad)' } }, e.message)); }
  };
  v.append(taskBox, h('button', { class: 'btn sm ghost mt8', onclick: loadTask }, icon('shuffle'), 'Another task'), h('div', { class: 'mt16' }, ta));
  v.append(h('button', { class: 'btn mt12', onclick: async (e) => {
    if (!ta.value.trim()) return;
    const b = e.currentTarget; b.disabled = true;
    res.replaceChildren(spinner());
    try {
      const r = await checkWriting(task ? task.task_en : 'Free writing', ta.value.trim());
      addXp(5);
      res.replaceChildren(
        h('div', { class: 'card col gap6' }, h('div', { class: 'row between' }, h('b', null, 'Score'), h('span', { class: 'pill ' + (r.score >= 80 ? 'ok' : r.score >= 50 ? 'ac' : 'warn') }, (r.score ?? '–') + ' / 100')), r.praise ? h('div', { class: 'small muted' }, r.praise) : null),
        h('div', { class: 'card col gap6' }, h('div', { class: 'row between' }, h('b', null, 'Corrected'), h('button', { class: 'iconbtn', onclick: () => speak(r.corrected) }, icon('sound'))), tappable(r.corrected || '', { tag: 'div' })),
        r.native && r.native !== r.corrected ? h('div', { class: 'card col gap6' }, h('div', { class: 'row between' }, h('b', null, 'How a native would say it'), h('button', { class: 'iconbtn', onclick: () => speak(r.native) }, icon('sound'))), tappable(r.native, { tag: 'div' })) : null,
        r.notes?.length ? h('div', { class: 'card col gap6' }, h('b', null, 'Notes'), ...r.notes.map((n) => h('div', { class: 'small muted' }, '• ' + n))) : null);
    } catch (err) { res.replaceChildren(h('div', { class: 'small', style: { color: 'var(--bad)' } }, err.message)); }
    b.disabled = false;
  } }, 'Check my writing'), res);
  loadTask();
}
