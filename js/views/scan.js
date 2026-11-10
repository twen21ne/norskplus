import { h, icon, header, toast, spinner } from '../ui.js';
import { speak } from '../speech.js';
import { tappable, addCustom } from '../tap.js';
import { hasAI, scanImage } from '../ai.js';
import { S, award, addXp } from '../store.js';
import { norm } from '../data.js';

export function scan(v) {
  let stream = null;
  v.append(header('Scan', { back: () => (location.hash = '#/'), sub: 'Point at something and learn its name' }));
  if (!hasAI()) {
    v.append(h('a', { class: 'card tap col gap6', href: '#/settings' }, h('b', null, 'Scan needs a free Gemini key'), h('div', { class: 'small muted' }, 'Open Settings → AI and paste your key. Takes a minute.')));
    return;
  }
  const cam = h('div', { class: 'cam' });
  const results = h('div', { class: 'col gap12 mt16' });
  const fileCam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hide', onchange: (e) => fromFile(e.target.files[0]) });
  const fileLib = h('input', { type: 'file', accept: 'image/*', class: 'hide', onchange: (e) => fromFile(e.target.files[0]) });
  const btns = h('div', { class: 'grid2 mt12' },
    h('button', { class: 'btn ghost', onclick: () => fileCam.click() }, icon('camera'), 'Take photo'),
    h('button', { class: 'btn ghost', onclick: () => fileLib.click() }, icon('image'), 'From photos'));
  v.append(cam, btns, fileCam, fileLib, results);

  const startLive = async () => {
    results.replaceChildren();
    cam.style.aspectRatio = '3 / 4';
    if (!navigator.mediaDevices?.getUserMedia) return placeholder();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      const video = h('video', { autoplay: true, playsinline: true, muted: true });
      video.srcObject = stream;
      video.setAttribute('playsinline', '');
      const shutter = h('button', { class: 'shutter', 'aria-label': 'Capture', onclick: () => {
        const c = document.createElement('canvas');
        const s = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
        c.width = Math.round(video.videoWidth * s); c.height = Math.round(video.videoHeight * s);
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        stop();
        analyse(c);
      } });
      cam.replaceChildren(video, shutter);
    } catch (e) { placeholder(); }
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
    const s = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    analyse(c);
  }

  async function analyse(canvas) {
    const url = canvas.toDataURL('image/jpeg', 0.82);
    const img = h('img', { src: url, style: { objectFit: 'contain' } });
    const boxes = h('div', { class: 'boxes' });
    const busy = h('div', { class: 'busy' }, h('div', { class: 'col', style: { alignItems: 'center' } }, spinner(), 'Ser etter ting…'));
    cam.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
    cam.replaceChildren(img, boxes, busy);
    results.replaceChildren(h('button', { class: 'btn ghost', onclick: startLive }, icon('camera'), 'Scan again'));
    try {
      const r = await scanImage({ mime: 'image/jpeg', data: url.split(',')[1] });
      busy.remove();
      award('scan1'); addXp(3);
      const objs = (r.objects || []).filter((o) => o && o.no);
      const items = [];
      objs.forEach((o, i) => {
        const label = (o.art ? o.art + ' ' : '') + o.no;
        if (Array.isArray(o.box_2d) && o.box_2d.length === 4) {
          const [y0, x0, y1, x1] = o.box_2d.map((n) => Math.max(0, Math.min(1000, +n)) / 10);
          const box = h('div', { class: 'box', style: { left: x0 + '%', top: y0 + '%', width: (x1 - x0) + '%', height: (y1 - y0) + '%' } });
          const tag = h('button', { class: 'tag', style: { left: x0 + '%', top: Math.max(4, y0) + '%' }, onclick: () => { speak(label); items[i]?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, label);
          boxes.append(box, tag);
        }
        const id = 'u:' + norm(o.no);
        const it = h('div', { class: 'card col gap6' },
          h('div', { class: 'row between' }, h('div', null, h('span', { style: { fontSize: '20px', fontWeight: 650 } }, label), h('div', { class: 'muted' }, o.en)), h('button', { class: 'speakbtn', onclick: () => speak(label) }, icon('sound'))),
          o.forms ? h('div', { class: 'forms' }, o.forms) : null,
          o.ex ? h('div', { class: 'exsent' }, h('div', { class: 'row between' }, tappable(o.ex, { tag: 'div', cls: 'grow' }), h('button', { class: 'iconbtn', style: { width: '32px', height: '32px' }, onclick: () => speak(o.ex) }, icon('sound'))), o.exEn ? h('div', { class: 'small dim mt8' }, o.exEn) : null) : null,
          S().custom[id] ? h('span', { class: 'tiny', style: { color: 'var(--ok)' } }, 'In my words ✓') :
            h('button', { class: 'btn sm ghost', onclick: (e) => { addCustom({ base: o.no, art: o.art, pos: 'noun', en: o.en, forms: o.forms, ex: o.ex, exEn: o.exEn }); e.currentTarget.replaceWith(h('span', { class: 'tiny', style: { color: 'var(--ok)' } }, 'Added to my words ✓')); } }, icon('plus'), 'Learn this word'));
        items.push(it);
      });
      results.replaceChildren(
        r.scene_no ? h('div', { class: 'card col gap6' }, h('div', { class: 'row between' }, tappable(r.scene_no, { tag: 'div', cls: 'grow', }), h('button', { class: 'speakbtn', onclick: () => speak(r.scene_no) }, icon('sound'))), h('div', { class: 'small muted' }, r.scene_en || '')) : null,
        ...items,
        objs.length ? null : h('div', { class: 'empty' }, 'Nothing recognised. Try closer, with more light.'),
        h('button', { class: 'btn', onclick: startLive }, icon('camera'), 'Scan again'));
      if (objs[0]) speak((objs[0].art ? objs[0].art + ' ' : '') + objs[0].no);
    } catch (e) {
      busy.remove();
      toast(e.message, 4000);
      results.replaceChildren(h('div', { class: 'small', style: { color: 'var(--bad)' } }, e.message), h('button', { class: 'btn mt12', onclick: startLive }, 'Try again'));
    }
  }

  startLive();
  return stop;
}
