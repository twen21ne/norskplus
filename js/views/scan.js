import { h, icon, header, toast, spinner } from '../ui.js';
import { speak, stopSpeaking } from '../speech.js';
import { tappable, addCustom } from '../tap.js';
import { hasGemini, scanImage, scanText } from '../ai.js';
import { S, save, award, addXp } from '../store.js';
import { norm } from '../data.js';

export function scan(v) {
  let stream = null;
  let mode = S().scanMode || 'objects';
  v.append(header('Scan', { back: () => (location.hash = '#/'), sub: 'Point at things or Norwegian text' }));
  if (!hasGemini()) {
    v.append(h('a', { class: 'card tap col gap6', href: '#/settings' }, h('b', null, 'Scan needs a free Gemini key'), h('div', { class: 'small muted' }, 'Open Settings → AI and paste your key. Takes a minute.')));
    return;
  }
  const seg = h('div', { class: 'seg', style: { width: '100%' } });
  const drawSeg = () => seg.replaceChildren(
    h('button', { class: mode === 'objects' ? 'on' : '', style: { flex: 1 }, onclick: () => { mode = 'objects'; S().scanMode = mode; save(); drawSeg(); } }, '📦 Things'),
    h('button', { class: mode === 'text' ? 'on' : '', style: { flex: 1 }, onclick: () => { mode = 'text'; S().scanMode = mode; save(); drawSeg(); } }, '📝 Read text'));
  drawSeg();
  const cam = h('div', { class: 'cam mt12' });
  const results = h('div', { class: 'col gap12 mt16' });
  const fileCam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hide', onchange: (e) => fromFile(e.target.files[0]) });
  const fileLib = h('input', { type: 'file', accept: 'image/*', class: 'hide', onchange: (e) => fromFile(e.target.files[0]) });
  const btns = h('div', { class: 'grid2 mt12' },
    h('button', { class: 'btn ghost', onclick: () => fileCam.click() }, icon('camera'), 'Take photo'),
    h('button', { class: 'btn ghost', onclick: () => fileLib.click() }, icon('image'), 'From photos'));
  v.append(seg, cam, btns, fileCam, fileLib, results);

  const showRecent = () => {
    const rs = (S().scans || []).slice(0, 8);
    if (!rs.length) return;
    results.replaceChildren(h('div', { class: 'label' }, 'Recent scans'), h('div', { class: 'recent' }, ...rs.map((r) => h('button', { class: 'rscan', onclick: () => showSaved(r) },
      r.thumb ? h('img', { src: r.thumb }) : null, h('span', null, r.title || '')))));
  };

  const startLive = async () => {
    results.replaceChildren();
    cam.style.aspectRatio = '3 / 4';
    if (!navigator.mediaDevices?.getUserMedia) { placeholder(); showRecent(); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1600 } }, audio: false });
      const video = h('video', { autoplay: true, playsinline: true, muted: true });
      video.srcObject = stream;
      video.setAttribute('playsinline', '');
      const shutter = h('button', { class: 'shutter', 'aria-label': 'Capture', onclick: () => {
        const c = document.createElement('canvas');
        const max = mode === 'text' ? 1600 : 1024;
        const s = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
        c.width = Math.round(video.videoWidth * s); c.height = Math.round(video.videoHeight * s);
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        stop();
        analyse(c);
      } });
      cam.replaceChildren(video, shutter);
    } catch (e) { placeholder(); }
    showRecent();
  };
  const placeholder = () => {
    cam.replaceChildren(h('div', { class: 'busy', style: { background: 'var(--s1)', color: 'var(--tx2)', padding: '24px', textAlign: 'center' } }, 'Camera preview is not available here. Use “Take photo” below.'));
  };
  const stop = () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } };

  async function fromFile(f) {
    if (!f) return;
    stop();
    const img = new Image();
    img.src = URL.createObjectURL(f);
    await img.decode().catch(() => {});
    const c = document.createElement('canvas');
    const max = mode === 'text' ? 1600 : 1024;
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    analyse(c);
  }

  function thumbOf(canvas) {
    const t = document.createElement('canvas');
    const s = 160 / Math.max(canvas.width, canvas.height);
    t.width = Math.round(canvas.width * s); t.height = Math.round(canvas.height * s);
    t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
    return t.toDataURL('image/jpeg', 0.6);
  }
  function remember(entry) {
    S().scans = [entry, ...(S().scans || [])].slice(0, 12); save();
  }

  async function analyse(canvas) {
    const url = canvas.toDataURL('image/jpeg', 0.85);
    const img = h('img', { src: url, style: { objectFit: 'contain' } });
    const boxes = h('div', { class: 'boxes' });
    const busy = h('div', { class: 'busy' }, h('div', { class: 'col', style: { alignItems: 'center' } }, spinner(), mode === 'text' ? 'Leser teksten…' : 'Ser etter ting…'));
    cam.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    cam.replaceChildren(img, boxes, busy);
    results.replaceChildren();
    try {
      if (mode === 'text') {
        const r = await scanText({ mime: 'image/jpeg', data: url.split(',')[1] });
        busy.remove();
        award('scan1'); addXp(3);
        remember({ t: Date.now(), mode: 'text', thumb: thumbOf(canvas), title: r.kind || 'Text', r });
        renderText(r);
      } else {
        const r = await scanImage({ mime: 'image/jpeg', data: url.split(',')[1] });
        busy.remove();
        award('scan1'); addXp(3);
        const objs = (r.objects || []).filter((o) => o && o.no);
        remember({ t: Date.now(), mode: 'objects', thumb: thumbOf(canvas), title: objs.slice(0, 2).map((o) => o.no).join(', '), r });
        renderObjects(r, boxes);
      }
    } catch (e) {
      busy.remove();
      toast(e.message, 4000);
      results.replaceChildren(h('div', { class: 'small', style: { color: 'var(--bad)' } }, e.message), h('button', { class: 'btn mt12', onclick: startLive }, 'Try again'));
    }
  }

  function wordCard(o) {
    const label = (o.art ? o.art + ' ' : '') + o.no;
    const id = 'u:' + norm(o.no);
    return h('div', { class: 'card col gap6' },
      h('div', { class: 'row between' }, h('div', null, h('span', { style: { fontSize: '20px', fontWeight: 650 } }, label), h('div', { class: 'muted' }, o.en)), h('button', { class: 'speakbtn', onclick: () => speak(label) }, icon('sound'))),
      o.forms ? h('div', { class: 'forms' }, o.forms) : null,
      o.ex ? h('div', { class: 'exsent' }, h('div', { class: 'row between' }, tappable(o.ex, { tag: 'div', cls: 'grow' }), h('button', { class: 'iconbtn sm', onclick: () => speak(o.ex) }, icon('sound'))), o.exEn ? h('div', { class: 'small dim mt8' }, o.exEn) : null) : null,
      S().custom[id] ? h('span', { class: 'tiny', style: { color: 'var(--ok)' } }, 'In my words ✓') :
        h('button', { class: 'btn sm ghost', onclick: (e) => { addCustom({ base: o.no, art: o.art, pos: 'noun', en: o.en, forms: o.forms, ex: o.ex, exEn: o.exEn }); e.currentTarget.replaceWith(h('span', { class: 'tiny', style: { color: 'var(--ok)' } }, 'Added to my words ✓')); } }, icon('plus'), 'Learn this word'));
  }

  function renderObjects(r, boxes) {
    const objs = (r.objects || []).filter((o) => o && o.no);
    const items = [];
    const tags = [];
    objs.forEach((o, i) => {
      const label = (o.art ? o.art + ' ' : '') + o.no;
      if (boxes && Array.isArray(o.box_2d) && o.box_2d.length === 4) {
        const [y0, x0, y1, x1] = o.box_2d.map((n) => Math.max(0, Math.min(1000, +n)) / 10);
        const box = h('div', { class: 'box', style: { left: x0 + '%', top: y0 + '%', width: (x1 - x0) + '%', height: (y1 - y0) + '%' } });
        const tag = h('button', { class: 'tag', style: { left: x0 + '%', top: Math.max(4, y0) + '%' }, onclick: () => { speak(label); items[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, label);
        tags.push({ tag, o, box });
        boxes.append(box, tag);
      }
      items.push(wordCard(o));
    });
    const newOnes = objs.filter((o) => !S().custom['u:' + norm(o.no)]);
    results.replaceChildren(
      r.scene_no ? h('div', { class: 'card col gap6' }, h('div', { class: 'row between' }, tappable(r.scene_no, { tag: 'div', cls: 'grow' }), h('button', { class: 'speakbtn', onclick: () => speak(r.scene_no) }, icon('sound'))), h('div', { class: 'small muted' }, r.scene_en || '')) : null,
      objs.length > 1 ? h('div', { class: 'grid2' },
        tags.length > 1 ? h('button', { class: 'btn ghost sm', onclick: () => quiz(tags) }, icon('bolt'), 'Quiz me') : h('span'),
        newOnes.length ? h('button', { class: 'btn ghost sm', onclick: (e) => { newOnes.forEach((o) => addCustom({ base: o.no, art: o.art, pos: 'noun', en: o.en, forms: o.forms, ex: o.ex, exEn: o.exEn, silent: true })); e.currentTarget.replaceWith(h('div', { class: 'small center', style: { color: 'var(--ok)' } }, `${newOnes.length} words added ✓`)); } }, icon('plus'), 'Learn all') : h('span')) : null,
      ...items,
      objs.length ? null : h('div', { class: 'empty' }, 'Nothing recognised. Try closer, with more light.'),
      h('button', { class: 'btn', onclick: startLive }, icon('camera'), 'Scan again'));
    if (objs[0]) speak((objs[0].art ? objs[0].art + ' ' : '') + objs[0].no);
  }

  // tap the right thing in the photo
  function quiz(tags) {
    const order = tags.slice().sort(() => Math.random() - 0.5);
    let k = 0, ok = 0;
    const q = h('div', { class: 'card col gap6 quizbar' });
    results.prepend(q);
    tags.forEach((t) => { t.tag.classList.add('hidden-label'); });
    const ask = () => {
      if (k >= order.length) {
        tags.forEach((t) => { t.tag.classList.remove('hidden-label'); t.tag.onclick = () => speak((t.o.art ? t.o.art + ' ' : '') + t.o.no); });
        q.replaceChildren(h('b', null, `${ok}/${order.length} right ${ok === order.length ? '🎉' : ''}`));
        return;
      }
      const t = order[k];
      const label = (t.o.art ? t.o.art + ' ' : '') + t.o.no;
      q.replaceChildren(h('div', { class: 'small dim' }, `Tap it in the photo · ${k + 1}/${order.length}`), h('div', { class: 'row between' }, h('b', { style: { fontSize: '20px' } }, label), h('button', { class: 'iconbtn sm', onclick: () => speak(label) }, icon('sound'))));
      speak(label);
      tags.forEach((x) => { x.tag.onclick = () => {
        const good = x === t;
        x.box.classList.add(good ? 'okbox' : 'badbox');
        setTimeout(() => x.box.classList.remove('okbox', 'badbox'), 700);
        if (good) { ok++; addXp(1); }
        else t.box.classList.add('okbox');
        setTimeout(() => { t.box.classList.remove('okbox'); k++; ask(); }, good ? 600 : 1300);
      }; });
    };
    cam.scrollIntoView({ behavior: 'smooth' });
    ask();
  }

  function renderText(r) {
    const lines = (r.lines || []).filter((l) => l && l.no);
    const box = h('div', { class: 'card reader' });
    for (const l of lines) {
      const en = h('div', { class: 'en hide' }, l.en || '');
      const enBtn = h('button', { class: 'iconbtn sm en-btn', onclick: () => { en.classList.toggle('hide'); enBtn.classList.toggle('on'); } }, 'EN');
      box.append(h('div', { class: 'sent' }, h('div', { class: 'row', style: { alignItems: 'flex-start' } }, tappable(l.no, { tag: 'div', cls: 'no grow' }),
        h('div', { class: 'row gap4', style: { flex: 'none' } }, h('button', { class: 'iconbtn sm', onclick: () => speak(l.no) }, icon('sound')), enBtn)), en));
    }
    results.replaceChildren(
      r.summary ? h('div', { class: 'card col gap6' }, h('div', { class: 'small', style: { color: 'var(--ac)', fontWeight: 650 } }, (r.kind || 'TEXT').toUpperCase()), h('div', null, r.summary)) : null,
      lines.length ? box : h('div', { class: 'empty' }, 'No Norwegian text found. Try closer and sharper.'),
      r.words?.length ? h('div', { class: 'card col gap6' }, h('b', null, 'Useful words'), h('div', { class: 'row wrap gap6' }, ...r.words.map((w) => h('button', { class: 'chip', onclick: (e) => { addCustom({ base: w.w, en: w.en }); e.currentTarget.classList.add('on'); } }, '+ ' + w.w + ' · ' + w.en)))) : null,
      h('button', { class: 'btn', onclick: startLive }, icon('camera'), 'Scan again'));
  }

  function showSaved(e) {
    stop();
    cam.style.aspectRatio = '';
    cam.replaceChildren(h('img', { src: e.thumb, style: { objectFit: 'contain', width: '100%', filter: 'blur(0.3px)' } }));
    if (e.mode === 'text') renderText(e.r); else renderObjects(e.r, null);
    results.prepend(h('div', { class: 'small dim' }, new Date(e.t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
  }

  startLive();
  return () => { stop(); stopSpeaking(); };
}
