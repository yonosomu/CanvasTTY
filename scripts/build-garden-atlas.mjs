// Optional offline step. Reuse the same pixels as the CSS fallback. No
// runtime stitching, frame-by-frame texture uploads or SVG rasterization.
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { gardenAtlas as atlas } from "../src/renderer/src/features/home/gardenAtlas.ts";

const asset = name => fileURLToPath(new URL("../src/renderer/src/assets/red-garden/" + name, import.meta.url));
const raw = { width: atlas.width, height: atlas.height, channels: 4 };
const output = Buffer.alloc(raw.width * raw.height * raw.channels);

async function pack(name, rectangles, columns = 1) {
  const { data, info } = await sharp(asset(name)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [, , w, h] = rectangles[0];
  if (info.width !== w * columns || info.height * columns !== h * rectangles.length || info.channels !== 4) {
    throw Error("Unexpected sprite dimensions in " + name);
  }
  rectangles.forEach(([x, y], i) => {
    for (let row = 0; row < h; row++) {
      const start = ((Math.floor(i / columns) * h + row) * info.width + i % columns * w) * 4;
      data.copy(output, ((y + row) * raw.width + x) * 4, start, start + w * 4);
    }
  });
}

for (const [name, plant] of Object.entries(atlas.plants)) {
  await pack(name + ".webp", plant.rows);
  await pack(name + "-grown.webp", [plant.grown]);
}
await pack("petal-stages.webp", atlas.petals, atlas.petals.length);
await pack("bloom-stages.webp", atlas.blooms, atlas.blooms.length);
await pack("vine-leaves.svg", [atlas.leaf]);
await sharp(output, { raw }).webp({ lossless: true }).toFile(asset("garden-atlas.webp"));
