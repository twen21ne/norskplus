import { h, icon, $, closeSheet } from './ui.js';
import { loadAll } from './data.js';
import { S, save } from './store.js';
import * as Home from './views/home.js';
import * as Learn from './views/learn.js';
import * as Read from './views/read.js';
import * as Talk from './views/talk.js';
import * as Scan from './views/scan.js';

const TABS = [
  ['#/', 'home', 'Today'],
  ['#/learn', 'learn', 'Learn'],
  ['#/read', 'read', 'Read'],
  ['#/talk', 'talk', 'Talk'],
  ['#/me', 'me', 'Me'],
];

const routes = [
  [/^#?\/?$/, Home.home, 0],
  [/^#\/me$/, Home.me, 4],
  [/^#\/settings$/, Home.settingsView, 4],
  [/^#\/learn$/, Learn.learn, 1],
  [/^#\/topic\/(.+)$/, Learn.topicView, 1],
  [/^#\/words$/, Learn.words, 1],
  [/^#\/grammar$/, Learn.grammarList, 1],
  [/^#\/grammar\/(.+)$/, Learn.lesson, 1],
  [/^#\/phrases$/, Learn.phrases, 1],
  [/^#\/session(?:\?(.*))?$/, Learn.session, -1],
  [/^#\/read$/, Read.read, 2],
  [/^#\/story\/(.+)$/, Read.story, 2],
  [/^#\/dialogue\/(.+)$/, Read.dialogue, 2],
  [/^#\/mystory\/(.+)$/, Read.myStory, 2],
  [/^#\/paste$/, Read.paste, 2],
  [/^#\/talk$/, Talk.talk, 3],
  [/^#\/chat\/(.+)$/, Talk.chat, -1],
  [/^#\/write$/, Talk.write, 3],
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
  await loadAll();
  window.addEventListener('hashchange', route);
  route();
  S().lastSeen = Date.now(); save();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot();
