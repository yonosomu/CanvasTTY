import assert from "node:assert/strict";
import test from "node:test";
import { sampleVineTrail, vineGeometry } from "../src/renderer/src/features/home/gardenTrails.ts";

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + " ≠ " + expected);

test("TH-15: diagonal and short vines retain the original SVG and decoration sizes", () => {
  const { length, angle, bend, leaf, crown, trail } = vineGeometry(-60, 80);
  assert.deepEqual([length, bend, leaf, crown], [100, 24, 56, 46]);
  close(angle, Math.atan2(80, -60));
  assert.equal(trail.replace(/\s+/g, " "), "M -4 0 C 6 0 9 -24 23 -16.32 S 42 10.56 50 0 S 63 " + (-24 * .6) + " 68 3.12");
  const short = vineGeometry(0, -50);
  close(short.angle, -Math.PI / 2);
  close(short.bend, 14);
  close(short.leaf, 29);
  close(short.crown, 36);
});

test("PF-08: both smooth cubics use reflected SVG handles at the joins", () => {
  const samples = sampleVineTrail(100, false);
  // Start, midpoint and end of each original cubic, sharing both joins.
  const landmarks = [[-4, 0], [8, -11.04], [23, -16.32], [38.75, -1.32], [50, 0], [60.125, -8.97], [68, 3.12]];
  landmarks.forEach(([x, y], i) => {
    const sample = samples[i * (samples.length - 1) / 6];
    close(sample.x, x);
    close(sample.y, y);
  });
});

test("PF-08: growth follows distance before the second stem's nonuniform SVG transform", () => {
  for (const length of [6, 43.5, 120, 240]) {
    const first = sampleVineTrail(length, false);
    const second = sampleVineTrail(length, true);
    assert.equal(first.length, second.length);
    assert.equal(first[0].progress, 0);
    assert.equal(first.at(-1).progress, 1);
    const distances = [0];
    for (let i = 1; i < first.length; i++) {
      const previous = first[i - 1], point = first[i];
      assert.ok(point.progress > previous.progress);
      distances.push(distances[i - 1] + Math.hypot(point.x - previous.x, point.y - previous.y));
    }
    first.forEach(({ x, y, progress }, i) => {
      close(progress, distances[i] / distances.at(-1));
      close(second[i].x, length - x);
      close(second[i].y, .8 * y);
      assert.equal(second[i].progress, progress);
    });
  }
});
