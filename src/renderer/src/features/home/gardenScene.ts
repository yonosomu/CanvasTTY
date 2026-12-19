import type { CameraState, SessionBounds, Size } from "../../../../shared/contracts";
import { bloomRoot } from "./gardenBloom.ts";
import { gardenSprouts, type GardenSprout } from "./gardenSprouts.ts";
import { sampleVineTrail, vineGeometry } from "./gardenTrails.ts";
import type { GardenGrowth } from "./WindowRoses";
import type { GardenVine } from "./gardenVines";

/** The frame is stored in world coordinates. CSS moves it with the windows.
 * A short pan doesn't resize the buffer or submit another GPU frame. */
export function gardenViewport({ x, y, zoom }: CameraState, view: Size, dpr: number) {
  const pad = 144;
  const w = view.width + 2 * pad, h = view.height + 2 * pad;
  const scale = Math.min(dpr, 2, 4096 / Math.max(w, h), Math.sqrt(6_000_000 / (w * h)));
  return {
    x: (-x - pad) / zoom, y: (-y - pad) / zoom, width: w / zoom, height: h / zoom,
    pixelsX: Math.max(1, Math.floor(w * scale)), pixelsY: Math.max(1, Math.floor(h * scale)), zoom
  };
}

export type GardenViewport = ReturnType<typeof gardenViewport>;

export function holdsGardenViewport(buffer: GardenViewport, camera: CameraState, view: Size): boolean {
  const left = camera.x + buffer.x * camera.zoom, top = camera.y + buffer.y * camera.zoom;
  return left <= -16 && top <= -16 && left + buffer.width * camera.zoom >= view.width + 16
    && top + buffer.height * camera.zoom >= view.height + 16 && camera.zoom <= buffer.zoom * 1.35;
}

export interface GardenTransform {
  x: number; y: number;
  a: number; b: number; c: number; d: number;
}

/** Compose the plant's local tilt with the mirrored group and inner pivot.
 * Local (u,v) maps to (x + a*u + c*v, y + b*u + d*v). */
export function sproutTransform(s: GardenSprout, bounds: SessionBounds, west: boolean): GardenTransform {
  const { position, size } = bounds;
  const sign = west ? 1 : -1;
  const mirror = s.mirror ? -1 : 1;
  const pivot = s.width * bloomRoot[s.variety];
  const angle = s.angle * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const a = sign * mirror * cos, b = mirror * sin, c = -sign * sin, d = cos;
  const rootX = s.left + (s.mirror ? s.width - pivot : pivot);
  return {
    a, b, c, d,
    x: position.x + (west ? rootX : size.width - rootX) - a * pivot - c * s.height,
    y: position.y + size.height - s.bottom - b * pivot - d * s.height
  };
}

function bridge(vine: GardenVine, born: number) {
  const { from, to } = vine;
  const geometry = vineGeometry(to.x - from.x, to.y - from.y);
  const a = Math.cos(geometry.angle), b = Math.sin(geometry.angle);
  return {
    ...geometry, born,
    transform: { x: from.x, y: from.y, a, b, c: -b, d: a },
    crownTransform: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, a: 1, b: 0, c: 0, d: 1 },
    trails: [sampleVineTrail(geometry.length, false), sampleVineTrail(geometry.length, true)]
  };
}

export interface GardenPlant {
  sprout: GardenSprout;
  transform: GardenTransform;
  born: number;
}
export interface GardenFrame {
  plants: GardenPlant[];
  links: ReturnType<typeof bridge>[];
}

/** Keep one timestamp per density level, even when a narrow gap hides an
 * entire row of flowers. Only the visible list needs individual transforms. */
export function createGardenScene() {
  let beds = new Map<string, number[]>();
  let joins = new Map<string, number>();
  let layout: GardenGrowth["vines"] | undefined;
  let revision = -1;
  let paths: GardenVine[] = [];
  return {
    update({ vines, level, home, compact }: GardenGrowth, buffer: GardenViewport, time: number): GardenFrame {
      const area: GardenFrame = { plants: [], links: [] };
      const next = new Map<string, number[]>();
      const connections = new Map<string, number>();
      // Fill the whole reusable rectangle, including branches reaching in
      // from outside it. A reversal can reveal either edge before the next draw.
      const { x, y, width, height } = buffer;
      const margin = 300; // longest outward stem, including its lean, in world units
      const near = (left: number, top: number, right: number, bottom: number) =>
        right >= x - margin && left <= x + width + margin
        && bottom >= y - margin && top <= y + height + margin;

      for (const [id, bounds] of vines.entries()) {
        if (id === "home") continue;
        const { position: p, size: { width, height } } = bounds;
        const visible = near(p.x, p.y, p.x + width, p.y + height);
        const births = beds.get(id) ?? [];
        births.length = Math.min(level, births.length);
        while (births.length < level) births.push(time);
        if (compact || !visible) births.fill(-Infinity);
        next.set(id, births);
        if (!visible) continue;
        const west = p.x + width / 2 < home.width / 2;
        for (const sprout of gardenSprouts({ id, width, height, west, level, grown: 0, space: vines.space(id) })) {
          const born = births[sprout.density - 1]!;
          area.plants.push({ sprout, born, transform: sproutTransform(sprout, bounds, west) });
        }
      }
      if (layout !== vines || revision !== vines.version()) {
        paths = vines.connections();
        revision = vines.version();
        layout = vines;
      }
      for (const vine of paths) {
        const { from, to, key } = vine;
        const visible = near(Math.min(from.x, to.x), Math.min(from.y, to.y),
          Math.max(from.x, to.x), Math.max(from.y, to.y));
        const born = compact || !visible ? -Infinity : joins.get(key) ?? time;
        connections.set(key, born);
        if (visible) area.links.push(bridge(vine, born));
      }
      beds = next;
      joins = connections;
      return area;
    }
  };
}
