import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { gardenAtlas } from "../src/renderer/src/features/home/gardenAtlas.ts";

test("PF-08: the lossless WebP has one VP8L image matching the atlas dimensions", async () => {
  const file = new URL("../src/renderer/src/assets/red-garden/garden-atlas.webp", import.meta.url);
  const data = await readFile(file);
  assert.equal(data.toString("ascii", 0, 4), "RIFF");
  assert.equal(data.readUInt32LE(4) + 8, data.length);
  assert.equal(data.toString("ascii", 8, 16), "WEBPVP8L");
  const size = data.readUInt32LE(16);
  assert.equal(20 + size + (size & 1), data.length, "no extra metadata after the padded image chunk");
  assert.equal(data[20], 0x2f);
  const header = data.readUInt32LE(21);
  assert.equal(header >>> 29, 0, "VP8L version");
  assert.equal((header >>> 28) & 1, 1, "VP8L alpha flag");
  const dimensions = [1 + (header & 0x3fff), 1 + ((header >>> 14) & 0x3fff)];
  assert.deepEqual(dimensions, [4096, 2048]);
  assert.deepEqual(dimensions, [gardenAtlas.width, gardenAtlas.height]);
});

test("PF-08: every plant, flower frame and vine leaf has its own padded rectangle", () => {
  const { width, height, plants, petals, blooms, leaf } = gardenAtlas;
  const padding = 2;
  const placed = [];
  function add(name, rect, size) {
    assert.ok(Array.isArray(rect) && rect.length === 4 && rect.every(Number.isSafeInteger), name);
    const [x, y, w, h] = rect;
    assert.deepEqual([w, h], size, name);
    const left = x - padding, top = y - padding, right = x + w + padding, bottom = y + h + padding;
    assert.ok(left >= 0 && top >= 0 && right <= width && bottom <= height, name + " exceeds the atlas");
    for (const other of placed) {
      assert.ok(right <= other.left || other.right <= left || bottom <= other.top || other.bottom <= top,
        name + " overlaps " + other.name + " or its padding");
    }
    placed.push({ name, left, top, right, bottom });
  }
  function strip(name, frames, count, size) {
    assert.equal(frames.length, count, name);
    for (const [index, frame] of frames.entries()) add(name + " " + index, frame, size);
  }
  assert.deepEqual(Object.keys(plants).sort(), ["bloom", "bud", "cup", "rose"]);
  for (const [name, plant] of Object.entries(plants)) {
    strip(name, plant.rows, 4, [336, 600]);
    add(name + " grown", plant.grown, [504, 720]);
  }
  strip("petals", petals, 19, [264, 252]);
  strip("blooms", blooms, 17, [264, 252]);
  add("leaf", leaf, [254, 140]);
  assert.equal(placed.length, 57);
});
