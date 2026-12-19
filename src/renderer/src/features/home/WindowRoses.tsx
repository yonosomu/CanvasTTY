import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { SessionBounds, Size } from "../../../../shared/contracts";
import type { createVineLayout } from "./gardenVines";
import { gardenSprouts } from "./gardenSprouts";

export interface GardenGrowth {
  level: number;
  home: Size;
  vines: ReturnType<typeof createVineLayout>;
  compact?: boolean;
  accelerated?: boolean;
}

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
  const dom = Boolean(garden && !garden.accelerated);
  const { root, near: inRange } = useGardenVisibility(dom);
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
  const space = useSyncExternalStore((dom && vines?.subscribe) || noSubscription, () => dom ? vines?.space(id) : undefined);
  if (!garden || !dom) return null;
  const { home } = garden;
  const bottom = y + height;
  const west = x + width / 2 < home.width / 2;

  return <span ref={root} aria-hidden="true" className="garden-sprout" style={{
    width, height, top: -height,
    transform: `translate(${x}px, ${bottom}px) scaleX(${west ? 1 : -1})`
  }}>
    {inRange && <>
      {gardenSprouts({ id, width, height, west, level, grown, space }).map(sprout => (
        <i key={sprout.key} data-edge={sprout.edge} data-rose={sprout.variety} data-grown={sprout.mature || undefined} style={{
          left: sprout.left, width: sprout.width, height: sprout.height, bottom: sprout.bottom,
          rotate: `${sprout.angle}deg`,
          scale: sprout.mirror ? "-1 1" : undefined,
          "--delay": `${sprout.delay}s`,
          "--duration": `${sprout.duration}s`
        } as CSSProperties}>{!sprout.mature && <><b /><b /><b /></>}</i>
      ))}
      {grown < level && <span className="garden-cycle" key={level}
        onAnimationEnd={() => setSettled(level)} />}
    </>}
  </span>;
}, (a, b) => a.garden === b.garden && a.id === b.id
  && a.position.x === b.position.x && a.position.y === b.position.y
  && a.size.width === b.size.width && a.size.height === b.size.height);
