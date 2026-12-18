import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { SessionBounds, Size } from "../../../../shared/contracts";
import type { createVineLayout } from "./gardenVines";

export interface GardenGrowth {
  level: number;
  home: Size;
  vines: ReturnType<typeof createVineLayout>;
  compact?: boolean;
}

// Append new shoots in order so established stems keep their keys and timing.
type Stem = readonly [variety: "rose" | "bloom" | "cup" | "bud", offset: number, height: number, lean: number];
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

interface WindowRosesProps extends SessionBounds {
  garden?: GardenGrowth;
  id: string;
}

const noSubscription = () => () => {};

export function useReducedGardenMotion(enabled: boolean): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (!enabled || typeof matchMedia === "undefined") return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => setReduced(preference.matches);
    changed();
    preference.addEventListener("change", changed);
    return () => preference.removeEventListener("change", changed);
  }, [enabled]);
  return reduced;
}

/** Observe the card footprint including room for the longest outward branch.
 * The placeholder remains in the world so a return never needs a camera listener. */
export function useGardenVisibility(enabled: boolean) {
  const root = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState<boolean | null>(() => typeof IntersectionObserver === "undefined" ? true : null);
  useLayoutEffect(() => {
    if (!enabled || !root.current || typeof IntersectionObserver === "undefined") return;
    let active = true;
    const observer = new IntersectionObserver(entries => {
      if (active && entries.length) setNear(entries[entries.length - 1].isIntersecting);
    }, { rootMargin: "360px" });
    observer.observe(root.current);
    return () => { active = false; observer.disconnect(); };
  }, [enabled]);
  return { root, near };
}

export const WindowRoses = memo(function WindowRoses({ position, size, garden, id }: WindowRosesProps): React.JSX.Element | null {
  const vines = garden?.vines;
  const { x, y } = position;
  const { width, height } = size;
  const { root, near: inRange } = useGardenVisibility(Boolean(garden));
  const level = Math.min(5, garden?.level ?? 0);
  const [settled, setSettled] = useState(0);
  const compact = garden?.compact || inRange === false;
  const grown = compact ? level : Math.min(level, settled);
  useLayoutEffect(() => {
    if (settled !== grown) setSettled(grown);
  }, [settled, grown]);
  useLayoutEffect(() => {
    vines?.set(id, { position: { x, y }, size: { width, height } });
  }, [vines, id, x, y, width, height]);
  useLayoutEffect(() => () => vines?.remove(id), [vines, id]);
  const space = useSyncExternalStore(vines?.subscribe ?? noSubscription, () => vines?.space(id));
  if (!garden) return null;
  const { home } = garden;
  const bottom = y + height;
  const west = x + width / 2 < home.width / 2;
  const seed = id.length ? id.charCodeAt(id.length - 1) : 0;

  const cluster = (stems: readonly Stem[], edge: "outer" | "inner" | "top" | "bottom") => {
    const near = edge === "inner";
    const vertical = edge === "top" || edge === "bottom";
    const count = (density: number) => !density ? 0
      : vertical ? 2 + Math.floor(density / 2) : (near ? 2 : 3) + density;
    const side = vertical ? edge : (near === west ? "right" : "left");
    const gap = space?.[side] ?? Infinity;
    const spread = Math.min(1, gap / 340);
    const scale = vertical ? Math.min(1, width / 480, gap / 168)
      : Math.min(1, height / 290) * Math.min(1, gap / 112, .32 + .68 * gap / 274);
    if (gap < (vertical ? 64 : 18)) return null;
    return stems.slice(0, Math.min(count(level), 1 + Math.floor(gap / 45))).map(([variety, offset, length, lean], i) => {
      const mature = i < count(grown);
      const variation = (seed * (i + 3) % 13) - 6;
      const h = Math.round((length + variation) * scale);
      const w = Math.round(h * .56);
      const angle = lean + variation;
      // The centre of the flower is about three quarters of a stem above the root.
      // Compensate for inward lean so a fully opened rose clears the frame.
      const distance = Math.max(w / 2 + h * .75 * Math.sin(angle * Math.PI / 180), offset * spread);
      const delay = .25 * (i % 4) + (near || edge === "bottom" ? .45 : edge === "top" ? .2 : 0);
      return <i key={edge + i} data-edge={edge} data-rose={variety} data-grown={mature || undefined} style={{
        left: vertical ? width * offset - w / 2 : (near ? width + distance : -distance) - w / 2,
        width: w, height: h,
        bottom: vertical ? (edge === "top" ? height - 7 : 6) : -5 - (i * 3 + seed) % 10,
        rotate: `${(near ? -1 : 1) * angle}deg`,
        scale: near ? "-1 1" : undefined,
        "--delay": `${delay}s`,
        "--duration": `${4.5 + (i * 7 + seed) % 15 / 10}s`
      } as CSSProperties}>{!mature && <><b /><b /><b /></>}</i>;
    });
  };

  return <span ref={root} aria-hidden="true" className="garden-sprout" style={{
    width, height, top: -height,
    transform: `translate(${x}px, ${bottom}px) scaleX(${west ? 1 : -1})`
  }}>
    {inRange && <>
      {cluster(outer, "outer")}{cluster(inner, "inner")}
      {cluster(upper, "top")}{cluster(lower, "bottom")}
      {grown < level && <span className="garden-cycle" key={level}
        onAnimationEnd={() => setSettled(level)} />}
    </>}
  </span>;
}, (a, b) => a.garden === b.garden && a.id === b.id
  && a.position.x === b.position.x && a.position.y === b.position.y
  && a.size.width === b.size.width && a.size.height === b.size.height);
