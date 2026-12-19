import assert from "node:assert/strict";
import test from "node:test";
import {
  bloomRoot, createBloomFrame, sampleGardenBloom, sampleVineCrown, sampleVineLeaf
} from "../src/renderer/src/features/home/gardenBloom.ts";

const rad = degrees => degrees * Math.PI / 180;
const point = (q, u, v) => [q.x + q.ux * u + q.vx * v, q.y + q.uy * u + q.vy * v];
const mask = (q, u, v) => [q.maskX + q.maskUX * u + q.maskVX * v, q.maskY + q.maskU * u + q.maskV * v];

function near(actual, expected, tolerance = 1e-7) {
  expected.forEach((value, i) => assert.ok(Math.abs(value - actual[i]) < tolerance,
    "component " + i + " expected " + value + " but got " + actual[i]));
}

// Joint positions and final sprite columns from redGarden.css and build-garden-sprites.mjs.
const plants = {
  rose: { root: .84, joints: [[.77, .9], [.7, .77], [.64, .65]], tip: [.5302, .3537], size: [.9364, .5064], tilt: -16, steps: 18 },
  cup: { root: .81, joints: [[.91, .9], [.87, .78], [.72, .67]], tip: [.4204, .3992], size: [.9303, .4782], tilt: 15, steps: 17 },
  bud: { root: .93, joints: [[.98, .9], [.93, .73], [.78, .57]], tip: [.5818, .3543], size: [.9032, .4748], tilt: -21, steps: 5 },
  bloom: { root: .36, joints: [[.46, .87], [.52, .75], [.52, .65]], tip: [.4712, .3781], size: [1.0154, .5122], tilt: 7, steps: 16 }
};

test("TH-16: only started layers are drawn, sampling by age reuses the same quads without drift", () => {
  const out = createBloomFrame(), slots = out.slice();
  assert.equal(out.length, 5);
  assert.equal(new Set(out).size, 5);
  for (let d = 45; d <= 59; d++) {
    const duration = d / 10;
    const sample = t => sampleGardenBloom(out, "rose", duration * t, duration, 113, 201);
    assert.equal(sample(-.1), 0);
    for (const [i, start] of [0, .13, .25, .37, .4].entries()) {
      assert.equal(sample(start), i);
      assert.equal(sample(start + .00001), i + 1);
      assert.ok(out[i].alpha > 0);
    }
    sample(.687);
    const paused = structuredClone(out);
    sample(2);
    sample(.687);
    assert.deepEqual(out, paused);
    out.forEach((quad, i) => assert.equal(quad, slots[i]));
  }
  assert.equal(sampleGardenBloom(out, "rose", 1, 5, 0, 100), 0);
  assert.equal(sampleGardenBloom(out, "rose", 1, 5, 100, 0), 0);
});

test("PF-08: root, leaf joints, crown and side mask stay attached under non-uniform growth", () => {
  const out = createBloomFrame(), w = 137, h = 245;
  for (const [name, plant] of Object.entries(plants)) {
    assert.equal(bloomRoot[name], plant.root);
    for (const t of [.04, .08, .18, .28, .401, .51, .643, .76, .949, 1, 1.4]) {
      const n = sampleGardenBloom(out, name, t, 1, w, h);
      const stem = out[0];
      near(point(stem, plant.root, 1), [w * plant.root, h]);
      near([stem.alpha], [Math.min(1, t / .08)]);
      for (let i = 1; i < n; i++) {
        const joint = i === 4 ? plant.tip : plant.joints[i - 1];
        const [u, v] = i === 4 ? [.5, .744] : joint;
        near(point(out[i], u, v), point(stem, ...joint));
        near(mask(out[i], u, v), joint);
        for (const [s, r] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          near(point(out[i], s, r), point(stem, ...mask(out[i], s, r)));
        }
      }
    }
    const { tilt, size, steps } = plant, crown = out[4];
    const x = size[0] * w * (name === "cup" ? -1 : 1), y = size[1] * h;
    near([crown.ux, crown.uy], [x * Math.cos(rad(tilt)), x * Math.sin(rad(tilt))]);
    near([crown.vx, crown.vy], [-y * Math.sin(rad(tilt)), y * Math.cos(rad(tilt))]);
    assert.deepEqual(out.map(q => q.frame), [0, 1, 2, 3, steps]);
    for (const q of out.slice(0, 4)) near([q.x, q.y, q.ux, q.uy, q.vx, q.vy], [0, 0, w, 0, 0, h]);
  }
});

test("PF-08: CSS scale/rotate order and per-property easing include the mirrored cup", () => {
  const out = createBloomFrame(), w = 120, h = 216;
  const sample = t => sampleGardenBloom(out, "cup", t, 1, w, h);
  sample(.18); // halfway between the 8% and 28% linear stem keys
  const { ux, uy, vx, vy } = out[0], cos = Math.cos(rad(-4)), sin = Math.sin(rad(-4));
  near([ux, uy, vx, vy], [.27 * cos * w, .25 * sin * w, -.27 * sin * h, .25 * cos * h], .0001);

  // The midpoint of the CSS ease-out Bézier has x=.3425 and y=.5.
  sample(.13 + .29 * .38 * .3425);
  near([out[1].alpha], [.5], .00002);
  sample(.13 + .29 * .84 * .3425); // the 38% opacity key does not divide the transform track
  const leaf = out[1];
  near([leaf.maskUX, leaf.maskU, leaf.maskVX, leaf.maskV], [
    .49 * Math.cos(rad(-14)), .49 * w / h * Math.sin(rad(-14)),
    -.535 * h / w * Math.sin(rad(-14)), .535 * Math.cos(rad(-14))
  ], .00001);

  sample(.4 + .6 * .24 * .3425);
  const tip = out[4]; // 15° static tilt, mirror, animated -14° turn
  near([tip.alpha, tip.maskUX, tip.maskU], [
    .5, -.9303 * .2475 * Math.cos(rad(29)), -.9303 * .2475 * w / h * Math.sin(rad(29))
  ], .00002);
});

test("TH-16: every petal step jumps at its trailing edge and stays on the correct sheet", () => {
  const out = createBloomFrame();
  for (const [name, { steps }] of Object.entries(plants)) {
    for (let k = 1; k <= steps; k++) {
      const boundary = 5.9 * (.54 + .46 * k / steps);
      sampleGardenBloom(out, name, boundary - 1e-7, 5.9, 94, 168);
      assert.equal(out[4].frame, k - 1);
      sampleGardenBloom(out, name, boundary, 5.9, 94, 168);
      assert.equal(out[4].frame, k);
    }
  }
});

test("TH-15: vine leaves pivot at the bend, the upright square crown opens at the crossing", () => {
  const out = createBloomFrame();
  sampleGardenBloom(out, "cup", .7, 1, 100, 170);
  const q = out[4];
  for (const degrees of [-12, 156]) {
    const angle = rad(degrees);
    for (const age of [0, 1.98, 2.2, 3.38, 6]) {
      sampleVineLeaf(q, age, 56, 22, -9, angle);
      assert.equal(q.alpha > 0, age > 1.98);
      assert.equal(q.frame, 0);
      near(point(q, .5, .8), [22, -9]);
      near(mask(q, .64, .72), [.64, .72]);
    }
    const height = 56 * 140 / 254;
    near([q.ux, q.uy, q.vx, q.vy], [56 * Math.cos(angle), 56 * Math.sin(angle), -height * Math.sin(angle), height * Math.cos(angle)]);
  }
  for (const age of [0, 3.45, 3.9, 4, 5.9, 7]) {
    sampleVineCrown(q, age, 46);
    assert.equal(q.alpha > 0, age > 3.45);
    near(point(q, .5, .744), [0, 0]);
  }
  near([q.ux, q.uy, q.vx, q.vy], [46, 0, 0, 46]);
  for (let k = 1; k <= 18; k++) {
    const boundary = 4 + 1.9 * k / 18;
    sampleVineCrown(q, boundary - 1e-7, 46);
    assert.equal(q.frame, k - 1);
    sampleVineCrown(q, boundary, 46);
    assert.equal(q.frame, k);
  }
  sampleVineLeaf(q, 1.98 + 1.4 * .38 * .3425, 56, 0, 0, 0);
  near([q.alpha], [.5], .00002);
  sampleVineCrown(q, 3.45 + 2.45 * .24 * .3425, 46);
  near([q.alpha], [.5], .00002);
});
