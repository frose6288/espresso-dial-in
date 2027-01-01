// Everything lives in this phone's browser storage. Nothing is sent anywhere.
import { START, applyAdvice, adviseTime, adviseTaste, adviseTemp } from './logic.js';

export const KEY = 'espresso-dial-in:v1';

export const blank = () => ({ version: 1, theme: 'auto', burr: 0, beans: [] });

export function load(storage) {
  const raw = storage.getItem(KEY);
  if (!raw) return blank();
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data.beans)) throw new Error('unexpected shape');
    return { ...blank(), ...data };
  } catch {
    storage.setItem(`${KEY}:unreadable`, raw); // keep a copy rather than overwrite it
    return blank();
  }
}

export const save = (storage, state) => storage.setItem(KEY, JSON.stringify(state));

export function newBean({ name, roast, roastedOn }, now = Date.now()) {
  return {
    id: now.toString(36) + Math.random().toString(36).slice(2, 6),
    name, roast, roastedOn, createdAt: now,
    settings: { ...START }, phase: 'time', round: 1,
    at: 'setup/0', shots: [], draft: null, recipe: null,
  };
}

export const roundShots = (bean) => bean.shots.filter((s) => s.round === bean.round);
export const lastShot = (bean) => roundShots(bean).at(-1) ?? null;

/** Save the pulled shot in whole grams, as the scale shows them, then work out what comes next. */
export function logShot(bean, { time, yield: grams }, burr, now = Date.now()) {
  const { grind, yield: targetYield, temp } = bean.settings;
  bean.shots.push({
    at: now, round: bean.round, phase: bean.phase, grind, targetYield, temp, burr,
    time, yield: Math.round(grams), firstDrip: bean.draft?.firstDrip ?? null,
  });
  bean.draft = null;
  if (bean.phase === 'taste') { bean.at = 'taste'; return; }
  const shot = lastShot(bean);
  shot.advice = adviseTime(roundShots(bean));
  if (shot.advice.kind === 'taste') bean.phase = 'taste';
  bean.at = 'advice';
}

export function logTaste(bean, extraction, strength) {
  const shot = lastShot(bean);
  shot.extraction = extraction;
  shot.strength = strength;
  shot.advice = adviseTaste(roundShots(bean));
  if (shot.advice.kind === 'done') saveRecipe(bean); else bean.at = 'advice';
}

export function useTemperature(bean) {
  const shot = lastShot(bean);
  shot.advice = adviseTemp(shot);
}

export function saveRecipe(bean) {
  const s = lastShot(bean);
  s.replacedRecipe = bean.recipe;
  bean.recipe = { grind: s.grind, yield: s.yield, time: s.time, temp: s.temp, burr: s.burr, at: s.at };
  bean.settings = { grind: s.grind, yield: Math.round(s.yield), temp: s.temp };
  bean.at = 'recipe';
}

/** Returns true when the burr was the thing that moved. */
export function followAdvice(state, bean) {
  const { advice } = lastShot(bean);
  bean.settings = applyAdvice(bean.settings, advice);
  if (advice.kind === 'burr') state.burr += advice.direction === 'finer' ? -1 : 1;
  if (advice.closest) bean.phase = 'taste';
  bean.at = 'prep/quick';
}

/** Take back the last shot and return to the settings it was pulled with. */
export function undoShot(state, bean) {
  const shot = lastShot(bean);
  if (!shot) return;
  bean.shots.splice(bean.shots.indexOf(shot), 1);
  bean.settings = { grind: shot.grind, yield: shot.targetYield, temp: shot.temp };
  bean.phase = shot.phase;
  state.burr = shot.burr;
  if (bean.recipe?.at === shot.at) bean.recipe = shot.replacedRecipe ?? null;
  bean.draft = { time: shot.time, yield: shot.yield, firstDrip: shot.firstDrip };
  bean.at = 'log';
}

export function startOver(bean) {
  bean.round += 1;
  bean.settings = { ...START };
  bean.phase = 'time';
  bean.draft = null;
  bean.at = 'setup/0';
}
