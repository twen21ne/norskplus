// Validates vocab JSON files in data/vocab/.
// Usage: node scripts/validate-vocab.js [file1.json file2.json ...]
// With no args, validates every *.json in data/vocab.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'data', 'vocab');
const POS = ['noun', 'verb', 'adj', 'adv', 'pron', 'prep', 'conj', 'num', 'phrase', 'interj', 'det'];
const ARTS = ['en', 'ei', 'et'];
const REQUIRED = ['w', 'en', 'pos', 'lvl', 'ex', 'exEn', 'cloze'];

function countOccurrences(hay, needle) {
  if (!needle) return 0;
  let n = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
}

const args = process.argv.slice(2);
const files = args.length
  ? args.map(f => path.resolve(f))
  : fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => path.join(dir, f));

let errors = 0, warnings = 0, total = 0;
const seen = new Map(); // w -> topic

for (const file of files) {
  const topic = path.basename(file, '.json');
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    console.log(`ERROR ${topic}: invalid JSON: ${e.message}`); errors++; continue;
  }
  if (!Array.isArray(data)) { console.log(`ERROR ${topic}: not an array`); errors++; continue; }
  const local = new Set();
  data.forEach((e, idx) => {
    total++;
    const id = `${topic}[${idx}] "${e && e.w}"`;
    const err = m => { console.log(`ERROR ${id}: ${m}`); errors++; };
    const warn = m => { console.log(`WARN  ${id}: ${m}`); warnings++; };
    for (const k of REQUIRED) {
      if (e[k] === undefined || e[k] === null || e[k] === '') err(`missing ${k}`);
    }
    if (!POS.includes(e.pos)) err(`bad pos "${e.pos}"`);
    if (![1, 2, 3].includes(e.lvl)) err(`bad lvl "${e.lvl}"`);
    if (e.pos === 'noun') {
      if (!ARTS.includes(e.art)) err(`noun needs art en/ei/et (got "${e.art}")`);
      if (!e.forms) err('noun needs forms');
    } else if (e.art !== undefined) err('art only allowed on nouns');
    if (e.pos === 'verb' && !e.forms) err('verb needs forms');
    if (typeof e.ex === 'string' && typeof e.cloze === 'string') {
      const c = countOccurrences(e.ex, e.cloze);
      if (c !== 1) err(`cloze "${e.cloze}" occurs ${c}x in ex "${e.ex}"`);
      const words = e.ex.split(/\s+/).filter(Boolean).length;
      if (words < 3 || words > 10) warn(`ex has ${words} words`);
    }
    if (typeof e.w === 'string') {
      if (e.w !== e.w.trim()) err('w has surrounding whitespace');
      const key = e.w + '|' + e.pos; // same spelling with another part of speech is a different word
      if (local.has(key)) err('duplicate word within file');
      local.add(key);
      if (seen.has(key) && seen.get(key) !== topic) err(`duplicate word also in "${seen.get(key)}"`);
      else seen.set(key, topic);
    }
    if (e.pos === 'verb' && /^å /.test(e.w)) err('verb lemma must not start with "å"');
  });
  console.log(`${topic}: ${data.length} entries`);
}

console.log(`\n${files.length} files, ${total} entries, ${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
