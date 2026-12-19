import { gardenAtlas, type AtlasRect } from "./gardenAtlas.ts";
import { createBloomFrame, sampleGardenBloom, sampleVineCrown, sampleVineLeaf, type BloomQuad } from "./gardenBloom.ts";
import type { GardenFrame, GardenTransform, GardenViewport } from "./gardenScene.ts";

// One quad instance per visible plant part or curve segment, in paint order.
// Four attributes of four floats and the last two components of the mask.
export const INSTANCE_FLOATS = 18;
const SIDE = 0, FREE = 1, VINE = 2, STROKE = 3;
const line: AtlasRect = [0, 0, 0, 0];

// CSS ease-in-out (0.42, 0, 0.58, 1). The x derivative stays positive.
function weave(age: number) {
  const x = (age - .35) / 4.1;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 4; i++) {
    t -= (t * (1.26 + t * (-.78 + .52 * t)) - x) / (1.26 + t * (-1.56 + 1.56 * t));
  }
  return t * t * (3 - 2 * t);
}

/** Reuse the instance array, the five moving joints and one stroke quad.
 * Subtract the buffer origin before conversion to float32 for distant cards. */
export function createGardenBatch() {
  let data = new Float32Array(256 * INSTANCE_FLOATS), offset = 0;
  let left = 0, top = 0;
  const joints = createBloomFrame();
  const part = createBloomFrame()[0];

  function add(t: GardenTransform, q: BloomQuad, rect: AtlasRect, kind: number, alpha: number) {
    if (alpha <= 0) return;
    if (offset >= data.length) {
      const larger = new Float32Array(data.length * 2);
      larger.set(data);
      data = larger;
    }
    const { a, b, c, d } = t;
    data[offset++] = t.x - left + a * q.x + c * q.y;
    data[offset++] = t.y - top + b * q.x + d * q.y;
    data[offset++] = a * q.ux + c * q.uy;
    data[offset++] = b * q.ux + d * q.uy;
    data[offset++] = a * q.vx + c * q.vy;
    data[offset++] = b * q.vx + d * q.vy;
    data[offset++] = alpha;
    data[offset++] = kind;
    data[offset++] = rect[0];
    data[offset++] = rect[1];
    data[offset++] = rect[2];
    data[offset++] = rect[3];
    data[offset++] = q.maskX;
    data[offset++] = q.maskY;
    data[offset++] = q.maskUX;
    data[offset++] = q.maskU;
    data[offset++] = q.maskVX;
    data[offset++] = q.maskV;
  }

  function stroke(t: GardenTransform, x: number, y: number, dx: number, dy: number, opacity: number) {
    const length = Math.hypot(dx, dy);
    if (length < .001) return;
    const ex = 2 * dx / length, ey = 2 * dy / length;
    part.x = x - ex + ey;
    part.y = y - ey - ex;
    part.ux = dx + 2 * ex;
    part.uy = dy + 2 * ey;
    part.vx = -2 * ey;
    part.vy = 2 * ex;
    add(t, part, line, STROKE, opacity);
  }

  return {
    get data() { return data; },
    get count() { return offset / INSTANCE_FLOATS; },
    fill(scene: GardenFrame, buffer: GardenViewport, time: number, light: boolean): number {
      left = buffer.x;
      top = buffer.y;
      offset = 0;
      let growing = 0;
      for (const { sprout: s, transform, born } of scene.plants) {
        const { width, height, variety, duration } = s;
        const atlas = gardenAtlas.plants[variety];
        const kind = s.edge === "top" || s.edge === "bottom" ? FREE : SIDE;
        const age = time - born - s.delay;
        if (age >= duration) {
          // B's grown sprite extends 25% on each side and 20% above the stem.
          part.maskX = -.25; part.maskUX = 1.5; part.maskVX = 0;
          part.maskY = -.2; part.maskU = 0; part.maskV = 1.2;
          part.x = -.25 * width; part.ux = 1.5 * width; part.vx = 0;
          part.y = -.2 * height; part.uy = 0; part.vy = 1.2 * height;
          add(transform, part, atlas.grown, kind, light ? .83 : 1);
          continue;
        }
        growing++;
        const count = sampleGardenBloom(joints, variety, age, duration, width, height);
        const tone = light ? 1 - .17 * Math.max(0, (age / duration - .08) / .92) : 1;
        for (let i = 0; i < count; i++) {
          const q = joints[i];
          const image = i < 4 ? atlas.rows[i]
            : (variety === "bloom" ? gardenAtlas.blooms : gardenAtlas.petals)[q.frame];
          add(transform, q, image, kind, q.alpha * tone);
        }
      }

      const opacity = light ? .8 : 1;
      for (const link of scene.links) {
        const { transform, crownTransform, born, leaf, length, bend, crown, trails } = link;
        const age = time - born;
        if (age < 5.9) growing++;
        const progress = weave(age);
        for (const path of trails) {
          for (let i = 1; i < path.length; i++) {
            const start = path[i - 1], end = path[i];
            if (start.progress >= progress) break;
            const fraction = Math.min(1, (progress - start.progress) / (end.progress - start.progress));
            stroke(transform, start.x, start.y, (end.x - start.x) * fraction, (end.y - start.y) * fraction, opacity);
          }
        }
        sampleVineLeaf(part, age, leaf, length * .23, -bend * .68, -12 * Math.PI / 180);
        add(transform, part, gardenAtlas.leaf, VINE, part.alpha * opacity);
        sampleVineLeaf(part, age, leaf * .83, length * .77, -bend * .544, 156 * Math.PI / 180);
        add(transform, part, gardenAtlas.leaf, VINE, part.alpha * opacity);
        sampleVineCrown(part, age, crown);
        add(crownTransform, part, gardenAtlas.petals[part.frame], VINE, part.alpha * opacity);
      }
      return growing;
    }
  };
}
