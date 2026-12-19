import type { Size } from "../../../../shared/contracts";

export interface GardenSproutOptions extends Size {
  id: string;
  west: boolean;
  level: number;
  grown: number;
  space?: Readonly<Record<"left" | "right" | "top" | "bottom", number>>;
}

export interface GardenSprout extends Size {
  key: string;
  density: number;
  edge: "outer" | "inner" | "top" | "bottom";
  variety: "rose" | "bloom" | "cup" | "bud";
  left: number;
  bottom: number;
  angle: number;
  mirror: boolean;
  delay: number;
  duration: number;
  mature: boolean;
}

// Append new shoots in order so established stems keep their keys and timing.
type Stem = readonly [variety: GardenSprout["variety"], offset: number, height: number, lean: number];
const outer: readonly Stem[] = [
  ["rose", 52, 200, -4], ["cup", 104, 128, -8], ["bud", 23, 100, 8], ["bloom", 65, 77, 6],
  ["bud", 141, 171, -7], ["cup", 29, 255, 7], ["bloom", 178, 116, -10], ["rose", 116, 72, -3]
];
const inner: readonly Stem[] = [
  ["cup", 43, 149, 6], ["bud", 86, 102, -7], ["rose", 19, 75, 4],
  ["bloom", 114, 173, -6], ["bud", 57, 224, 6], ["rose", 150, 100, -8], ["cup", 77, 59, 2]
];
// The upper branches lean out of the corners. The lower ones trail beneath the sill.
// Offsets here are fractions of the card width so branches follow a resize.
const upper: readonly Stem[] = [
  ["cup", .095, 99, -17], ["bud", .16, 62, 24], ["bloom", .89, 84, 23], ["rose", .79, 53, -8]
];
const lower: readonly Stem[] = [
  ["bud", .87, 97, 138], ["bloom", .78, 70, 193], ["rose", .23, 86, -143], ["cup", .31, 57, -168]
];

/** Card-local CSS pixels, signed degrees and seconds. West selects physical
 * clearances only. The caller mirrors the entire group on the east side. */
export function gardenSprouts({ id, width, height, west, level, grown, space }: GardenSproutOptions): GardenSprout[] {
  const sprouts: GardenSprout[] = [];
  const seed = id.length ? id.charCodeAt(id.length - 1) : 0;

  function cluster(stems: readonly Stem[], edge: GardenSprout["edge"]): void {
    const near = edge === "inner";
    const vertical = edge === "top" || edge === "bottom";
    const count = (density: number) => !density ? 0
      : vertical ? 2 + Math.floor(density / 2) : (near ? 2 : 3) + density;
    const side = vertical ? edge : (near === west ? "right" : "left");
    const gap = space?.[side] ?? Infinity;
    if (gap < (vertical ? 64 : 18)) return;
    const spread = Math.min(1, gap / 340);
    const scale = vertical ? Math.min(1, width / 480, gap / 168)
      : Math.min(1, height / 290) * Math.min(1, gap / 112, .32 + .68 * gap / 274);
    const visible = Math.min(stems.length, count(level), 1 + Math.floor(gap / 45));
    const established = count(grown);
    let density = 1;
    for (let i = 0; i < visible; i++) {
      while (i >= count(density)) density++;
      const [variety, offset, length, lean] = stems[i]!;
      const variation = (seed * (i + 3) % 13) - 6;
      const h = Math.round((length + variation) * scale);
      const w = Math.round(h * .56);
      const angle = lean + variation;
      // The centre of the flower is about three quarters of a stem above the root.
      // Compensate for inward lean so a fully opened rose clears the frame.
      const distance = Math.max(w / 2 + h * .75 * Math.sin(angle * Math.PI / 180), offset * spread);
      const delay = .25 * (i % 4) + (near || edge === "bottom" ? .45 : edge === "top" ? .2 : 0);
      sprouts.push({
        key: edge + i, density, edge, variety,
        left: vertical ? width * offset - w / 2 : (near ? width + distance : -distance) - w / 2,
        bottom: vertical ? (edge === "top" ? height - 7 : 6) : -5 - (i * 3 + seed) % 10,
        width: w, height: h,
        angle: near ? -angle : angle, mirror: near,
        delay, duration: 4.5 + (i * 7 + seed) % 15 / 10,
        mature: i < established
      });
    }
  }

  cluster(outer, "outer");
  cluster(inner, "inner");
  cluster(upper, "top");
  cluster(lower, "bottom");
  return sprouts;
}
