import assert from "node:assert/strict";
import test from "node:test";
import { gardenAtlas as atlas } from "../src/renderer/src/features/home/gardenAtlas.ts";
import { createGardenBatch, INSTANCE_FLOATS } from "../src/renderer/src/features/home/gardenBatch.ts";
import { createGardenScene, gardenViewport } from "../src/renderer/src/features/home/gardenScene.ts";
import { createVineLayout } from "../src/renderer/src/features/home/gardenVines.ts";

const origin = { x: 0, y: 0 }, camera = { ...origin, zoom: 1 };
const view = { width: 1200, height: 800 };
const box = (x, y) => ({ position: { x, y }, size: { width: 100, height: 100 } });
const plants = ["rose", "cup", "bud", "bloom"].map((variety, i) => ({
  sprout: { variety, edge: ["outer", "inner", "top", "bottom"][i], width: 80, height: 150, delay: .5, duration: 4 },
  born: 0, transform: { x: 120 + 100 * i, y: 100, a: 1, b: 0, c: 0, d: 1 }
}));

// Decode the five attributes consumed by the instanced shader, ignoring unused capacity.
function instances(batch) {
  assert.equal(INSTANCE_FLOATS, 18);
  const active = batch.data.subarray(0, batch.count * INSTANCE_FLOATS);
  assert.ok(active.every(Number.isFinite));
  return Array.from({ length: batch.count }, (_, i) => {
    const row = active.subarray(i * INSTANCE_FLOATS, (i + 1) * INSTANCE_FLOATS);
    assert.ok(row[6] > 0 && row[6] <= 1);
    return {
      quad: [...row.subarray(0, 6)], alpha: row[6], kind: row[7],
      sprite: [...row.subarray(8, 12)], mask: [...row.subarray(12)]
    };
  });
}

test("PF-08: delayed shoots progress from layered sprites to one masked or free quad per plant", () => {
  const batch = createGardenBatch(), frame = { plants, links: [] };
  assert.equal(batch.fill(frame, origin, .5, false), 4, "keep scheduling while the first shoots are delayed");
  assert.equal(batch.count, 0);
  batch.fill(frame, origin, 1, false);
  assert.deepEqual(instances(batch).map(q => q.sprite), plants.map(p => atlas.plants[p.sprout.variety].rows[0]));
  for (const light of [false, true]) {
    // At 77% growth the flower has traversed half of its individual opening frames.
    assert.equal(batch.fill(frame, origin, .5 + 4 * .77, light), 4);
    const layered = instances(batch);
    const heads = [atlas.petals[9], atlas.petals[8], atlas.petals[2], atlas.blooms[8]];
    assert.deepEqual(layered.map(q => q.sprite), plants.flatMap(({ sprout }, i) => [...atlas.plants[sprout.variety].rows, heads[i]]));
    assert.ok(layered.every(q => q.alpha === Math.fround(light ? .8725 : 1)));
    assert.equal(batch.fill(frame, origin, 4.5, light), 0);
    const grown = instances(batch);
    assert.deepEqual(grown.map(q => q.kind), [0, 0, 1, 1]);
    grown.forEach(({ quad, sprite, alpha, mask }, i) => {
      assert.deepEqual(quad, [100 + 100 * i, 70, 120, 0, 0, 180]);
      assert.deepEqual(sprite, atlas.plants[plants[i].sprout.variety].grown);
      assert.equal(alpha, Math.fround(light ? .83 : 1));
      assert.deepEqual(mask, [-.25, -.2, 1.5, 0, 0, 1.2].map(Math.fround));
    });
  }
});

test("PF-08: distant rotated plants keep subpixel positions relative to the buffer before float32 conversion", () => {
  const batch = createGardenBatch();
  for (const d of [0, 2 ** 30, -(2 ** 30)]) {
    const transform = { x: d + 17.125, y: -d + 11.75, a: 0, b: 1, c: -1, d: 0 };
    const frame = { plants: [{ ...plants[0], transform, born: -Infinity }], links: [] };
    assert.equal(batch.fill(frame, { x: d + .25, y: -d - .5 }, 0, false), 0);
    assert.deepEqual(instances(batch)[0].quad, [46.875, -7.75, 0, 120, -180, 0]);
  }
});

test("PF-08: two growing vine strokes share one upright crown and stop after the final frame", () => {
  const vines = createVineLayout(box(0, 0));
  vines.set("terminal:1", box(0, 200));
  const { links } = createGardenScene().update({ vines, home: view, level: 1 }, gardenViewport(camera, view, 1), 0);
  assert.equal(links.length, 1);
  const frame = { plants: [], links }, batch = createGardenBatch();
  assert.equal(batch.fill(frame, origin, .35, false), 1);
  assert.equal(batch.count, 0);
  const segments = links[0].trails[0].length - 1;
  assert.equal(batch.fill(frame, origin, 2.4, false), 1);
  const partial = instances(batch);
  assert.deepEqual(partial.slice(-2).map(q => q.sprite), [atlas.leaf, atlas.leaf]);
  const midway = partial.slice(0, -2);
  assert.ok(midway.length > 0 && midway.length < 2 * segments);
  assert.ok(midway.every(q => q.kind === 3));
  const length = rows => rows.reduce((sum, { quad }) => sum + Math.hypot(quad[2], quad[3]) - 4, 0);
  for (const light of [false, true]) {
    assert.equal(batch.fill(frame, origin, 5.9, light), 0);
    const full = instances(batch);
    assert.equal(full.length, 2 * segments + 3);
    assert.ok(full.every(q => q.alpha === Math.fround(light ? .8 : 1)));
    assert.ok(full.slice(0, -3).every(q => q.kind === 3));
    assert.ok(Math.abs(2 * length(midway.slice(0, midway.length / 2)) - length(full.slice(0, segments))) < .001);
    // Each stroke quad extends two units beyond the actual end cap.
    for (const [index, rootY] of [[0, 96], [segments, 204]]) {
      const [x, y, ux, uy, vx, vy] = full[index].quad;
      const scale = 2 / Math.hypot(ux, uy);
      assert.ok(Math.abs(x + ux * scale + vx / 2 - 50) < .001);
      assert.ok(Math.abs(y + uy * scale + vy / 2 - rootY) < .001);
    }
    assert.deepEqual(full.slice(-3).map(q => q.sprite), [atlas.leaf, atlas.leaf, atlas.petals[18]]);
    assert.deepEqual(full.at(-1).quad, [27, 150 - 46 * .744, 46, 0, 0, 46].map(Math.fround));
  }
});

test("PF-08: reduced motion yields exactly the settled batch, including a diagonal link over the plants", () => {
  const vines = createVineLayout(box(0, 0));
  vines.set("terminal:1", box(200, 200));
  const batch = createGardenBatch();
  const draw = compact => {
    const frame = createGardenScene().update({ vines, home: view, level: 1, compact }, gardenViewport(camera, view, 1), 0);
    assert.equal(frame.links.length, 1);
    assert.equal(batch.fill(frame, origin, compact ? 0 : 10, true), 0);
    const rows = instances(batch);
    assert.equal(frame.plants.length, 11);
    assert.ok(rows.slice(0, 11).every(q => q.kind < 2));
    assert.equal(rows[11].kind, 3);
    assert.equal(rows.at(-1).kind, 2);
    return rows;
  };
  assert.deepEqual(draw(true), draw(false));
});

test("PF-08: 50 dense cards grow the array without losing early instances and reuse it after removal", () => {
  const vines = createVineLayout(box(-2000, -2000));
  for (let i = 0; i < 50; i++) vines.set("window:" + i, box(100 + i, 100));
  const frame = createGardenScene().update({ vines, home: view, level: 5 }, gardenViewport(camera, view, 1), 0);
  assert.equal(frame.plants.length, 50 * 23);
  const batch = createGardenBatch();
  batch.fill({ plants: frame.plants.slice(0, 23), links: [] }, origin, 4.2, false);
  const first = batch.data.slice(0, batch.count * INSTANCE_FLOATS);
  assert.equal(batch.fill(frame, origin, 4.2, false), frame.plants.length);
  const storage = batch.data;
  assert.equal(batch.count, 5 * frame.plants.length);
  assert.ok(storage.length >= batch.count * INSTANCE_FLOATS);
  assert.ok(storage.subarray(0, batch.count * INSTANCE_FLOATS).every(Number.isFinite));
  assert.deepEqual(storage.slice(0, first.length), first);
  assert.equal(batch.fill(frame, origin, 8, false), 0);
  assert.equal(batch.count, frame.plants.length);
  assert.equal(batch.fill({ plants: [], links: [] }, origin, 9, false), 0);
  assert.equal(batch.count, 0);
  assert.equal(batch.data, storage);
});
