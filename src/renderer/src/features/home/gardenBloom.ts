// Local coordinates of the articulated plants in redGarden.css. The caller
// supplies the scene clock and applies each plant's static lean and mirror.
export const bloomRoot = { rose: .84, cup: .81, bud: .93, bloom: .36 } as const;
export type BloomVariety = keyof typeof bloomRoot;

/** At texture coordinates (s,t), position = (x,y) + s*u + t*v in CSS pixels.
 * The mask has its own basis in the unscaled plant's unit box. Only side
 * shoots clip to that box and fade from mask Y .8 to 1. */
export interface BloomQuad {
  x: number;
  y: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
  maskX: number;
  maskY: number;
  maskUX: number;
  maskU: number;
  maskVX: number;
  maskV: number;
  alpha: number;
  frame: number;
}

export function createBloomFrame(): BloomQuad[] {
  return Array.from({ length: 5 }, () => ({
    x: 0, y: 0, ux: 0, uy: 0, vx: 0, vy: 0, maskX: 0, maskY: 0,
    maskUX: 1, maskU: 0, maskVX: 0, maskV: 1, alpha: 0, frame: 0
  }));
}

function crown(x: number, y: number, width: number, height: number, tilt: number, steps: number) {
  const rad = tilt * Math.PI / 180;
  return { x, y, width, height, cos: Math.cos(rad), sin: Math.sin(rad), steps };
}

const plants = {
  rose: {
    joints: [[.77, .90], [.70, .77], [.64, .65]],
    tip: crown(.5302, .3537, .9364, .5064, -16, 18)
  },
  cup: {
    joints: [[.91, .90], [.87, .78], [.72, .67]],
    tip: crown(.4204, .3992, .9303, .4782, 15, 17)
  },
  bud: {
    joints: [[.98, .90], [.93, .73], [.78, .57]],
    tip: crown(.5818, .3543, .9032, .4748, -21, 5)
  },
  bloom: {
    joints: [[.46, .87], [.52, .75], [.52, .65]],
    tip: crown(.4712, .3781, 1.0154, .5122, 7, 16)
  }
};
const leafDelay = [.13, .25, .37];

// Bake only three shared curves. Each percentage key falls on a sample.
// CSS ease-out is cubic-bezier(0,0,.58,1), applied per property and segment.
const samples = 1000;
const stride = 5; // matrix columns + opacity
type Key = [time: number, sx: number, sy: number, degrees: number];

function easeOut(x: number): number {
  if (x <= 0 || x >= 1) return x;
  let lo = 0, hi = 1;
  for (let i = 0; i < 26; i++) {
    const t = (lo + hi) / 2;
    if (t * t * (1.74 - .74 * t) < x) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  return t * t * (3 - 2 * t);
}

function bake(keys: Key[], fade: number, stem = false): Float32Array {
  const curve = new Float32Array((samples + 1) * stride);
  let segment = 0;
  for (let i = 0; i <= samples; i++) {
    const time = i / samples;
    if (time > keys[segment + 1][0]) segment++;
    const a = keys[segment], b = keys[segment + 1];
    const fraction = (time - a[0]) / (b[0] - a[0]);
    const k = stem ? fraction : easeOut(fraction);
    const sx = a[1] + (b[1] - a[1]) * k;
    const sy = a[2] + (b[2] - a[2]) * k;
    const angle = (a[3] + (b[3] - a[3]) * k) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle), j = i * stride;
    // The stalk uses scale() rotate(). Leaves and buds use rotate() scale().
    curve[j] = cos * sx;
    curve[j + 1] = sin * (stem ? sy : sx);
    curve[j + 2] = -sin * (stem ? sx : sy);
    curve[j + 3] = cos * sy;
    curve[j + 4] = time >= fade ? 1 : stem ? time / fade : easeOut(time / fade);
  }
  return curve;
}

const grow = bake([
  [0, .06, .018, -8], [.08, .16, .09, -6], [.28, .38, .41, -2],
  [.51, .73, .79, 2], [.76, .96, .97, -.6], [1, 1, 1, 0]
], .08, true);
const leaf = bake([[0, .02, .07, -31], [.84, .96, 1, 3], [1, 1, 1, 0]], .38);
const bud = bake([[0, .035, .035, -18], [.24, .46, .59, -10], [.70, .91, .95, 2], [1, 1, 1, 0]], .24);

function pose(q: BloomQuad, curve: Float32Array, time: number): void {
  const p = Math.max(0, Math.min(1, time)) * samples;
  const row = Math.min(samples - 1, Math.floor(p));
  const a = row * stride, b = a + stride, k = p - row;
  q.ux = curve[a] + (curve[b] - curve[a]) * k;
  q.uy = curve[a + 1] + (curve[b + 1] - curve[a + 1]) * k;
  q.vx = curve[a + 2] + (curve[b + 2] - curve[a + 2]) * k;
  q.vy = curve[a + 3] + (curve[b + 3] - curve[a + 3]) * k;
  q.alpha = curve[a + 4] + (curve[b + 4] - curve[a + 4]) * k;
  q.frame = 0;
  q.maskX = q.maskY = q.maskU = q.maskVX = 0;
  q.maskUX = q.maskV = 1;
}

// CSS individual rotate and scale precede the animated transform list.
function rotate(q: BloomQuad, cos: number, sin: number, mirror = 1): void {
  const ux = q.ux * mirror, vx = q.vx * mirror;
  q.ux = cos * ux - sin * q.uy;
  q.uy = sin * ux + cos * q.uy;
  q.vx = cos * vx - sin * q.vy;
  q.vy = sin * vx + cos * q.vy;
}

function anchor(q: BloomQuad, w: number, h: number, u: number, v: number, x: number, y: number): void {
  q.ux *= w;
  q.uy *= w;
  q.vx *= h;
  q.vy *= h;
  q.x = x - u * q.ux - v * q.vx;
  q.y = y - u * q.uy - v * q.vy;
}

function attach(q: BloomQuad, stem: BloomQuad, w: number, h: number): void {
  q.maskX = q.x / w;
  q.maskY = q.y / h;
  q.maskUX = q.ux / w;
  q.maskU = q.uy / h;
  q.maskVX = q.vx / w;
  q.maskV = q.vy / h;
  q.x = stem.x + q.maskX * stem.ux + q.maskY * stem.vx;
  q.y = stem.y + q.maskX * stem.uy + q.maskY * stem.vy;
  q.ux = q.maskUX * stem.ux + q.maskU * stem.vx;
  q.uy = q.maskUX * stem.uy + q.maskU * stem.vy;
  q.vx = q.maskVX * stem.ux + q.maskV * stem.vx;
  q.vy = q.maskVX * stem.uy + q.maskV * stem.vy;
  q.alpha *= stem.alpha;
}

function petalFrame(progress: number, steps: number): number {
  // steps(n, jump-end). Correct cancellation at an exact step boundary.
  return Math.floor(Math.max(0, Math.min(1, progress)) * steps + 1e-12);
}

/** Reuse the same five quads for all plants. Only the returned prefix is live.
 * Slots 0–3 use stalk rows 0–3, slot 4 uses a horizontal petal frame.
 * Age is in seconds with the plant's individual delay already subtracted. */
export function sampleGardenBloom(out: BloomQuad[], variety: BloomVariety, age: number,
  duration: number, width: number, height: number): number {
  if (age <= 0 || width <= 0 || height <= 0) return 0;
  const t = age >= duration ? 1 : age / duration;
  const root = bloomRoot[variety], plant = plants[variety], stem = out[0];
  pose(stem, grow, t);
  anchor(stem, width, height, root, 1, root * width, height);
  for (let i = 0; i < 3; i++) {
    const elapsed = t - leafDelay[i];
    if (elapsed <= Number.EPSILON) return i + 1;
    const q = out[i + 1], joint = plant.joints[i];
    pose(q, leaf, elapsed / .29);
    anchor(q, width, height, joint[0], joint[1], joint[0] * width, joint[1] * height);
    attach(q, stem, width, height);
    q.frame = i + 1;
  }
  if (t - .4 <= Number.EPSILON) return 4;
  const q = out[4], tip = plant.tip;
  pose(q, bud, (t - .4) / .6);
  rotate(q, tip.cos, tip.sin, variety === "cup" ? -1 : 1);
  anchor(q, tip.width * width, tip.height * height, .5, .744, tip.x * width, tip.y * height);
  attach(q, stem, width, height);
  q.frame = petalFrame((t - .54) / .46, tip.steps);
  return 5;
}

/** Vine age includes its own delays. (x,y) is the joint in vine coordinates. */
export function sampleVineLeaf(out: BloomQuad, ageSec: number, width: number, x: number, y: number, angleRad: number): void {
  pose(out, leaf, (ageSec - 1.98) / 1.4);
  rotate(out, Math.cos(angleRad), Math.sin(angleRad));
  anchor(out, width, width * 140 / 254, .5, .8, x, y);
}

/** The vine's counter-rotation leaves the crown upright at the crossing. */
export function sampleVineCrown(out: BloomQuad, ageSec: number, width: number): void {
  pose(out, bud, (ageSec - 3.45) / 2.45);
  anchor(out, width, width, .5, .744, 0, 0);
  out.frame = petalFrame((ageSec - 4) / 1.9, 18);
}
