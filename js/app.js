import * as S from './screens.js';
import * as Store from './store.js';

const root = document.getElementById('app');
const state = Store.load(localStorage);
let pick = {}; // taste answers not yet submitted
let shownRoute = null;
let ticking = null;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ---------- Where we are ---------- */
// Moves inside a bean replace the history entry, so the phone's Back button
// always returns to the bean list and never to a half-finished earlier step.

const route = () => location.hash.replace(/^#\/?/, '');
function go(to, replace = false) {
  if (route() === to) return render();
  if (replace) location.replace(`#/${to}`); else location.hash = `#/${to}`;
}
const stay = (bean) => { persist(); go(`bean/${bean.id}/${bean.at}`, true); };
const persist = () => {
  try { Store.save(localStorage, state); } catch { root.insertAdjacentHTML('afterbegin', '<p class="note" role="alert">Your phone couldn’t save that. Its storage may be full.</p>'); }
};

function current() {
  const [kind, id, ...rest] = route().split('/');
  const bean = kind === 'bean' ? state.beans.find((b) => b.id === id) : null;
  return { kind, bean, at: rest.join('/') };
}

/** A screen may only show when the bean has what that screen needs. */
function allowed(bean, at) {
  if (at === 'log') return Boolean(bean.draft);
  if (at === 'taste') return bean.phase === 'taste' && Boolean(Store.lastShot(bean));
  if (at === 'advice') return Boolean(Store.lastShot(bean)?.advice);
  if (at === 'burr') return Store.lastShot(bean)?.advice?.kind === 'burr';
  if (at === 'recipe') return Boolean(bean.recipe);
  const [name, n] = at.split('/');
  return at === 'history' || at === 'prep/quick'
    || (name in LENGTH && /^\d$/.test(n) && Number(n) < LENGTH[name]);
}
const LENGTH = { setup: S.SETUP.length, prep: S.PREP.length, pull: S.PULL.length + 1 };

/* ---------- Drawing ---------- */

const STAGES = ['Set up', 'Time', 'Taste', 'Recipe'];
function stage(bean, at) {
  if (at === 'recipe') return 3;
  if (at.startsWith('setup')) return 0;
  return bean.phase === 'time' ? 1 : 2;
}

const chevron = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>';
const top = (title, back, extra = '') => `<header><button class="icon" data-act="${back}" aria-label="Back">${chevron}</button><span>${title}</span>${extra || '<i></i>'}</header>`;

function beanScreen(bean, at) {
  const [name, n] = at.split('/');
  const i = Number(n);
  let body;
  if (at === 'prep/quick') body = S.quickPrep(bean) + nextButton('Ready to pull');
  else if (name === 'setup') body = S.SETUP[i](bean) + nextButton();
  else if (name === 'prep') body = S.PREP[i](bean) + nextButton();
  else if (name === 'pull') body = i === S.PULL.length ? S.timer(bean) : S.PULL[i](bean) + nextButton();
  else if (at === 'taste') body = S.taste(bean, pick);
  else body = S[at](bean);
  if (at === 'history') return `${top('Shot history', 'resume')}<main>${body}</main>`;
  const now = stage(bean, at);
  const bar = `<div class="stages" role="img" aria-label="Stage ${now + 1} of 4: ${STAGES[now]}">${STAGES.map((s, k) => `<span class="${k < now ? 'past' : k === now ? 'here' : ''}">${s}</span>`).join('')}</div>`;
  const list = at === 'recipe' ? '' : '<button class="text" data-act="history">History</button>';
  return `${top(S.esc(bean.name), stepBack(bean, at) ? 'back' : 'home', list)}${bar}<main>${body}</main>`;
}
const nextButton = (label = 'Next') => `<div class="foot"><button class="btn" data-act="next">${label}</button></div>`;

function stepBack(bean, at) {
  const [name, n] = at.split('/');
  const i = Number(n);
  if (bean.timer) return null;
  if (name === 'setup') return i ? `setup/${i - 1}` : null;
  if (name === 'prep') return i ? `prep/${i - 1}` : n === 'quick' ? null : bean.shots.length ? 'prep/quick' : `setup/${LENGTH.setup - 1}`;
  if (name === 'pull') return i ? `pull/${i - 1}` : Store.roundShots(bean).length ? 'prep/quick' : `prep/${LENGTH.prep - 1}`;
  return null;
}
function stepNext(at) {
  if (at === 'prep/quick') return 'pull/0';
  const [name, n] = at.split('/');
  if (Number(n) + 1 < LENGTH[name]) return `${name}/${Number(n) + 1}`;
  return name === 'setup' ? 'prep/0' : 'pull/0';
}

function render() {
  const { kind, bean, at } = current();
  clearInterval(ticking);
  if (kind === 'bean') {
    if (!bean) return go('', true);
    if (!allowed(bean, at)) return go(`bean/${bean.id}/${allowed(bean, bean.at) ? bean.at : 'setup/0'}`, true);
  } else if (!['', 'new', 'about'].includes(kind)) return go('', true);

  const active = document.activeElement?.dataset ?? {};
  const here = route();
  if (kind === 'new') root.innerHTML = top('New beans', 'home') + S.newBeanForm(today());
  else if (kind === 'about') root.innerHTML = top('Settings', 'home') + S.about(state);
  else if (bean) root.innerHTML = beanScreen(bean, at);
  else root.innerHTML = S.home(state);

  if (here !== shownRoute) {
    if (shownRoute !== null) { const h = root.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
    scrollTo(0, 0);
    shownRoute = here;
  } else if (active.act) {
    const same = [...root.querySelectorAll(`[data-act="${active.act}"]`)].find((el) => el.dataset.k === active.k && el.dataset.v === active.v);
    (same ?? root.querySelector('.foot .btn'))?.focus({ preventScroll: true });
  }
  if (bean?.timer && at === `pull/${S.PULL.length}`) { tick(bean); ticking = setInterval(() => tick(bean), 100); }
  keepAwake(Boolean(bean) && /^(pull|prep)/.test(at));
}

function paintTheme() {
  const dark = state.theme === 'dark' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#15100d' : '#f5f0eb';
}

/* ---------- Timer and screen lock ---------- */
// The timer works from the clock time it started, so it stays right
// if the phone sleeps, switches apps or reloads the page.

const elapsed = (bean) => (Date.now() - bean.timer.start) / 1000;
function tick(bean) {
  const s = elapsed(bean);
  document.getElementById('time').textContent = Math.floor(s);
  document.getElementById('ring').setAttribute('stroke-dasharray', `${Math.min(s, 45)} 45`);
  document.getElementById('clock').classList.toggle('inzone', bean.phase === 'time' && s >= 30 && s <= 35);
}

let lock = null;
let wantLock = false;
async function keepAwake(want) {
  wantLock = want;
  if (!want) { lock?.release().catch(() => {}); lock = null; return; }
  if (lock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    const got = await navigator.wakeLock.request('screen');
    if (!wantLock || lock) { got.release().catch(() => {}); return; }
    lock = got;
    got.addEventListener('release', () => { if (lock === got) lock = null; });
  } catch { /* Low battery can refuse this. The timer still works. */ }
}
document.addEventListener('visibilitychange', () => { if (wantLock) keepAwake(true); });

/* ---------- Taps ---------- */

function ask(title, text, yes) {
  const box = document.getElementById('confirm');
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-text').textContent = text;
  document.getElementById('confirm-yes').textContent = yes;
  box.returnValue = '';
  box.showModal();
  return new Promise((done) => { box.addEventListener('close', () => done(box.returnValue === 'yes'), { once: true }); });
}

const RANGE = { time: [1, 120, 1], yield: [1, 120, 1] };
function nudge(bean, key, direction) {
  const [lo, hi, step] = RANGE[key];
  bean.draft[key] = Math.min(hi, Math.max(lo, Math.round(bean.draft[key]) + direction * step));
}

const ACTIONS = {
  new: () => go('new'),
  about: () => go('about'),
  home: () => go(''),
  open: (bean, el) => { const b = state.beans.find((x) => x.id === el.dataset.id); go(`bean/${b.id}/${b.at}`); },
  theme: (bean, el) => { state.theme = el.dataset.v; persist(); paintTheme(); render(); },

  next: (bean, el, at) => { bean.at = stepNext(at); stay(bean); },
  back: (bean, el, at) => { bean.at = stepBack(bean, at); stay(bean); },
  detail: (bean) => { bean.at = 'prep/0'; stay(bean); },
  history: (bean) => go(`bean/${bean.id}/history`, true),
  resume: (bean) => stay(bean),
  burr: (bean) => go(`bean/${bean.id}/burr`, true),
  'to-advice': (bean) => stay(bean),

  start: (bean) => { bean.timer = { start: Date.now(), firstDrip: null }; persist(); render(); },
  drip: (bean) => { bean.timer.firstDrip = Math.round(elapsed(bean)); persist(); render(); },
  stop: (bean) => {
    // Whole seconds, rounded down like the number on screen.
    bean.draft = { time: Math.min(120, Math.max(1, Math.floor(elapsed(bean)))), yield: bean.settings.yield, firstDrip: bean.timer.firstDrip };
    bean.timer = null;
    bean.at = 'log';
    stay(bean);
  },
  minus: (bean, el) => { nudge(bean, el.dataset.k, -1); persist(); render(); },
  plus: (bean, el) => { nudge(bean, el.dataset.k, 1); persist(); render(); },
  discard: (bean) => { bean.draft = null; bean.at = 'prep/quick'; stay(bean); },
  log: (bean) => { pick = {}; Store.logShot(bean, bean.draft, state.burr); stay(bean); },

  'to-taste': (bean) => { pick = {}; bean.at = 'taste'; stay(bean); },
  pick: (bean, el) => { pick[el.dataset.k] = el.dataset.v; render(); },
  tasted: (bean) => { Store.logTaste(bean, pick.extraction, pick.strength); pick = {}; stay(bean); },
  follow: (bean) => { Store.followAdvice(state, bean); stay(bean); },
  temp: (bean) => { Store.useTemperature(bean); persist(); render(); scrollTo(0, 0); },
  undo: (bean) => { pick = {}; Store.undoShot(state, bean); stay(bean); },
  keep: (bean) => { Store.saveRecipe(bean); stay(bean); },
  again: (bean) => { bean.at = 'prep/quick'; stay(bean); },
  restart: async (bean) => {
    if (!await ask('Start over with these beans?', 'You’ll go back to grind 15 and 36 g. Your past shots stay in the history.', 'Start over')) return;
    Store.startOver(bean); stay(bean);
  },
  remove: async (bean) => {
    if (!await ask(`Delete ${bean.name}?`, 'This erases the recipe and every shot for these beans. It can’t be undone.', 'Delete')) return;
    state.beans = state.beans.filter((b) => b !== bean); persist(); go('', true);
  },
};

root.addEventListener('click', (event) => {
  const el = event.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const { bean, at } = current();
  ACTIONS[el.dataset.act](bean, el, at);
});

root.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const name = form.get('name').trim();
  const roastedOn = form.get('roastedOn');
  const error = !name ? 'Give these beans a name so you can find them later.'
    : roastedOn > today() ? 'That roast date is in the future. Check the year.' : '';
  document.getElementById('error').textContent = error;
  if (error) return;
  const bean = Store.newBean({ name, roast: form.get('roast'), roastedOn });
  state.beans.push(bean);
  stay(bean);
  navigator.storage?.persist?.(); // ask the browser not to clear this under pressure
});

addEventListener('hashchange', render);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintTheme);
paintTheme();
render();
navigator.serviceWorker?.register('./sw.js').catch(() => {});
