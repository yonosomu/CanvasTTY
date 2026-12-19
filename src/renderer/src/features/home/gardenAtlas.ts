/** Pixel rectangles shared by the offline packer and the WebGL renderer.
 * The left half holds 16 stalk/leaf rows and the two spare tiles. On the
 * right, four full plants sit above the first 35 opening flower frames. */
export type AtlasRect = readonly [x: number, y: number, width: number, height: number];

function tiles(index: number, count: number, tile: (i: number) => AtlasRect) {
  return Array.from({ length: count }, (_, n) => tile(index + n));
}

function plant(index: number) {
  return {
    rows: tiles(index * 4, 4, i => [2 + i % 6 * 340, 4 + Math.floor(i / 6) * 608, 336, 600]),
    grown: [2052 + index * 512, 4, 504, 720] as const
  };
}

function petal(i: number): AtlasRect {
  return i === 35 ? [1364, 1220, 264, 252]
    : [2052 + i % 7 * 272, 732 + Math.floor(i / 7) * 260, 264, 252];
}

export const gardenAtlas = {
  width: 4096,
  height: 2048,
  plants: { rose: plant(0), cup: plant(1), bud: plant(2), bloom: plant(3) },
  petals: tiles(0, 19, petal),
  blooms: tiles(19, 17, petal),
  leaf: [1704, 1220, 254, 140] as const
};
