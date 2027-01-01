// What each screen says. Every function returns HTML; app.js handles the taps.
import {
  DOSE, GRIND_MIN, GRIND_MAX, TIME_MIN, TIME_MAX,
  freshness, firstFlow, canTryTemp,
} from './logic.js';
import { roundShots, lastShot } from './store.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const g = (n) => `${Math.round(n)} g`;
const secs = (n) => `${Math.round(n)} s`;
const date = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const tempText = (n) => (n === 0 ? 'Default' : `${Math.abs(n)} step${Math.abs(n) > 1 ? 's' : ''} ${n > 0 ? 'warmer' : 'cooler'}`);
export const ROASTS = { light: 'Light', medium: 'Medium', dark: 'Dark', unsure: 'Not sure' };

const btn = (act, label, cls = '') => `<button class="btn ${cls}" data-act="${act}">${label}</button>`;
const list = (items) => `<ol class="steps">${items.map((i) => `<li><div>${i}</div></li>`).join('')}</ol>`;
const note = (text) => `<p class="note">${text}</p>`;

/** The one repeated picture: the machine's 30 grind settings, finest to coarsest. */
export function dial(value, from = null) {
  const at = (n) => 135 + ((n - GRIND_MIN) / (GRIND_MAX - GRIND_MIN)) * 270;
  const lo = Math.min(value, from ?? value);
  const hi = Math.max(value, from ?? value);
  let ticks = '';
  for (let n = GRIND_MIN; n <= GRIND_MAX; n++) {
    const a = (at(n) * Math.PI) / 180;
    const [r1, r2] = n === value ? [70, 96] : [82, 94];
    const p = (r) => `${(110 + r * Math.cos(a)).toFixed(1)} ${(110 + r * Math.sin(a)).toFixed(1)}`;
    ticks += `<path class="${n === value ? 'now' : n >= lo && n <= hi ? 'moved' : ''}" d="M${p(r1)}L${p(r2)}"/>`;
  }
  const label = from === null ? `Grind setting ${value}` : `Grind setting, from ${from} to ${value}`;
  return `<svg class="dial" viewBox="0 0 220 206" role="img" aria-label="${label}">${ticks}
    <text x="110" y="128" class="num">${value}</text>
    <text x="48" y="200" class="end">Fine</text><text x="172" y="200" class="end">Coarse</text></svg>`;
}

const big = (number, unit, sub = '') =>
  `<div class="big"><strong>${number}</strong><span>${unit}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;

const arrow = (from, to, label) =>
  `<div class="change"><span class="was">${from}</span><svg viewBox="0 0 24 24" aria-label="to"><path d="M4 12h15m-6-6 6 6-6 6"/></svg><strong>${to}</strong><small>${label}</small></div>`;

/* ---------- Home, new beans, about ---------- */

export function home(state) {
  if (!state.beans.length) {
    return `<main class="hero">
      <h1>Let’s dial in your espresso.</h1>
      <p class="lead">One step at a time, from a brand new machine to a recipe you like.</p>
      <ul class="need"><li>Barista Pro</li><li>A scale</li><li>Fresh whole beans</li></ul>
      <p>Expect to use up a few shots of coffee the first time. It’s normal, and it gets much faster.</p>
      <div class="foot">${btn('new', 'Start with your beans')}${btn('about', 'Settings', 'quiet')}</div></main>`;
  }
  const cards = [...state.beans].reverse().map((b) => {
    const r = b.recipe;
    const count = roundShots(b).length;
    const line = b.at === 'recipe' && r
      ? `Grind ${r.grind} · ${DOSE} g in · ${g(r.yield)} out`
      : count ? `${count} shot${count > 1 ? 's' : ''} so far · ${b.phase === 'time' ? 'fixing the time' : 'fixing the taste'}` : 'Getting set up';
    return `<button class="bean" data-act="open" data-id="${b.id}"><span><b>${esc(b.name)}</b><small>${line}</small></span>
      <em>${b.at === 'recipe' ? 'Recipe' : 'Continue'}</em></button>`;
  }).join('');
  return `<main><h1>Your beans</h1><div class="beans">${cards}</div>
    <div class="foot">${btn('new', 'Add new beans')}${btn('about', 'Settings', 'quiet')}</div></main>`;
}

export function newBeanForm(today) {
  return `<main><h1>What beans are you using?</h1>
    <form id="bean" novalidate>
      <label class="field">Name<input name="name" maxlength="60" autocomplete="off" placeholder="For example, house blend"></label>
      <fieldset class="field"><legend>Roast level</legend><div class="seg four">${Object.entries(ROASTS).map(([k, v]) =>
    `<label><input type="radio" name="roast" value="${k}" ${k === 'medium' ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></fieldset>
      <label class="field">Roasted-on date<input type="date" name="roastedOn" max="${today}"><small>It’s usually printed on the bag. Leave it empty if you can’t find one.</small></label>
      <p class="error" role="alert" id="error"></p>
      <div class="foot"><button class="btn">Continue</button></div>
    </form></main>`;
}

export function about(state) {
  const themes = { auto: 'Match phone', light: 'Light', dark: 'Dark' };
  return `<main><h1>Settings</h1>
    <h2>Appearance</h2><div class="seg">${Object.entries(themes).map(([k, v]) =>
    `<button data-act="theme" data-v="${k}" aria-pressed="${state.theme === k}"><span>${v}</span></button>`).join('')}</div>
    <h2>Where the advice comes from</h2>
    <p>The Breville Barista Pro manual, and the Lifestyle Lab video “How to Dial In Breville Barista Pro”.</p>
    <p>Neither one says how far to move each time. Those amounts are this app’s choice: 1 to 3 grind settings when the time is off, 1 setting for body, and up to 4 g of yield for sour or bitter.</p>
    <h2>Your data</h2><p>Your beans and shots are saved only on this phone. Clearing your browser’s site data erases them.</p></main>`;
}

/* ---------- Setup, prep and pull steps ---------- */

function freshNote(bean) {
  const { state, days } = freshness(bean.roastedOn);
  if (state === 'early') return note(`These were roasted ${days === 0 ? 'today' : `${days} day${days > 1 ? 's' : ''} ago`}. The manual suggests waiting until day 5, so your settings may shift as they rest.`);
  if (state === 'old') return note(`These were roasted ${days} days ago, past the manual’s 20-day window. They may pour fast and taste flat, so fresher beans will be easier to dial in.`);
  return '';
}

export const SETUP = [
  (bean) => `<h1>Get the machine ready</h1>${freshNote(bean)}${list([
    'Fill the water tank and switch the machine on.',
    '<b>First time ever?</b> The screen shows FLUSH and the 1 CUP button lights up. Press it and wait for the countdown.',
    'Wait until the screen says READY.'])}`,
  () => `<h1>Choose the basket</h1>${list([
    'Take the larger, 2-cup basket with a <b>single wall</b>. It has many small holes across the bottom.',
    'Press it into the portafilter, the handle that holds the coffee.',
    'Press FILTER SIZE until the screen shows the double basket.'])}
    ${note('The dual-wall basket is for coffee that’s already ground. It won’t work well for dialing in.')}`,
  (bean) => `<h1>Set the grind to ${bean.settings.grind}</h1>${dial(bean.settings.grind)}
    <p>Turn the dial on the left side of the machine. This is the middle of the range and a good place to start.</p>`,
  () => `<h1>Warm everything up</h1>${list([
    'Lock in the empty portafilter and put a cup underneath.',
    'Press 1 CUP and let hot water run through.',
    'Empty the cup and dry the basket well.'])}`,
];

export const PREP = [
  () => `<h1>Weigh the beans</h1>${big(DOSE, 'grams of beans')}<p>Keep the hopper empty and pour in only these beans. This keeps every dose the same, which the grinder’s timer can’t do.</p>${note(`Near the end, add beans one or two at a time and stop as soon as the scale changes to ${DOSE}. Doing it the same way each time keeps your doses close.`)}`,
  () => `<h1>Grind it all</h1>${list([
    'Fit the dosing funnel and push the portafilter into the grinder cradle.',
    '<b>Press and hold</b> to grind.',
    'Let go when the hopper and grinder are empty.'])}`,
  () => `<h1>Settle and tamp</h1>${list([
    'Tap the portafilter gently 2 or 3 times to settle the coffee.',
    'Take off the funnel.',
    'Press down firmly and level, about 22 to 33 lb. Aim for the same push every time.'])}
    ${note('You weighed the beans, so skip the Razor trimming tool.')}`,
  () => `<h1>Rinse, then lock in</h1>${list([
    'Before you lock in the portafilter, press 1 CUP for a short flow of water.',
    'Press it again to stop.',
    'Lock the portafilter firmly into place.'])}`,
];

export function quickPrep(bean) {
  const { grind, yield: target, temp } = bean.settings;
  return `<h1>Get the next shot ready</h1>
    <div class="trio"><div><small>Grind</small><b>${grind}</b></div><div><small>Dose</small><b>${DOSE} g</b></div><div><small>Stop at</small><b>${target} g</b></div></div>
    ${temp ? `<p>Shot temperature: <b>${tempText(temp)}</b></p>` : ''}
    ${list([`Check the grind is on ${grind}.`, `Weigh ${DOSE} g of beans, stopping as soon as the scale changes to ${DOSE}, and pour them into the empty hopper.`, 'Grind until it’s all through.', 'Tap 2 or 3 times, then tamp the same way as before.', 'Run a short rinse, then lock in.'])}
    <button class="link" data-act="detail">Show me each step again</button>`;
}

export const PULL = [
  (bean) => `<h1>Switch on programming mode</h1><p>Do this before every shot, so the machine doesn’t stop early.</p>${list([
    'Press <b>MENU</b>.',
    'Turn the <b>GRIND AMOUNT</b> dial to the custom option for 2 cups.',
    'Press the dial to select it.'])}${bean.shots.length ? '' : note('Don’t press the 2 CUP button yet. That starts the shot.')}`,
  () => `<h1>Set up the scale</h1>${list([
    'Put the scale on the drip tray with your cup on top, under the spouts.',
    'Set the scale to zero.'])}${note('On the next screen you’ll press two buttons together: 2 CUP on the machine and Start here.')}`,
];

export function timer(bean) {
  const t = bean.timer;
  return `<h1 class="sr">Pull the shot</h1>
    <div class="clock ${t ? 'on' : ''}" id="clock"><svg viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="98"/>${bean.phase === 'time' ? '<circle class="zone" cx="110" cy="110" r="98" pathLength="45" stroke-dasharray="5 40" stroke-dashoffset="-30"/>' : ''}<circle class="run" id="ring" cx="110" cy="110" r="98" pathLength="45" stroke-dasharray="0 45"/></svg>
      <div><strong id="time">0</strong><span>seconds</span></div></div>
    <p class="stop-at">Stop at <b>${bean.settings.yield} g</b></p>
    <p class="hint">${t ? 'Watch the scale. At your number, press 2 CUP and Stop together.' : 'Press 2 CUP once on the machine and tap Start at the same moment.'}</p>
    <div class="foot">${t
    ? `${t.firstDrip == null ? btn('drip', 'First drip', 'soft') : `<p class="dripped">First drip at ${secs(t.firstDrip)}</p>`}${btn('stop', 'Stop', 'huge')}`
    : btn('start', 'Start', 'huge')}</div>`;
}

/* ---------- After the shot ---------- */

const stepper = (key, label, value, unit, sub) => `<div class="stepper"><div><b>${label}</b><small>${sub}</small></div>
  <div class="ctl"><button data-act="minus" data-k="${key}" aria-label="Lower ${label}">−</button><output>${value}<small> ${unit}</small></output><button data-act="plus" data-k="${key}" aria-label="Raise ${label}">+</button></div></div>`;

export function log(bean) {
  const d = bean.draft;
  return `<h1>How did it come out?</h1>
    ${stepper('time', 'Shot time', d.time, 's', 'Use the machine’s timer if it’s different')}
    ${stepper('yield', 'Coffee in the cup', Math.round(d.yield), 'g', `You were aiming for ${bean.settings.yield} g`)}
    <div class="foot">${btn('log', 'Save this shot')}${btn('discard', 'Something went wrong, pull it again', 'quiet')}</div>`;
}

export function taste(bean, pick) {
  const group = (key, title, options) => `<fieldset class="field"><legend>${title}</legend><div class="seg tall">${options.map(([v, l, s]) =>
    `<button data-act="pick" data-k="${key}" data-v="${v}" aria-pressed="${pick[key] === v}"><span>${l}</span><small>${s}</small></button>`).join('')}</div></fieldset>`;
  return `<h1>Take a sip</h1>
    ${group('extraction', 'How does it taste?', [['sour', 'Sour', 'Sharp, acidic'], ['ok', 'Just right', 'Balanced'], ['bitter', 'Bitter', 'Harsh, drying']])}
    ${group('strength', 'How does it feel?', [['watery', 'Watery', 'Thin, weak'], ['ok', 'Just right', 'Smooth'], ['muddy', 'Muddy', 'Thick, heavy']])}
    <div class="foot"><button class="btn" data-act="tasted" ${pick.extraction && pick.strength ? '' : 'disabled'}>See what to change</button>${btn('undo', 'Fix this shot’s numbers', 'quiet')}</div>`;
}

const ROAST_TIP = {
  light: 'Light roasts usually need a finer grind and a bigger yield.',
  dark: 'Dark roasts usually need a coarser grind and a smaller yield.',
};
const COMPLAINT = { sour: 'sour', bitter: 'bitter', watery: 'watery', muddy: 'muddy' };

export function advice(bean) {
  const shot = lastShot(bean);
  const a = shot.advice;
  const undo = btn('undo', 'Fix this shot’s numbers', 'quiet');
  const foot = (label, extra = '') => `<div class="foot">${btn('follow', label)}${extra}${undo}</div>`;
  const timed = shot.phase === 'time';
  const temp = !timed && canTryTemp(roundShots(bean)) && !['warmer', 'cooler', 'stuck'].includes(a.kind)
    ? btn('temp', 'I’m stuck, try temperature instead', 'quiet') : '';
  const next = a.next ? note(`It was ${COMPLAINT[a.next]} too. Change only the yield for now. If both are still there next time, you’ll adjust the grind.`) : '';
  const flow = timed && firstFlow(shot.firstDrip);
  const flowNote = flow ? note(`First drip came at ${secs(shot.firstDrip)}. ${flow === 'good' ? 'The manual calls 8 to 12 s balanced.' : `The manual looks for 8 to 12 s, so that was ${flow === 'early' ? 'quick' : 'slow'}.`} It’s only an extra check.`) : '';

  switch (a.kind) {
    case 'taste':
      return `<h1>${a.closest ? 'That’s as close as it gets' : 'Right on time'}</h1>${big(secs(shot.time).replace(' s', ''), 'seconds')}
        <p>${a.closest ? 'The settings on either side are further out, so keep this one.' : `That’s inside the ${TIME_MIN} to ${TIME_MAX} second range.`} Now taste it. From here, taste matters more than the clock.</p>
        ${ROAST_TIP[bean.roast] ? note(ROAST_TIP[bean.roast]) : ''}${flowNote}
        <div class="foot">${btn('to-taste', 'Taste this shot')}${undo}</div>`;
    case 'repeat':
      return `<h1>Try that one again</h1>${arrow(g(shot.yield), g(shot.targetYield), 'in the cup')}
        <p>The cup was too far from ${shot.targetYield} g to judge the time fairly. Keep everything the same and stop closer to ${shot.targetYield} g.</p>${foot('Pull it again')}`;
    case 'finer': case 'coarser': {
      const why = timed
        ? `${secs(shot.time)} is too ${a.why}. ${a.kind === 'finer' ? 'A finer grind slows the water down.' : 'A coarser grind lets the water through faster.'}`
        : `It was ${COMPLAINT[a.why]}. A ${a.kind} grind makes it ${a.kind === 'finer' ? 'stronger' : 'lighter'}.`;
      return `<h1>Grind ${a.kind}</h1>${dial(a.to, a.from)}<p>${why} Change only this.</p>
        ${a.closest ? note('Your two nearest settings fall on either side of the range, so use the closer one and go on to taste.') : ''}${flowNote}
        ${foot(`I’ve set it to ${a.to}`, temp)}`;
    }
    case 'more': case 'less':
      return `<h1>${a.kind === 'more' ? 'Let more through' : 'Stop a little sooner'}</h1>${arrow(g(a.from), g(a.to), 'in the cup')}
        <p>It was ${COMPLAINT[a.why]}, so ${a.kind === 'more' ? 'run more water through the same coffee' : 'use less water with the same coffee'}. Leave the grind alone.</p>
        ${next}${note('The time will change too, and that’s fine. You don’t need to get back to 30 to 35 seconds.')}${foot(`Next shot, stop at ${a.to} g`, temp)}`;
    case 'warmer': case 'cooler':
      return `<h1>Make the water ${a.kind}</h1><p>It’s still ${COMPLAINT[a.why]} after changing the yield, so temperature is the last thing to try.</p>${list([
        'Press <b>MENU</b>.',
        'Turn the GRIND AMOUNT dial to <b>SHOT TEMP</b> and press the dial.',
        `Turn it one step ${a.kind === 'warmer' ? 'up' : 'down'}, then press the dial to confirm.`])}${foot('Done')}`;
    case 'burr':
      return `<h1>Extend the grind range</h1><p>You’re already at the ${a.direction === 'finer' ? 'finest' : 'coarsest'} setting. Moving the upper burr one number ${a.direction} gives you more room.</p>
        <div class="foot">${btn('burr', 'Show me how')}${temp}${undo}</div>`;
    default:
      return `<h1>You’ve tried the main changes</h1><p>It’s still ${COMPLAINT[a.why] ?? 'not right'}, and this coffee may not suit your taste. You can keep this recipe, start over, or try different beans.</p>
        <div class="foot">${btn('keep', 'Keep this recipe')}${btn('restart', 'Start over', 'soft')}${undo}</div>`;
  }
}

export function burr(bean) {
  const { direction } = lastShot(bean).advice;
  return `<h1>Move the burr one number ${direction}</h1>${list([
    'Empty the hopper, then run the grinder until nothing comes out.',
    '<b>Switch the machine off and unplug it.</b> The burrs are sharp.',
    'Unlock the hopper and lift it off.',
    'Lift the wire handle, turn the upper burr to unlock it, and lift it out.',
    'Take the wire handle out from both sides of the burr.',
    `Turn the adjustable top by <b>one number</b> toward ${direction === 'finer' ? 'FINE' : 'COARSE'}, and line that number up with the handle opening.`,
    'Put the wire handle back in from both sides.',
    'Push the burr firmly into place and lock it.',
    'Lock the hopper back on and plug the machine in.'])}
    ${note('Leave the grind dial where it is, then pull another shot. Only move the burr once at a time.')}
    <div class="foot">${btn('follow', `Done, it’s one number ${direction}`)}${btn('to-advice', 'Not now', 'quiet')}</div>`;
}

export function recipe(bean) {
  const r = bean.recipe;
  return `<h1>${esc(bean.name)}</h1><p class="lead">Your recipe</p>
    <div class="recipe">${dial(r.grind)}<dl><div><dt>Beans in</dt><dd>${DOSE} g</dd></div><div><dt>Coffee out</dt><dd>${g(r.yield)}</dd></div>
      <div><dt>Time</dt><dd>about ${secs(r.time)}</dd></div><div><dt>Temperature</dt><dd>${tempText(r.temp)}</dd></div>${r.burr ? `<div><dt>Upper burr</dt><dd>${Math.abs(r.burr)} ${r.burr < 0 ? 'finer' : 'coarser'}</dd></div>` : ''}</dl></div>
    <p>Beans change as they age. If it starts to taste off, pull it here and tell the app how it tastes.</p>
    <div class="foot">${btn('again', 'Pull this shot')}${btn('history', 'Shot history', 'soft')}${btn('restart', 'Start over', 'quiet')}</div>`;
}

const CHANGE = {
  finer: (a) => `Grind to ${a.to}`, coarser: (a) => `Grind to ${a.to}`,
  more: (a) => `Yield to ${g(a.to)}`, less: (a) => `Yield to ${g(a.to)}`,
  warmer: () => 'Water warmer', cooler: () => 'Water cooler',
  burr: (a) => `Upper burr ${a.direction}`, repeat: () => 'Pull again', taste: () => 'On time', done: () => 'Saved as recipe',
};

export function history(bean) {
  const rounds = [];
  for (let r = bean.round; r >= 1; r--) {
    const shots = bean.shots.filter((s) => s.round === r);
    if (!shots.length) continue;
    rounds.push(`<h2>${r === bean.round ? 'This time' : `Earlier, ${date(shots[0].at)}`}</h2><ul class="shots">${shots.map((s, i) => {
      const felt = [s.extraction, s.strength].filter((x) => x && x !== 'ok').join(', ') || (s.extraction ? 'just right' : '');
      const then = s.advice && CHANGE[s.advice.kind]?.(s.advice);
      return `<li><b>${i + 1}</b><div><span>Grind ${s.grind} · ${g(s.yield)} · ${secs(s.time)}</span><small>${[felt && felt[0].toUpperCase() + felt.slice(1), then].filter(Boolean).join(' → ')}</small></div><time>${date(s.at)}</time></li>`;
    }).reverse().join('')}</ul>`);
  }
  return `<h1>${esc(bean.name)}</h1><p>${ROASTS[bean.roast]} roast${bean.roastedOn ? ` · roasted ${date(`${bean.roastedOn}T12:00`)}` : ''}</p>
    ${rounds.join('') || '<p>No shots yet. They’ll show up here as you pull them.</p>'}
    <div class="foot">${btn('resume', bean.at === 'recipe' ? 'Back to your recipe' : 'Back to dialing in')}${btn('restart', 'Start over', 'soft')}${btn('remove', 'Delete these beans', 'quiet danger')}</div>`;
}
