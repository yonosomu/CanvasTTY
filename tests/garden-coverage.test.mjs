import assert from "node:assert/strict";
import test from "node:test";
import { createBloomFrame, sampleGardenBloom } from "../src/renderer/src/features/home/gardenBloom.ts";
import { createGardenScene, gardenViewport, holdsGardenViewport } from "../src/renderer/src/features/home/gardenScene.ts";
import { createVineLayout } from "../src/renderer/src/features/home/gardenVines.ts";

test("PF-08: a held texture covers the flower revealed by reversing a short pan", () => {
  const view = { width: 1200, height: 800 };
  const home = { width: 700, height: 560 };
  for (const zoom of [.2, .5, .92, 1, 1.2, 1.35]) for (const side of [-1, 1]) {
    const camera = x => ({ x: side * x, y: -800 * zoom, zoom });
    const buffer = gardenViewport(camera(0), view, 2);
    const pause = camera(125), reverse = camera(-125);
    assert.ok(holdsGardenViewport(buffer, pause, view));
    assert.ok(holdsGardenViewport(buffer, reverse, view));

    // At the second stop the card is still 122 world units outside the
    // viewport. Its inner rose, however, has already entered the screen.
    const vines = createVineLayout({ position: { x: 0, y: 0 }, size: home });
    const x = side > 0 ? (view.width + 125) / zoom + 122 : -125 / zoom - 122 - 700;
    vines.set("terminal:1", { position: { x, y: 880 }, size: { width: 700, height: 430 } });
    const garden = { vines, home, level: 5, compact: true };
    const scene = createGardenScene();
    const cached = scene.update(garden, buffer, 0);
    const fresh = scene.update(garden, gardenViewport(reverse, view, 2), 1);
    const rose = frame => frame.plants.find(p => p.sprout.key === "inner5");
    const expected = rose(fresh);
    assert.ok(expected);
    const { sprout: s, transform: t } = expected;
    const quads = createBloomFrame();
    sampleGardenBloom(quads, s.variety, s.duration, s.duration, s.width, s.height);
    const flower = quads[4];
    const u = flower.x + (flower.ux + flower.vx) / 2;
    const v = flower.y + (flower.uy + flower.vy) / 2;
    const cx = reverse.x + zoom * (t.x + t.a * u + t.c * v);
    const cy = reverse.y + zoom * (t.y + t.b * u + t.d * v);
    assert.ok(cx > 0 && cx < view.width && cy > 0 && cy < view.height);
    assert.deepEqual(rose(cached), expected, `missing rose at zoom ${zoom} on side ${side}`);
  }
});
