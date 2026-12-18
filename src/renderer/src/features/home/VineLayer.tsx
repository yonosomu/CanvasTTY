import { memo, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useGardenVisibility, type GardenGrowth } from "./WindowRoses";
import type { GardenVine } from "./gardenVines";

type VineProps = Pick<GardenVine, "from" | "to"> & Pick<GardenGrowth, "compact">;
const Vine = memo(function Vine({ from, to, compact }: VineProps): React.JSX.Element {
  const { root, near } = useGardenVisibility(true);
  const [grown, setGrown] = useState(false);
  useLayoutEffect(() => {
    if (compact || near === false) setGrown(true);
  }, [compact, near]);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const bend = Math.min(24, length * .28);
  const leaf = Math.min(56, length * .58);
  const crown = Math.min(46, length * .72);
  const angle = Math.atan2(dy, dx);
  // Two tips cross the centre, then curl back around their partner's stem.
  const trail = `M -4 0 C ${.06 * length} 0 ${.09 * length} ${-bend} ${.23 * length} ${-bend * .68}
    S ${.42 * length} ${bend * .44} ${.5 * length} 0
    S ${.63 * length} ${-bend * .6} ${.68 * length} ${bend * .13}`;
  return <span ref={root} aria-hidden="true" className="garden-vine" data-grown={grown || compact || undefined} style={{
    left: from.x, top: from.y, width: length, transform: `rotate(${angle}rad)`
  }}>
    {near && <>
      <svg width={length} height="1" fill="none" focusable="false">
        <path className="garden-vine__stem" d={trail} pathLength="1" />
        <path className="garden-vine__stem" d={trail} pathLength="1" transform={`translate(${length} 0) scale(-1 .8)`} />
      </svg>
      <b className="garden-vine__leaves" style={{ width: leaf, left: "23%", top: -bend * .68, rotate: "-12deg" }} />
      <b className="garden-vine__leaves" style={{ width: leaf * .83, left: "77%", top: -bend * .544, rotate: "156deg" }} />
      <i style={{ width: crown, height: crown, rotate: `${-angle}rad` }}
        onAnimationEnd={event => { if (event.animationName === "garden-open") setGrown(true); }} />
    </>}
  </span>;
}, (a, b) => a.compact === b.compact && a.from.x === b.from.x && a.from.y === b.from.y && a.to.x === b.to.x && a.to.y === b.to.y);

/** Isolate live drag updates from the rest of the workspace. */
export function GardenVines({ vines, compact }: Pick<GardenGrowth, "vines" | "compact">): React.JSX.Element {
  const version = useSyncExternalStore(vines.subscribe, vines.version);
  const links = useMemo(() => vines.connections(), [vines, version]);
  return <>{links.map(link => <Vine key={link.key} from={link.from} to={link.to} compact={compact} />)}</>;
}
