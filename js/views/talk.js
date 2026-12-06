import { h, icon, header, toast, spinner, md, sheet, closeSheet } from '../ui.js';
import { S, save, addXp, award, ping, settings, setSetting } from '../store.js';
import { D } from '../data.js';
import { speak, stopSpeaking, canListen, listen, canRecord, record } from '../speech.js';
import { tappable, addCustom } from '../tap.js';
import { hasAI, hasGemini, chatTurn, checkWriting, writingTask, explain, transcribe, suggestReplies, aiMode } from '../ai.js';

export const SCENARIOS = [
  { id: 'friend', em: '🙂', t: 'Free chat with Nora', d: 'A friendly 23-year-old from Oslo. Talk about anything.', prompt: 'You are Nora, a friendly, curious 23-year-old from Oslo who studies design and loves hiking, coffee and her cat. You chat like a real friend.' },
  { id: 'cafe', em: '☕', t: 'At the café', d: 'Order coffee and something to eat.', prompt: 'You are a barista at a busy café in Oslo. The learner is the customer. Take their order, ask about size, milk, here or take away, and payment (card or Vipps).' },
  { id: 'colleague', em: '💼', t: 'Lunch with a colleague', d: 'Small talk at work.', prompt: 'You are Jonas, a colleague at a Norwegian tech company, chatting with the learner in the lunch break (with matpakke). Talk about weekend, weather, work, hobbies.' },
  { id: 'neighbour', em: '🏠', t: 'Meeting the neighbour', d: 'Say hi to the person next door.', prompt: 'You are Kari, a 60-year-old neighbour in an apartment building in Bergen, meeting the learner in the stairway. Friendly, a bit chatty, mentions the weather and dugnad.' },
  { id: 'shop', em: '🛒', t: 'At the shop', d: 'Find things and pay.', prompt: 'You are a shop assistant at a Norwegian grocery store (Rema 1000). Help the learner find products, answer prices, ask if they need a bag (pose) and how they want to pay.' },
  { id: 'directions', em: '🗺️', t: 'Asking for directions', d: 'Find your way in the city.', prompt: 'You are a helpful local in Oslo sentrum. The learner asks for directions. Give simple directions (til venstre, til høyre, rett fram) to places like Jernbanetorget, Operaen, a pharmacy, the bus stop.' },
  { id: 'doctor', em: '🩺', t: 'At the doctor', d: 'Describe how you feel.', prompt: 'You are a calm fastlege (GP) in Norway. Ask the learner what is wrong, how long, where it hurts, and give simple advice.' },
  { id: 'interview', em: '🤝', t: 'Job interview', d: 'Present yourself for a job.', prompt: 'You are a friendly interviewer at a Norwegian company hiring for an AI automation specialist. Ask about experience, skills, why Norway, and answer questions about the job.' },
  { id: 'date', em: '🌹', t: 'A first date', d: 'Get to know someone.', prompt: 'You are Emma, 23, on a relaxed first date with the learner at a café in Trondheim. Curious, warm, a bit funny. Ask about their life, hobbies, travel, food.' },
  { id: 'hytte', em: '🏔️', t: 'Weekend at the hytte', d: 'Plan a cabin trip with friends.', prompt: 'You are Ola, a Norwegian friend planning a weekend hyttetur with the learner: what to bring, skiing or hiking, food, who drives.' },
  { id: 'phone', em: '📞', t: 'On the phone', d: 'Book a table, ask about opening hours.', prompt: 'You answer the phone at a restaurant in Oslo. The learner calls to book a table or ask something. Be natural on the phone (Hallo, det er …).' },
  { id: 'nav', em: '🏢', t: 'At NAV / the tax office', d: 'Practical life admin.', prompt: 'You are a patient caseworker at a Norwegian public office (Skatteetaten/NAV). The learner has a practical question (tax card, address change, D-number). Keep it simple and helpful.' },
];

// role-plays built from the course book units
function bookScenarios() {
  const us = (D.book?.units || []).filter((u) => u.n >= 1 && u.n <= 16);
  const started = us.filter((u) => u.sections.some((s) => S().book[s.id]));
  const upto = started.length ? Math.max(...started.map((u) => u.n)) : 1;
  return us.filter((u) => u.n <= upto + 1).map((u) => {
    const words = u.sections.flatMap((s) => s.words || []).slice(0, 40).map((w) => w.no).join(', ');
    return { id: 'book-' + u.id, em: '📗', t: `Unit ${u.n}: ${u.title}`, d: u.titleEn || '', prompt: `Role-play a real-life situation from the textbook unit "${u.title}" (${u.titleEn}). The unit is about: ${(u.goals || []).join('; ')}. You play a Norwegian person in that situation (like Bente or a shop assistant/receptionist as fits). Use the unit's vocabulary where natural: ${words}.` };
  });
}
const allScenarios = () => [...SCENARIOS, ...bookScenarios(), ...(S().customScenarios || [])];

export function talk(v) {
  v.append(header('Talk', { sub: 'Speak or write with a Norwegian native' }));
  if (!hasGemini()) {
    v.append(h('a', { class: 'card tap col gap6', href: '#/settings' },
      h('b', null, aiMode() === 'free' ? 'Tip: add a free Gemini key for fast replies + voice' : 'Add a free AI key first'),
      h('div', { class: 'small muted' }, aiMode() === 'free' ? 'Right now Talk uses the free backup AI (one reply per ~45 s, no microphone). A free Gemini key makes it instant and lets you speak. 1 minute in Settings.' : 'Talk uses Google Gemini (free). Open Settings → AI and paste your key.')));
  }
  v.append(h('div', { class: 'grid2 mt12' },
    h('a', { class: 'tile', href: '#/chat/friend' }, h('div', { class: 'ic' }, icon('mic')), h('b', null, 'Talk with Nora'), h('div', { class: 'small muted' }, 'Free conversation, by voice or text')),
    h('a', { class: 'tile', href: '#/write' }, h('div', { class: 'ic' }, icon('pen')), h('b', null, 'Writing coach'), h('div', { class: 'small muted' }, 'Write, get corrected'))));

  const qIn = h('input', { class: 'field', placeholder: 'How do I say… / What is the difference between…' });
  const out = h('div', { class: 'small muted md' });
  if (hasAI()) v.append(h('div', { class: 'card col gap12 mt12' }, h('b', null, 'Ask a teacher (in English)'), qIn,
    h('button', { class: 'btn sm ghost', onclick: async () => {
      if (!qIn.value.trim()) return;
      out.replaceChildren(spinner());
      try { out.innerHTML = md(await explain('', qIn.value.trim())); ping(); } catch (e) { out.textContent = e.message; }
    } }, icon('spark'), 'Ask'), out));

  const card = (s) => h('a', { class: 'card tap topic', href: '#/chat/' + s.id },
    h('div', { class: 'em' }, s.em),
    h('div', { class: 'meta' }, h('b', null, s.t), h('div', { class: 'small muted' }, s.d)),
    (S().chats[s.id] || []).length ? h('span', { class: 'pill ac' }, 'continue') : null);
  const bs = bookScenarios();
  if (bs.length) v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Role-play your course units'), h('div', { class: 'list' }, ...bs.slice().reverse().map(card))));
  v.append(h('div', { class: 'sect' }, h('div', { class: 'label' }, 'Everyday situations'), h('div', { class: 'list' }, ...SCENARIOS.map(card), ...(S().customScenarios || []).map(card),
    h('button', { class: 'card tap topic', onclick: customSheet }, h('div', { class: 'em' }, '✏️'), h('div', { class: 'meta' }, h('b', null, 'Your own situation'), h('div', { class: 'small muted' }, 'Describe any scene to practise'))))));
}

function customSheet() {
  const t = h('input', { class: 'field', placeholder: 'E.g. Returning a jacket at a shop' });
  sheet(h('div', { class: 'col gap12' }, h('h2', null, 'Your own situation'), t,
    h('button', { class: 'btn', onclick: () => {
      const txt = t.value.trim(); if (!txt) return;
      const id = 'c' + Date.now();
      (S().customScenarios || (S().customScenarios = [])).unshift({ id, em: '✏️', t: txt, d: 'Your situation', prompt: `Role-play this situation with the learner, playing the natural Norwegian counterpart: ${txt}` });
      S().customScenarios = S().customScenarios.slice(0, 10); save();
      closeSheet(); location.hash = '#/chat/' + id;
    } }, 'Start')));
  setTimeout(() => t.focus(), 100);
}

export function chat(v, id) {
  const sc = allScenarios().find((s) => s.id === id) || SCENARIOS[0];
  const hist = S().chats[sc.id] || (S().chats[sc.id] = []);
  const list = h('div', { class: 'chat' });
  let alive = true;
  const hfBtn = h('button', { class: 'iconbtn' + (settings().handsFree ? ' on' : ''), title: 'Hands-free', onclick: () => {
    setSetting('handsFree', !settings().handsFree); hfBtn.classList.toggle('on', settings().handsFree);
    toast(settings().handsFree ? 'Hands-free on: she speaks, then listens to you' : 'Hands-free off');
    if (settings().handsFree && !busy) startMic();
  } }, '🎧');
  v.append(header(sc.em + '  ' + sc.t, { back: () => (location.hash = '#/talk'), right: h('div', { class: 'row gap6' }, voiceOk() ? hfBtn : null, h('button', { class: 'iconbtn', title: 'New conversation', onclick: () => { S().chats[sc.id] = []; save(); location.reload(); } }, icon('repeat'))) }));
  v.append(list);

  const draw = () => {
    list.replaceChildren(...hist.map(msgEl));
    window.scrollTo(0, document.body.scrollHeight);
  };
  function msgEl(m) {
    if (m.role === 'user') {
      return h('div', { class: 'col gap4', style: { alignItems: 'flex-end' } },
        h('div', { class: 'msg me' }, m.text),
        m.correction ? h('div', { class: 'msg ai fixmsg' },
          h('div', { class: 'fix', style: { marginTop: 0 } }, h('b', null, 'Better: '), tappable(m.correction.better), h('button', { class: 'iconbtn sm', style: { display: 'inline-grid', verticalAlign: 'middle', marginLeft: '6px' }, onclick: () => speak(m.correction.better) }, icon('sound')), h('div', { class: 'mt8 small' }, m.correction.why))) : null);
    }
    const en = h('div', { class: 'en hide' }, m.reply_en || '');
    return h('div', { class: 'msg ai' }, tappable(m.reply, { tag: 'div' }), en,
      m.words?.length ? h('div', { class: 'row wrap gap6 mt8' }, ...m.words.map((w) => h('button', { class: 'chip', style: { height: '28px', fontSize: '13px' }, onclick: (e) => { addCustom({ base: w.w, en: w.en, ex: m.reply }); e.currentTarget.classList.add('on'); } }, '+ ' + w.w + ' · ' + w.en))) : null,
      h('div', { class: 'acts' },
        h('button', { onclick: () => speak(m.reply) }, icon('sound'), 'Play'),
        h('button', { onclick: () => speak(m.reply, { slow: true }) }, '🐢 Slow'),
        h('button', { onclick: () => en.classList.toggle('hide') }, icon('translate'), 'English')));
  }

  const typing = h('div', { class: 'msg ai' }, h('div', { class: 'typing' }, h('i'), h('i'), h('i')));
  let busy = false;
  const turn = async (text) => {
    if (!hasAI()) return toast('Add a free Gemini key in Settings first');
    busy = true;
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
      busy = false;
      if (settings().autoplay || settings().handsFree) {
        await speak(r.reply);
        if (alive && settings().handsFree && voiceOk()) startMic();
      }
    } catch (e) {
      typing.remove();
      busy = false;
      list.appendChild(h('div', { class: 'msg ai', style: { color: 'var(--bad)' } }, e.message, h('div', { class: 'acts' }, h('button', { onclick: (ev) => { ev.currentTarget.closest('.msg').remove(); if (text != null) hist.pop(); turn(text); } }, icon('repeat'), 'Try again'))));
    }
  };

  // ---- composer ----
  const ta = h('textarea', { rows: 1, placeholder: 'Skriv på norsk…', lang: 'nb', autocapitalize: 'sentences', oninput: () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; } });
  const send = () => { const t = ta.value.trim(); if (!t || busy) return; ta.value = ''; ta.style.height = ''; turn(t); };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });

  function voiceOk() { return (hasGemini() && canRecord()) || canListen(); }
  let rec = null;
  const meter = h('i', { class: 'lvl' });
  const mic = h('button', { class: 'send mic', 'aria-label': 'Speak', onclick: () => (rec ? stopMic() : startMic()) }, icon('mic'), meter);
  async function startMic() {
    if (rec || busy) return;
    stopSpeaking();
    if (hasGemini() && canRecord()) {
      try {
        let heard = false, quietSince = 0;
        const r = await record({
          onLevel: (x) => {
            meter.style.transform = `scale(${1 + Math.min(1, x * 3)})`;
            if (!settings().handsFree) return;
            if (x > 0.08) { heard = true; quietSince = 0; }
            else if (heard) { if (!quietSince) quietSince = Date.now(); else if (Date.now() - quietSince > 1400) stopMic(); }
          },
        });
        rec = { kind: 'rec', r };
        mic.classList.add('on');
        ta.placeholder = 'Listening… tap the mic when you finish';
      } catch (e) { toast('Microphone: ' + (e.message || e.name)); }
      return;
    }
    if (canListen()) {
      const before = ta.value;
      mic.classList.add('on');
      const ctl = listen({
        onResult: (t, fin) => { ta.value = (before ? before + ' ' : '') + t; if (fin && settings().handsFree) setTimeout(send, 300); },
        onError: (e) => toast('Mic: ' + (e.error || e.message)),
        onEnd: () => { rec = null; mic.classList.remove('on'); },
      });
      rec = { kind: 'sr', ctl };
      return;
    }
    toast('Voice needs a free Gemini key (Settings → AI)');
  }
  async function stopMic() {
    if (!rec) return;
    const cur = rec; rec = null;
    mic.classList.remove('on'); meter.style.transform = '';
    if (cur.kind === 'sr') { cur.ctl.stop(); return; }
    const { blob, ms } = await cur.r.stop();
    ta.placeholder = 'Skriv på norsk…';
    if (ms < 500 || blob.size < 1500) return;
    ta.value = ''; ta.placeholder = 'Writing down what you said…';
    try {
      const text = await transcribe(blob);
      ta.placeholder = 'Skriv på norsk…';
      if (!text) { toast('I did not catch that, try again'); if (settings().handsFree) startMic(); return; }
      ta.value = text;
      send();
    } catch (e) { ta.placeholder = 'Skriv på norsk…'; toast(e.message, 3500); }
  }

  const help = h('button', { class: 'send', style: { background: 'var(--s2)', color: 'var(--tx)' }, 'aria-label': 'Help me answer', onclick: async () => {
    const box = h('div', { class: 'col gap12' }, h('h2', null, 'Ideas for your answer'), spinner());
    sheet(box);
    try {
      const opts = await suggestReplies(sc, hist);
      box.replaceChildren(h('h2', null, 'Ideas for your answer'), h('div', { class: 'small muted' }, 'Tap one to use it. Better: say it out loud first.'),
        ...opts.map((o) => h('div', { class: 'card tap col gap4', onclick: () => { ta.value = o.no; closeSheet(); ta.focus(); } },
          h('div', { class: 'row between' }, h('b', null, o.no), h('button', { class: 'iconbtn sm', onclick: (e) => { e.stopPropagation(); speak(o.no); } }, icon('sound'))),
          h('div', { class: 'small muted' }, o.en))));
    } catch (e) { box.replaceChildren(h('div', { class: 'small', style: { color: 'var(--bad)' } }, e.message)); }
  } }, '💡');

  const comp = h('div', { class: 'composer' }, h('div', { class: 'in' }, help, ta, voiceOk() ? mic : null, h('button', { class: 'send', onclick: send }, icon('send'))));
  document.body.appendChild(comp);

  draw();
  if (!hist.length) turn(null);
  return () => { alive = false; if (rec) { if (rec.kind === 'rec') rec.r.cancel(); else rec.ctl.stop(); } stopSpeaking(); comp.remove(); };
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
