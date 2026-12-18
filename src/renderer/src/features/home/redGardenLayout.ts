import type { AppSkinId, CameraState, CanvasOverlayPlacement, HomeGridSize, HomeWidgetPlacement, Point, Size } from "../../../../shared/contracts";
import { DEFAULT_HOME_GRID_SIZE, DEFAULT_HOME_LAYOUT } from "../../../../shared/contracts.ts";

// Only these two existing arrangements opt in to the presentation grid. A manual
// resize, a moved tile, or a plugin contribution must keep its own hit targets.
const personalLayout: HomeWidgetPlacement[] = [
  { widgetId: "core.limits", column: 0, row: 0, columnSpan: 6, rowSpan: 2 },
  { widgetId: "core.sessions", column: 6, row: 0, columnSpan: 6, rowSpan: 6 },
  { widgetId: "core.clock", column: 0, row: 2, columnSpan: 6, rowSpan: 4 },
  { widgetId: "core.launcher", column: 0, row: 6, columnSpan: 10, rowSpan: 2 },
  { widgetId: "core.settings", column: 10, row: 6, columnSpan: 2, rowSpan: 2 }
];

export function redGardenLayout(
  skin: AppSkinId,
  grid: HomeGridSize,
  layout: readonly HomeWidgetPlacement[],
  editing: boolean,
  shared: boolean
): "personal" | "standard" | undefined {
  if ((skin !== "red-garden" && skin !== "red-garden-light") || editing || shared) return;
  const personal = grid.columns === 12 && grid.rows === 8;
  if (!personal && (grid.columns !== DEFAULT_HOME_GRID_SIZE.columns || grid.rows !== DEFAULT_HOME_GRID_SIZE.rows)) return;
  const expected = personal ? personalLayout : DEFAULT_HOME_LAYOUT;
  if (layout.length !== expected.length) return;
  const matches = expected.every(slot => layout.some(current =>
    current.widgetId === slot.widgetId && current.column === slot.column && current.row === slot.row &&
    current.columnSpan === slot.columnSpan && current.rowSpan === slot.rowSpan
  ));
  if (matches) return personal ? "personal" : "standard";
}

export function gardenSelection(
  rows: readonly { id: string }[], selected: string | null, active: string | null
): number {
  const match = rows.findIndex(row => row.id === selected);
  if (match >= 0) return match;
  const current = rows.findIndex(row => row.id === active);
  return current >= 0 ? current : (rows.length ? 0 : -1);
}

// The minimap (190×122, inset 18) must not cover the gear or status count.
// Fit only an explicit Home view; manual camera gestures remain unrestricted.
export function gardenHomeCamera(
  viewport: Size, home: Size, placement: CanvasOverlayPlacement, zoomSteps: readonly number[]
): CameraState {
  const mapSide = 18 + 190 + 12;
  const otherSide = 24;
  const top = 24;
  const bottom = 18 + 44 + 12;
  const freeWidth = viewport.width - mapSide - otherSide;
  const freeHeight = viewport.height - top - bottom;
  const zoom = zoomSteps.find(step => home.width * step <= freeWidth && home.height * step <= freeHeight) ?? .2;
  const left = placement.endsWith("left") ? mapSide : otherSide;
  return {
    zoom,
    x: left + Math.round((freeWidth - home.width * zoom) / 2),
    y: top + Math.round((freeHeight - home.height * zoom) / 2)
  };
}

// The SVG points north. Keep the unwrapped angle so crossing north or the
// negative x axis never sends a CSS transition the long way around the dial.
export function compassAngle(origin: Point, target: Point, previous = 0): number {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  if (Math.hypot(dx, dy) < 1) return previous;
  const bearing = Math.atan2(dx, -dy) * 180 / Math.PI;
  return previous + ((bearing - previous % 360 + 540) % 360) - 180;
}
