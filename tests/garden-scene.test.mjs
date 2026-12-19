import assert from "node:assert/strict";
import test from "node:test";
import { createVineLayout } from "../src/renderer/src/features/home/gardenVines.ts";
import { createGardenScene, gardenViewport, holdsGardenViewport, sproutTransform } from "../src/renderer/src/features/home/gardenScene.ts";

const size = { width: 1200, height: 800 };
const camera = { x: 0, y: 0, zoom: 1 };
const bounds = (x, y = 110) => ({ position: { x, y }, size: { width: 490, height: 310 } });
function fixture() {
  const vines = createVineLayout(bounds(-2000));
  const options = { vines, home: size, level: 1, compact: false };
  const scene = createGardenScene();
  const update = (time, extra = {}) => scene.update({ ...options, ...extra }, gardenViewport(camera, size, 1), time);
  return { vines, update };
}

test("PF-08: movement and density keep the age and identity of prior shoots", () => {
  const { vines, update } = fixture();
  vines.set("terminal:one", bounds(200));
  const first = update(3);
  assert.equal(first.plants.length, 11);
  const started = first.plants.map(p => p.born);
  vines.set("terminal:one", bounds(260));
  const more = update(7, { level: 5 });
  assert.equal(more.plants.length, 23);
  assert.deepEqual(more.plants.map(p => p.born).filter(b => b !== 7), started);
  assert.ok(more.plants.some(p => p.born === 7));
  const moved = update(9, { level: 5 });
  assert.deepEqual(moved.plants.map(p => p.born), more.plants.map(p => p.born));
  vines.remove("terminal:one");
  assert.deepEqual(update(10), { plants: [], links: [] });
  vines.set("terminal:one", bounds(260));
  assert.ok(update(11).plants.every(p => p.born === 11));
});

test("PF-08: narrowing and reopening a gap does not restart established growth", () => {
  const { vines, update } = fixture();
  const full = { level: 5 };
  const inner = time => update(time, full).plants.filter(p => p.sprout.edge === "inner");
  vines.set("A", bounds(50));
  assert.equal(inner(0).length, 7);
  inner(10);
  vines.set("B", bounds(542));
  assert.equal(inner(11).length, 0);
  vines.remove("B");
  const reopened = inner(21);
  assert.equal(reopened.length, 7);
  assert.ok(reopened.every(p => p.born <= 0));
});

test("PF-08: offscreen and compact scenes retain only settled growth for present levels", () => {
  const { vines, update } = fixture();
  vines.set("window", bounds(1800));
  assert.equal(update(0).plants.length, 0);
  vines.set("window", bounds(800));
  assert.ok(update(1).plants.every(p => p.born === -Infinity));
  const more = update(2, { level: 3 });
  assert.equal(more.plants.filter(p => p.born === 2).length, 6);
  update(3, { compact: true, level: 3 });
  assert.ok(update(4, { level: 3 }).plants.every(p => p.born === -Infinity));
  vines.set("B", bounds(190));
  assert.equal(update(5).links[0].born, 5);
  vines.set("B", bounds(238));
  assert.equal(update(6).links[0].born, 5);
  assert.equal(update(7, { compact: true }).links[0].born, -Infinity);
  vines.remove("B");
  assert.equal(update(8).links.length, 0);
});

test("PF-08: nearby pans reuse the backing texture and extreme views stay bounded", () => {
  const buffer = gardenViewport(camera, size, 2);
  assert.ok(holdsGardenViewport(buffer, { x: 50, y: -50, zoom: 1 }, size));
  assert.equal(holdsGardenViewport(buffer, { x: -350, y: 0, zoom: 1 }, size), false);
  for (const zoom of [.01, .4, 1, 2, 20]) {
    const view = { x: -1e6, y: 1e6, zoom };
    for (const dims of [size, { width: 8600, height: 8100 }]) {
      const area = gardenViewport(view, dims, 4);
      assert.ok(holdsGardenViewport(area, view, dims));
      assert.ok(area.pixelsX * area.pixelsY <= 6_000_000);
      assert.ok(Math.max(area.pixelsX, area.pixelsY) <= 4096);
    }
  }
});

test("TH-13: static lean, mirrored inner stem and mirrored group preserve the pivot", () => {
  for (const west of [false, true]) for (const mirror of [false, true]) {
    const sprout = { left: 23, bottom: -6, angle: -22, mirror, width: 100, height: 220, variety: "rose" };
    const t = sproutTransform(sprout, bounds(12), west);
    const pivot = 23 + (mirror ? 16 : 84);
    assert.ok(Math.abs((t.x + 84 * t.a + 220 * t.c) - 12 - (west ? pivot : 490 - pivot)) < 1e-8);
    assert.ok(Math.abs((t.y + 84 * t.b + 220 * t.d) - (110 + 310 + 6)) < 1e-8);
  }
});
