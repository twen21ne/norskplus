// Merges data/vocab/*.json into data/vocab.json with ids, dedupes by word + part of speech,
// and adds a usefulness rank from a Norwegian frequency list (gen/no_50k.txt, if present).
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'data', 'vocab');
const order = ['essentials','politeness','questions','numbers','people','food','time','home','feelings','verbs','adjectives','connectors','city','shopping','weather','body','clothing','cooking','travel','work','digital','school','jobs','sport','leisure','animals','nature','money','health','housing','society','relationships','opinions','media','car','actions','describing'];
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
files.sort((a, b) => order.indexOf(a.replace('.json','')) - order.indexOf(b.replace('.json','')));
const freqFile = path.join(__dirname, '..', 'gen', 'no_50k.txt');
const freq = new Map();
if (fs.existsSync(freqFile)) fs.readFileSync(freqFile, 'utf8').split('\n').forEach((l, i) => { const w = l.split(' ')[0]; if (w && !freq.has(w)) freq.set(w, i + 1); });
const rankOf = (w) => {
  const forms = [w.w, ...String(w.forms || '').split(/[,;]/)].map((x) => x.trim().toLowerCase().replace(/^(har|er)\s+/, '')).filter((x) => x && x !== '–');
  let r = Infinity;
  for (const f of forms) for (const part of f.split(/\s+/)) if (freq.has(part)) r = Math.min(r, freq.get(part));
  return Number.isFinite(r) ? r : 0;
};
const seen = new Map(); const out = []; const prompts = {}; let dups = 0, bad = 0;
for (const f of files) {
  const t = f.replace('.json', '');
  let arr; try { arr = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { console.error('BAD JSON', f, e.message); continue; }
  arr.forEach((w, i) => {
    if (!w.w || !w.en) { bad++; return; }
    const key = w.w.toLowerCase() + '|' + (w.pos || '');
    if (seen.has(key)) { dups++; return; }
    seen.set(key, 1);
    if (w.cloze && !(w.ex || '').includes(w.cloze)) w.cloze = '';
    const slug = w.w.toLowerCase().replace(/[^a-z0-9æøå]+/g, '-').replace(/^-|-$/g, '');
    let id = t + ':' + slug; let n = 2; while (out.some((x) => x.id === id)) id = t + ':' + slug + '-' + n++;
    const rank = rankOf(w);
    out.push({ id, t, _i: i, w: w.w, en: w.en, pos: w.pos, ...(w.art ? { art: w.art } : {}), ...(w.forms ? { forms: w.forms } : {}), lvl: w.lvl || 2, ex: w.ex || '', exEn: w.exEn || '', cloze: w.cloze || '', ...(rank ? { rank } : {}), ...(w.em ? { em: w.em } : {}) });
    if (w.img) prompts[id] = w.img;
  });
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'vocab.json'), JSON.stringify(out));
// picture ideas stay out of the app download; scripts/pictures.py reads them
fs.writeFileSync(path.join(__dirname, '..', 'gen', 'img-prompts.json'), JSON.stringify(prompts));
console.log(`vocab.json: ${out.length} words from ${files.length} topics (dups skipped ${dups}, bad ${bad}, ranked ${out.filter((x) => x.rank).length})`);
