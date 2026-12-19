import assert from "node:assert/strict";
import test from "node:test";
import { gardenSprouts } from "../src/renderer/src/features/home/gardenSprouts.ts";

const card = { id: "terminal:1", width: 700, height: 430, west: true, level: 1, grown: 0 };

test("PF-08: the shared layout keeps the DOM positions, signed angles and seconds before mirroring", () => {
  const sprouts = gardenSprouts(card);
  assert.deepEqual(sprouts, gardenSprouts({ ...card, west: false }));
  assert.deepEqual(sprouts.map(s => s.key), [
    "outer0", "outer1", "outer2", "outer3", "inner0", "inner1", "inner2", "top0", "top1", "bottom0", "bottom1"
  ]);
  assert.deepEqual([sprouts[0], sprouts[5], sprouts[7], sprouts[10]], [
    { key: "outer0", density: 1, edge: "outer", variety: "rose", left: -107.5, bottom: -14, width: 111, height: 198,
      angle: -6, mirror: false, delay: 0, duration: 4.9, mature: false },
    { key: "inner1", density: 1, edge: "inner", variety: "bud", left: 759, bottom: -7, width: 54, height: 97,
      angle: 12, mirror: true, delay: .7, duration: 5.6, mature: false },
    { key: "top0", density: 1, edge: "top", variety: "cup", left: 39.5, bottom: 423, width: 54, height: 97,
      angle: -19, mirror: false, delay: .2, duration: 4.9, mature: false },
    { key: "bottom1", density: 1, edge: "bottom", variety: "bloom", left: 528, bottom: 6, width: 36, height: 65,
      angle: 188, mirror: false, delay: .7, duration: 5.6, mature: false }
  ]);
});

test("TH-16: each level adds only new shoots, preserving established keys and placement", () => {
  const counts = [0, 11, 15, 17, 21, 23];
  for (let level = 1; level <= 5; level++) {
    const previous = gardenSprouts({ ...card, level: level - 1, grown: level - 1 });
    const next = gardenSprouts({ ...card, level, grown: level - 1 });
    assert.equal(next.length, counts[level]);
    assert.equal(new Set(next.map(s => s.key)).size, next.length);
    assert.deepEqual(next.filter(s => s.mature), previous);
    assert.equal(next.filter(s => s.density === level).length, counts[level] - counts[level - 1]);
    assert.ok(next.every(s => s.delay + s.duration <= 7.1));
  }
});

test("TH-13: physical clearances follow the mirrored side and scaling stays local to the card", () => {
  const space = Object.freeze({ left: 17, right: 18, top: 63, bottom: 64 });
  const west = gardenSprouts({ ...card, space });
  const east = gardenSprouts({ ...card, west: false, space });
  assert.deepEqual(west.map(s => s.key), ["inner0", "bottom0", "bottom1"]);
  assert.deepEqual(east.map(s => s.key), ["outer0", "bottom0", "bottom1"]);
  assert.deepEqual(west.slice(1), east.slice(1));
  const small = gardenSprouts({ ...card, width: 240, height: 145 });
  assert.equal(small[0].height, 99);
  assert.equal(small[7].height, 49);
  assert.equal(small[7].bottom, 138);
  assert.equal(small[7].left + small[7].width / 2, 240 * .095);
});
