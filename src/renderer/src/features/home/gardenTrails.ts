// One cubic (C) and two smooth cubics (S), in local CSS pixels.
function curve(length: number) {
  const bend = Math.min(24, length * .28);
  return {
    bend,
    start: [-4, 0],
    rise: [.06 * length, 0, .09 * length, -bend, .23 * length, -bend * .68],
    cross: [.42 * length, bend * .44, .5 * length, 0],
    curl: [.63 * length, -bend * .6, .68 * length, bend * .13]
  } as const;
}

export function vineGeometry(dx: number, dy: number) {
  const length = Math.hypot(dx, dy);
  const { bend, start, rise, cross, curl } = curve(length);
  const trail = `M ${start.join(" ")} C ${rise.join(" ")}
    S ${cross.join(" ")}
    S ${curl.join(" ")}`;
  return {
    length, bend, trail,
    leaf: Math.min(56, length * .58),
    crown: Math.min(46, length * .72),
    angle: Math.atan2(dy, dx)
  };
}

export interface VineTrailSample {
  x: number;
  y: number;
  progress: number;
}

/** Match SVG pathLength="1": measure the path before reflecting the second
 * stem. Both tips reach the same point in their growth cycle together. */
export function sampleVineTrail(length: number, mirrored: boolean): VineTrailSample[] {
  const { start, rise, cross, curl } = curve(length);
  const samples: VineTrailSample[] = [{ x: start[0], y: start[1], progress: 0 }];
  const steps = 16;
  let controlX = 0, controlY = 0;
  function cubic(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): void {
    const origin = samples.at(-1)!;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      const x = u ** 3 * origin.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3;
      const y = u ** 3 * origin.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3;
      const previous = samples.at(-1)!;
      samples.push({ x, y, progress: previous.progress + Math.hypot(x - previous.x, y - previous.y) });
    }
    controlX = x2;
    controlY = y2;
  }
  cubic(...rise);
  for (const [x2, y2, x3, y3] of [cross, curl]) {
    // SVG S reflects the previous control point about the join.
    const { x, y } = samples.at(-1)!;
    cubic(2 * x - controlX, 2 * y - controlY, x2, y2, x3, y3);
  }
  const total = samples.at(-1)!.progress;
  for (const sample of samples) {
    sample.progress /= total;
    if (mirrored) {
      sample.x = length - sample.x;
      sample.y *= .8;
    }
  }
  return samples;
}
