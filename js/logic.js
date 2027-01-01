// The dial-in method, with no screen code in it, so it can be tested on its own.
//
// From the video: 18 g in, 36 g out, 30 to 35 s, start at grind 15, the taste chart,
// one change at a time, temperature last.
// From the manual: 30 grind settings, lower is finer, beans 5 to 20 days after roasting,
// first flow after 8 to 12 s, upper burr one number at a time.
// Everything marked OUR CHOICE is not in either source.

export const DOSE = 18;
export const START = { grind: 15, yield: 36, temp: 0 };
export const TIME_MIN = 30;
export const TIME_MAX = 35;
export const GRIND_MIN = 1;
export const GRIND_MAX = 30;

export const YIELD_MIN = 27; // OUR CHOICE: 1 to 1.5
export const YIELD_MAX = 54; // OUR CHOICE: 1 to 3
export const YIELD_STEP = 4; // OUR CHOICE: halves each time the direction flips
export const YIELD_TOLERANCE = 2; // OUR CHOICE: how far off the target still counts
export const YIELD_TRIES = 3; // OUR CHOICE: same-direction tries before temperature
export const TEMP_LIMIT = 2; // OUR CHOICE: menu steps either way

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Days between a yyyy-mm-dd roast date and today, both in local time. */
export function beanAge(roastedOn, now = new Date()) {
  if (!roastedOn) return null;
  const [y, m, d] = roastedOn.split('-').map(Number);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - Date.UTC(y, m - 1, d)) / 86400000);
}

export function freshness(roastedOn, now) {
  const days = beanAge(roastedOn, now);
  if (days === null) return { state: 'unknown', days };
  if (days < 0) return { state: 'future', days };
  if (days < 5) return { state: 'early', days };
  if (days > 20) return { state: 'old', days };
  return { state: 'good', days };
}

/** The manual's side check on when coffee first appears. Never drives the advice. */
export function firstFlow(seconds) {
  if (seconds == null) return null;
  if (seconds < 8) return 'early';
  if (seconds < 13) return 'good';
  return 'late';
}

/** 'fast', 'slow', 'good' or 'repeat' (stopped too far from target to judge). */
export function judgeTime(shot) {
  const off = shot.yield - shot.targetYield;
  const fast = shot.time < TIME_MIN;
  const slow = shot.time > TIME_MAX;
  if (Math.abs(off) <= YIELD_TOLERANCE) return fast ? 'fast' : slow ? 'slow' : 'good';
  // Too much coffee and still quick is certainly fast. Too little and already late is certainly slow.
  if (off > 0 && fast) return 'fast';
  if (off < 0 && slow) return 'slow';
  return 'repeat';
}

// OUR CHOICE: bigger misses get bigger moves.
function grindStep(secondsOff) {
  return secondsOff <= 5 ? 1 : secondsOff <= 10 ? 2 : 3;
}

const grindAdvice = (from, to, why) => ({
  kind: to < from ? 'finer' : 'coarser', from, to, why,
});

function moveGrind(shot, direction, steps, why, extra = {}) {
  const to = clamp(shot.grind + direction * steps, GRIND_MIN, GRIND_MAX);
  if (to === shot.grind) return { kind: 'burr', direction: direction < 0 ? 'finer' : 'coarser', why, ...extra };
  return { ...grindAdvice(shot.grind, to, why), ...extra };
}

/** Advice while getting the flow right. `shots` are this round's shots, newest last. */
export function adviseTime(shots) {
  const shot = shots[shots.length - 1];
  const verdict = judgeTime(shot);
  if (verdict === 'good') return { kind: 'taste' };
  if (verdict === 'repeat') return { kind: 'repeat', why: 'yield' };

  // Only compare shots pulled with the burr in the same place.
  const same = shots.filter((s) => s.phase === 'time' && s.burr === shot.burr);
  // The latest result at a setting wins, so a one-off bad shot can be corrected.
  const latest = new Map(same.map((s) => [s.grind, s]));
  const past = [...latest.values()];
  if (verdict === 'fast') {
    const slower = past.filter((s) => s.grind < shot.grind && judgeTime(s) === 'slow');
    const bound = slower.length ? slower.reduce((a, b) => (b.grind > a.grind ? b : a)) : null;
    return between(shot, bound) ?? moveGrind(shot, -1, grindStep(TIME_MIN - shot.time), 'fast');
  }
  const faster = past.filter((s) => s.grind > shot.grind && judgeTime(s) === 'fast');
  const bound = faster.length ? faster.reduce((a, b) => (b.grind < a.grind ? b : a)) : null;
  return between(shot, bound) ?? moveGrind(shot, 1, grindStep(shot.time - TIME_MAX), 'slow');
}

const missBy = (s) => Math.max(TIME_MIN - s.time, s.time - TIME_MAX, 0);

/** When one setting is too fast and another too slow, aim between them. */
function between(shot, other) {
  if (!other) return null;
  const why = shot.time < TIME_MIN ? 'fast' : 'slow';
  if (Math.abs(shot.grind - other.grind) > 1) {
    const room = Math.abs(shot.grind - other.grind) - 1;
    const wanted = grindStep(missBy(shot));
    const mid = Math.round((shot.grind + other.grind) / 2);
    const steps = Math.min(Math.abs(mid - shot.grind), wanted, room) || 1;
    return grindAdvice(shot.grind, shot.grind + Math.sign(other.grind - shot.grind) * steps, why);
  }
  // Neighbouring settings straddle the target. Use the closer one and go on to taste.
  if (missBy(shot) <= missBy(other)) return { kind: 'taste', closest: true };
  return { ...grindAdvice(shot.grind, other.grind, why), closest: true };
}

const EXTRACTION = { sour: 1, bitter: -1 };
const STRENGTH = { watery: -1, muddy: 1 };

/** Advice from the video's taste chart. Exactly one change comes back. */
export function adviseTaste(shots) {
  const shot = shots[shots.length - 1];
  const before = shots.slice(0, -1).filter((s) => s.advice && s.extraction);
  const last = before[before.length - 1];
  const sourness = EXTRACTION[shot.extraction] ?? 0;
  const body = STRENGTH[shot.strength] ?? 0;
  if (!sourness && !body) return { kind: 'done' };

  // Two problems: yield first, then grind if the same pair is still there.
  const samePair = sourness && body && last &&
    last.extraction === shot.extraction && last.strength === shot.strength;
  const lastWasYield = last && (last.advice.kind === 'more' || last.advice.kind === 'less');
  if (sourness && !(samePair && lastWasYield)) {
    const advice = moveYield(shot, sourness, before);
    // At the end of the yield road, still deal with body before temperature.
    if (advice.kind === 'stuck' && body) return moveGrind(shot, body, 1, shot.strength);
    return body ? { ...advice, next: shot.strength } : advice;
  }
  return moveGrind(shot, body, 1, shot.strength, sourness ? { second: shot.extraction } : {});
}

function moveYield(shot, direction, before) {
  const moves = before.filter((s) => s.advice.kind === 'more' || s.advice.kind === 'less');
  const dirs = moves.map((s) => (s.advice.kind === 'more' ? 1 : -1));
  let flips = 0;
  dirs.concat(direction).forEach((d, i, all) => { if (i && d !== all[i - 1]) flips++; });
  let run = 0;
  for (let i = dirs.length - 1; i >= 0 && dirs[i] === direction; i--) run++;
  const from = Math.round(shot.yield);
  const to = clamp(from + direction * Math.max(1, YIELD_STEP >> flips), YIELD_MIN, YIELD_MAX);
  // A very long or short pour can already sit past the limit; never move the wrong way.
  if (run >= YIELD_TRIES || (to - from) * direction <= 0) return adviseTemp(shot, direction);
  return { kind: direction > 0 ? 'more' : 'less', from, to, why: shot.extraction };
}

/** Last resort. Warmer extracts more (sour), cooler extracts less (bitter). */
export function adviseTemp(shot, direction = EXTRACTION[shot.extraction] ?? 0) {
  const to = shot.temp + direction;
  if (!direction || Math.abs(to) > TEMP_LIMIT) return { kind: 'stuck', why: shot.extraction };
  return { kind: direction > 0 ? 'warmer' : 'cooler', from: shot.temp, to, why: shot.extraction };
}

/** Whether to offer a shortcut to temperature: both yield and grind have had a go. */
export function canTryTemp(shots) {
  const shot = shots[shots.length - 1];
  const tries = shots.filter((s) => s.extraction && s.advice && s.advice.kind !== 'done');
  return tries.length >= 3 && adviseTemp(shot).kind !== 'stuck';
}

/** The settings for the next shot once advice is followed. */
export function applyAdvice(settings, advice) {
  switch (advice.kind) {
    case 'finer': case 'coarser': return { ...settings, grind: advice.to };
    case 'more': case 'less': return { ...settings, yield: advice.to };
    case 'warmer': case 'cooler': return { ...settings, temp: advice.to };
    default: return settings;
  }
}
