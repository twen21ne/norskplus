import { h, icon, $, closeSheet } from './ui.js';
import { loadAll } from './data.js';
import { S, save } from './store.js';
import * as Home from './views/home.js';
import * as Learn from './views/learn.js';
import * as Read from './views/read.js';
import * as Cards from './views/cards.js';
import * as Scan from './views/scan.js';
import * as Kurs from './views/kurs.js';
import * as Drill from './views/drill.js';
import { initAudio } from './speech.js';
import { loadPics } from './pics.js';

const TABS = [
  ['#/', 'home', 'Today'],
  ['#/kurs', 'book', 'Course'],
  ['#/read', 'read', 'Read'],
  ['#/cards', 'cards', 'Cards'],
  ['#/learn', 'learn', 'Learn'],
];

const routes = [
  [/^#?\/?$/, Home.home, 0],
  [/^#\/me$/, Home.me, 0],
  [/^#\/settings$/, Home.settingsView, 0],
  [/^#\/kurs$/, Kurs.kurs, 1],
  [/^#\/unit\/(.+)$/, Kurs.unit, 1],
  [/^#\/sec\/(.+)$/, Kurs.section, 1],
  [/^#\/learn$/, Learn.learn, 4],
  [/^#\/topic\/(.+)$/, Learn.topicView, 4],
  [/^#\/words$/, Learn.words, 4],
  [/^#\/grammar$/, Learn.grammarList, 4],
  [/^#\/grammar\/(.+)$/, Learn.lesson, 4],
  [/^#\/phrases$/, Learn.phrases, 4],
  [/^#\/session(?:\?(.*))?$/, Learn.session, -1],
  [/^#\/read$/, Read.read, 2],
  [/^#\/story\/(.+)$/, Read.story, 2],
  [/^#\/dialogue\/(.+)$/, Read.dialogue, 2],
  [/^#\/mystory\/(.+)$/, Read.myStory, 2],
  [/^#\/paste$/, Read.paste, 2],
  [/^#\/cards$/, Cards.cards, 3],
  [/^#\/deck(?:\?(.*))?$/, Cards.deck, -1],
  [/^#\/drill(?:\?(.*))?$/, Drill.drill, -1],
  [/^#\/scan$/, Scan.scan, 0],
];

function renderTabs(active) {
  const nav = $('#tabs');
  nav.classList.toggle('hide', active < 0);
  nav.replaceChildren(...TABS.map(([href, ic, label], i) => h('a', { href, class: i === active ? 'on' : '' }, icon(ic), label)));
}

let cleanup = null;
function route() {
  closeSheet();
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const hash = location.hash || '#/';
  const view = $('#view');
  view.className = 'view';
  for (const [re, fn, tab] of routes) {
    const m = hash.match(re);
    if (m) {
      renderTabs(tab);
      if (tab < 0) view.classList.add('full');
      view.replaceChildren();
      window.scrollTo(0, 0);
      const r = fn(view, ...m.slice(1).map((x) => (x == null ? x : decodeURIComponent(x))));
      if (typeof r === 'function') cleanup = r;
      return;
    }
  }
  location.hash = '#/';
}

async function boot() {
  $('#view').replaceChildren(h('div', { class: 'empty' }, 'Laster…'));
  await Promise.all([loadAll(), initAudio(), loadPics()]);
  window.addEventListener('hashchange', route);
  route();
  S().lastSeen = Date.now(); save();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadSW = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((reg) => reg.update()).catch(() => {});
    // new version installed -> reload once so you always run the latest app
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW && !reloaded) { reloaded = true; location.reload(); } });
  }
}
boot();
