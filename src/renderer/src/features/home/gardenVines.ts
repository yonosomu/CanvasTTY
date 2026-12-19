import type { Point, SessionBounds } from "../../../../shared/contracts";

export interface GardenVine {
  key: string;
  from: Point;
  to: Point;
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Candidate extends GardenVine {
  distance: number;
  start: string;
  end: string;
}

const MIN_GAP = 6;
const MAX_GAP = 240;

/** Project the middle of the shared span (or the gap) onto each card. */
function anchor(rect: Rect, x: number, y: number): Point {
  return {
    x: Math.max(rect.left, Math.min(rect.right, x)),
    y: Math.max(rect.top, Math.min(rect.bottom, y))
  };
}

export function gardenVines(cards: readonly { id: string; bounds: SessionBounds }[]): GardenVine[] {
  const boxes = cards.map(({ id, bounds: { position: { x, y }, size: { width, height } } }) => ({
    id, left: x, top: y, right: x + width, bottom: y + height
  })).filter(box => box.right > box.left && box.bottom > box.top)
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  // Keep only the nearest proposal per side, so at most 4n corridors need obstruction checks.
  const nearest = new Map<string, Candidate>();
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      const dx = Math.max(a.left - b.right, b.left - a.right, 0);
      const dy = Math.max(a.top - b.bottom, b.top - a.bottom, 0);
      const distance = dx * dx + dy * dy;
      if (distance < MIN_GAP ** 2 || distance > MAX_GAP ** 2 || a.id === b.id) continue;

      const x = (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2;
      // On long side edges leave the lower corner free for the taller rose stems.
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const y = Math.max(a.top, b.top) + overlap / 2 - Math.max(0, overlap - 180) * .35;
      const from = anchor(a, x, y);
      const to = anchor(b, x, y);
      const forward = dx >= dy ? from.x < to.x : from.y < to.y;
      const before = dx >= dy ? "left" : "top";
      const after = dx >= dy ? "right" : "bottom";
      const start = a.id + ":" + (forward ? after : before);
      const end = b.id + ":" + (forward ? before : after);
      const candidate = { key: JSON.stringify([a.id, b.id]), from, to, start, end, distance };
      for (const side of [start, end]) {
        if (distance < (nearest.get(side)?.distance ?? Infinity)) nearest.set(side, candidate);
      }
    }
  }

  // Reserve the entire gap for the curved stem, including the space on either side of a diagonal.
  const occupied: Rect[] = [...boxes];
  const used = new Set<string>();
  const vines: GardenVine[] = [];
  for (const { key, from, to, start, end } of [...new Set(nearest.values())].sort((a, b) => a.distance - b.distance)) {
    if (used.has(start) || used.has(end)) continue;
    const left = Math.min(from.x, to.x), right = Math.max(from.x, to.x);
    const top = Math.min(from.y, to.y), bottom = Math.max(from.y, to.y);
    if (occupied.some(rect => left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top)) continue;
    occupied.push({ left, right, top, bottom });
    used.add(start);
    used.add(end);
    vines.push({ key, from, to });
  }
  return vines;
}

const OPEN = { left: Infinity, right: Infinity, top: Infinity, bottom: Infinity };

// Keep a gap for the shared vine when two clusters face one another.
function clearance({ position: { x, y }, size: { width, height } }: SessionBounds, cards: Iterable<SessionBounds>) {
  const space = { ...OPEN };
  for (const { position: p, size: s } of cards) {
    if (p.y < y + height && p.y + s.height > y) {
      if (p.x + s.width <= x) space.left = Math.min(space.left, x - p.x - s.width);
      if (p.x >= x + width) space.right = Math.min(space.right, p.x - x - width);
    }
    if (p.x < x + width && p.x + s.width > x) {
      if (p.y + s.height <= y) space.top = Math.min(space.top, y - p.y - s.height);
      if (p.y >= y + height) space.bottom = Math.min(space.bottom, p.y - y - height);
    }
  }
  return space;
}

/** Cards own their live bounds during a drag. Only affected plants and the vine layer
 * subscribe to changes. The camera transforms the scene separately. */
export function createVineLayout(home: SessionBounds) {
  const cards = new Map<string, SessionBounds>([["home", home]]);
  const spaces = new Map<string, { version: number; value: typeof OPEN }>();
  const listeners = new Set<() => void>();
  let version = 0;
  function notify(): void {
    version++;
    for (const listener of listeners) listener();
  }
  return {
    version: () => version,
    // Bounds only. Both renderers see the same live card positions, including uncommitted drags.
    entries: () => cards.entries(),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(id: string, bounds: SessionBounds) {
      cards.set(id, bounds);
      notify();
    },
    remove(id: string) {
      spaces.delete(id);
      if (cards.delete(id)) notify();
    },
    space(id: string) {
      const card = cards.get(id);
      if (!card) return OPEN;
      const cached = spaces.get(id);
      if (cached?.version === version) return cached.value;
      const next = clearance(card, cards.values());
      const prev = cached?.value;
      const value = prev && prev.left === next.left && prev.right === next.right
        && prev.top === next.top && prev.bottom === next.bottom ? prev : next;
      spaces.set(id, { version, value });
      return value;
    },
    connections() {
      return gardenVines(Array.from(cards, ([id, bounds]) => ({ id, bounds })));
    }
  };
}
