import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as Store from '../js/store.js';
import { fingerprint, current } from '../tools/stamp.mjs';

const fresh = () => ({ state: Store.blank(), bean: Store.newBean({ name: 'x', roast: 'medium', roastedOn: '' }) });
const pull = ({ state, bean }, time, grams = bean.settings.yield) => { Store.logShot(bean, { time, yield: grams }, state.burr, bean.shots.length + 1); return Store.lastShot(bean).advice; };
const sip = ({ bean }, extraction, strength) => { Store.logTaste(bean, extraction, strength); return Store.lastShot(bean).advice; };
const follow = ({ state, bean }) => Store.followAdvice(state, bean);
const ready = () => { const t = fresh(); pull(t, 32); return t; };

test('time range is 30 to 35 inclusive', () => {
  const at = (time) => L.judgeTime({ time, yield: 36, targetYield: 36 });
  assert.deepEqual([29, 30, 35, 36].map(at), ['fast', 'good', 'good', 'slow']);
});

test('a badly missed yield only counts when the verdict is certain', () => {
  const at = (time, y) => L.judgeTime({ time, yield: y, targetYield: 36 });
  assert.equal(at(25, 42), 'fast');
  assert.equal(at(40, 30), 'slow');
  assert.equal(at(32, 42), 'repeat');
  assert.equal(at(25, 30), 'repeat');
});

test('fast grinds finer, slow grinds coarser, bigger misses move further', () => {
  const to = (time) => pull(fresh(), time).to;
  assert.deepEqual([27, 22, 12, 38, 43, 60].map(to), [14, 13, 12, 16, 17, 18]);
});

test('closes in between a fast and a slow setting, then settles on the closer one', () => {
  const t = fresh();
  assert.equal(pull(t, 12).to, 12); follow(t);
  const back = pull(t, 50); assert.equal(back.to, 14); follow(t);
  assert.equal(pull(t, 27).to, 13); follow(t);
  const last = pull(t, 37);
  assert.deepEqual([last.kind, last.closest], ['taste', true]);
  assert.equal(t.bean.phase, 'taste');
});

test('moving to the closer neighbour goes on to taste whatever the clock says', () => {
  const t = fresh();
  pull(t, 29); follow(t);
  const a = pull(t, 45);
  assert.deepEqual([a.kind, a.to, a.closest], ['coarser', 15, true]); follow(t);
  pull(t, 28);
  assert.equal(t.bean.at, 'taste');
});

test('the time stage always ends, for any machine', () => {
  for (let ideal = -3; ideal <= 34; ideal += 0.5) for (const slope of [1.5, 4, 9]) {
    const t = fresh(); let n = 0;
    while (t.bean.phase === 'time' && n++ < 40) {
      pull(t, Math.max(1, Math.round(32 + (ideal - t.bean.settings.grind - 3 * t.state.burr) * slope)));
      if (t.bean.phase === 'time') follow(t);
    }
    assert.ok(n < 16, `ideal ${ideal} slope ${slope} took ${n}`);
  }
});

test('running out of range asks for the burr and keeps the dial still', () => {
  const t = fresh(); t.bean.settings.grind = 1;
  assert.deepEqual([pull(t, 20).kind, Store.lastShot(t.bean).advice.direction], ['burr', 'finer']);
  follow(t);
  assert.equal(t.state.burr, -1); assert.equal(t.bean.settings.grind, 1);
});

test('the taste chart, all nine squares', () => {
  const kind = (e, s) => { const t = ready(); return sip(t, e, s).kind; };
  assert.equal(kind('sour', 'ok'), 'more');
  assert.equal(kind('bitter', 'ok'), 'less');
  assert.equal(kind('ok', 'watery'), 'finer');
  assert.equal(kind('ok', 'muddy'), 'coarser');
  for (const s of ['watery', 'muddy']) { assert.equal(kind('sour', s), 'more'); assert.equal(kind('bitter', s), 'less'); }
  assert.equal(kind('ok', 'ok'), 'done');
});

test('two problems: yield first, then grind, then yield again', () => {
  const t = ready(); const kinds = [];
  for (let i = 0; i < 3; i++) { kinds.push(sip(t, 'sour', 'watery').kind); follow(t); pull(t, 50); }
  assert.deepEqual(kinds, ['more', 'finer', 'more']);
});

test('a changed yield never goes back to the time rule', () => {
  const t = ready(); sip(t, 'sour', 'ok'); follow(t);
  assert.equal(t.bean.settings.yield, 40);
  pull(t, 48); assert.equal(t.bean.at, 'taste');
});

test('yield steps halve when the taste flips', () => {
  const t = ready(); sip(t, 'sour', 'ok'); follow(t); pull(t, 38);
  assert.equal(sip(t, 'bitter', 'ok').to, 38); follow(t); pull(t, 36);
  assert.equal(sip(t, 'sour', 'ok').to, 39);
});

test('temperature comes only after repeated yield changes, and stops at its limit', () => {
  const t = ready(); const kinds = [];
  for (let i = 0; i < 7; i++) { const a = sip(t, 'sour', 'ok'); kinds.push(a.kind); if (a.kind === 'stuck') break; follow(t); pull(t, 40); }
  assert.deepEqual(kinds, ['more', 'more', 'more', 'warmer', 'warmer', 'stuck']);
});

test('yield advice never moves the wrong way past its limits', () => {
  const t = ready(); sip(t, 'sour', 'ok'); follow(t); pull(t, 60, 60);
  assert.equal(sip(t, 'sour', 'ok').kind, 'warmer');
});

test('a good taste saves the recipe; undo brings the old one back', () => {
  const t = ready(); sip(t, 'ok', 'ok');
  const first = t.bean.recipe; assert.equal(first.grind, 15); assert.equal(t.bean.at, 'recipe');
  pull(t, 33, 38); sip(t, 'ok', 'ok'); assert.equal(t.bean.recipe.yield, 38);
  Store.undoShot(t.state, t.bean);
  assert.deepEqual(t.bean.recipe, first); assert.equal(t.bean.at, 'log');
});

test('weights and yield targets are always whole grams', () => {
  const t = ready(); sip(t, 'sour', 'ok'); follow(t); pull(t, 38, 40.5);
  assert.equal(Store.lastShot(t.bean).yield, 41);
  for (const e of ['bitter', 'sour', 'bitter', 'sour']) {
    assert.ok(Number.isInteger(sip(t, e, 'ok').to)); follow(t); pull(t, 38);
  }
});

test('undo returns to the settings and stage of that shot', () => {
  const t = fresh(); pull(t, 20); follow(t); pull(t, 32); assert.equal(t.bean.phase, 'taste');
  Store.undoShot(t.state, t.bean);
  assert.deepEqual([t.bean.phase, t.bean.settings.grind, t.bean.draft.time], ['time', 13, 32]);
});

test('start over resets settings, keeps history, ignores it for advice', () => {
  const t = fresh(); pull(t, 12); follow(t); Store.startOver(t.bean);
  assert.deepEqual(t.bean.settings, { grind: 15, yield: 36, temp: 0 });
  assert.equal(t.bean.shots.length, 1); assert.equal(Store.lastShot(t.bean), null);
});

test('bean freshness uses the manual’s 5 to 20 day window', () => {
  const now = new Date(2027, 0, 25, 23, 30);
  const f = (d) => L.freshness(d, now).state;
  assert.deepEqual(['2027-01-21', '2027-01-20', '2027-01-05', '2027-01-04', '2027-01-26', ''].map(f), ['early', 'good', 'good', 'old', 'future', 'unknown']);
});

test('unreadable saved data is kept aside, not overwritten', () => {
  const m = new Map([[Store.KEY, '{oops']]);
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  assert.deepEqual(Store.load(storage).beans, []);
  assert.equal(m.get(`${Store.KEY}:unreadable`), '{oops');
});

test('sw.js is stamped for the current files (run: npm run stamp)', () => assert.equal(current(), fingerprint()));
