/** Pure maths for the flight: no DOM and no three.js, so it can be tested. */

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Share of the scroll between two stops during which the camera stays parked at each end. */
const DWELL = 0.2;

/**
 * Turns a scroll position into a stop number: 0 is the origin, 1 the first app, and so on.
 * `centers` are the scroll positions at which each section is centred, in ascending order.
 */
export function stopAt(centers: number[], y: number): number {
  const last = centers.length - 1;
  if (last < 1 || y <= centers[0]) return 0;
  if (y >= centers[last]) return last;
  let i = 0;
  while (y > centers[i + 1]) i++;
  const raw = (y - centers[i]) / (centers[i + 1] - centers[i]);
  return i + smooth(DWELL, 1 - DWELL, raw);
}

/** Planets sit on one logarithmic arm of the galaxy, so the flight follows the spiral. */
export const ARM_TIGHTNESS = 2.2;
export const armAngle = (r: number) => ARM_TIGHTNESS * Math.log(r / 20);
export function onArm(r: number, y = 0): [number, number, number] {
  const a = armAngle(r);
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}
