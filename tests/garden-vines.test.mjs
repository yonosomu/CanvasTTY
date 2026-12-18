import assert from "node:assert/strict";
import test from "node:test";
import { createVineLayout, gardenVines } from "../src/renderer/src/features/home/gardenVines.ts";

function card(id, x, y, width = 100, height = 100) {
  return { id, bounds: { position: { x, y }, size: { width, height } } };
}

test("vines use facing edges and the midpoint of the shared span in world coordinates", () => {
  const home = card("home", -300, -200, 500, 300);
  const [horizontal] = gardenVines([home, card("terminal", 206, -80, 90, 40)]);
  assert.deepEqual(horizontal.from, { x: 200, y: -60 });
  assert.deepEqual(horizontal.to, { x: 206, y: -60 });
  const [vertical] = gardenVines([home, card("terminal", -340, 340)]);
  assert.deepEqual(vertical.from, { x: -270, y: 100 });
  assert.deepEqual(vertical.to, { x: -270, y: 340 });
});

test("distance uses both axes, including 6 and 240, with no vines through touching or overlapping cards", () => {
  const a = card("a", 0, 0);
  assert.deepEqual(gardenVines([]), []);
  assert.deepEqual(gardenVines([a]), []);
  for (const b of [card("b", 50, 25), card("b", 20, 20, 10, 10), card("b", 100, 0),
    card("b", 105.9, 0), card("b", 0, 340.1), card("b", 103, 104), card("b", 245, 292)]) {
    assert.deepEqual(gardenVines([a, b]), []);
  }
  const [diagonal] = gardenVines([a, card("b", 244, 292)]);
  assert.deepEqual(diagonal.from, { x: 100, y: 100 });
  assert.deepEqual(diagonal.to, { x: 244, y: 292 });
  const [reverse] = gardenVines([a, card("b", -110, -134)]);
  assert.deepEqual(reverse.from, { x: 0, y: 0 });
  assert.deepEqual(reverse.to, { x: -10, y: -34 });
});

test("one nearest neighbor on each side of Home, stable across permutations and ties", () => {
  const home = card("0", 0, 0, 800, 800);
  const cards = [home, card("a", 820, 0), card("b", 820, 350), card("c", 840, 700),
    card("d", 350, 830), card("e", 350, -125), card("f", -110, 350)];
  const original = structuredClone(cards);
  const vines = gardenVines(cards);
  assert.equal(vines.length, 4);
  assert.equal(new Set(vines.map(v => v.key)).size, 4);
  assert.ok(vines.some(v => v.from.x === 800 && v.to.x === 820 && v.from.y === 50));
  assert.deepEqual(gardenVines([...cards].reverse()), vines);
  assert.deepEqual(gardenVines([...cards.slice(3), ...cards.slice(0, 3)]), vines);
  assert.deepEqual(cards, original);
});

test("a third card occupying the gap blocks even a link with no closer eligible neighbor", () => {
  const cards = [card("a", 0, 0), card("b", 140, 0)];
  assert.equal(gardenVines(cards).length, 1);
  assert.deepEqual(gardenVines([...cards, card("c", 104, 40, 32, 20)]), []);
  assert.equal(gardenVines([...cards, card("c", 104, 20, 32, 20)]).length, 1);
  assert.deepEqual(gardenVines([cards[0], card("b", 140, 140), card("c", 104, 104, 32, 32)]), []);
});

test("a grid connects immediate neighbors only, without diagonal cross-links or duplicate keys", () => {
  const cards = Array.from({ length: 100 }, (_, i) => card("terminal:" + i, i % 10 * 120, Math.floor(i / 10) * 120));
  const vines = gardenVines(cards);
  assert.equal(vines.length, 180);
  assert.equal(new Set(vines.map(v => v.key)).size, vines.length);
  for (const { from, to } of vines) assert.equal(Math.hypot(from.x - to.x, from.y - to.y), 20);
});

test("small gaps reserve space for the vine without moving unrelated plants", () => {
  const layout = createVineLayout(card("home", 0, 0).bounds);
  layout.set("centre", card("", 140, 0).bounds);
  layout.set("north", card("", 140, -129).bounds);
  layout.set("south", card("", 140, 111).bounds);
  layout.set("east", card("", 415, 0).bounds);
  const expected = { top: 29, bottom: 11, left: 40, right: 175 };
  const space = layout.space("centre");
  assert.deepEqual(space, expected);
  assert.equal(space, layout.space("centre"));
  layout.set("diagonal", card("", 280, -180).bounds);
  assert.equal(space, layout.space("centre"));
  layout.remove("south");
  assert.deepEqual(layout.space("centre"), { ...expected, bottom: Infinity });
  layout.set("east", card("", 260, 0).bounds);
  assert.equal(layout.space("centre").right, 20);
  layout.remove("centre");
  assert.equal(layout.space("centre").left, Infinity);
});
