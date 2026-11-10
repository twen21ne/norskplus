// Merges data/vocab/*.json into data/vocab.json with ids, dedupes by word.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'data', 'vocab');
const order = ['essentials','politeness','questions','numbers','people','food','time','home','feelings','verbs','adjectives','connectors','city','shopping','weather','body','clothing','cooking','travel','work','digital','school','jobs','sport','leisure','animals','nature','money'];
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
files.sort((a, b) => order.indexOf(a.replace('.json','')) - order.indexOf(b.replace('.json','')));
const seen = new Map(); const out = []; let dups = 0, bad = 0;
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
    out.push({ id, t, _i: i, w: w.w, en: w.en, pos: w.pos, ...(w.art ? { art: w.art } : {}), ...(w.forms ? { forms: w.forms } : {}), lvl: w.lvl || 2, ex: w.ex || '', exEn: w.exEn || '', cloze: w.cloze || '' });
  });
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'vocab.json'), JSON.stringify(out));
console.log(`vocab.json: ${out.length} words from ${files.length} topics (dups skipped ${dups}, bad ${bad})`);
