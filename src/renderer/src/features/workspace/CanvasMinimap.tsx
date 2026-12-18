import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import type {
  CameraState,
  FileCard,
  CanvasMaterial,

  LocaleId,
  MinimapInteractionMode,
  ProviderId,
  SessionBounds,
  Size
} from "../../../../shared/contracts";
import { ProviderIcon } from "../../components/ProviderIcon";
import type { LocalToolId } from "../../../../shared/localTools";
import { t } from "../../lib/i18n";
import type { CameraStore } from "./cameraStore";
import { boundsUnion } from "./canvasCameraGeometry";
import { createGestureSettle } from "./gestureSettle";
import { browserLayerId, filesLayerId, materialLayerId, noteLayerId, pluginLayerId, terminalLayerId } from "./canvasSelectionGesture";

import { minimapContentEqual, type MinimapContent } from "./minimapContent";
import {
  cameraWorldViewport,
  minimapCameraForPointerDrag,
  minimapAreaForBounds,
  minimapLayerTransform,
  minimapPixelArea,
  MINIMAP_SURFACE_SIZE,
  minimapWorldBounds,
  minimapWorldPoint
} from "./minimapGeometry";

interface CanvasMinimapProps extends MinimapContent {
  viewport: RefObject<HTMLDivElement | null>;
  camera: CameraStore;
  locale: LocaleId;
  interactionMode: MinimapInteractionMode;
  onCameraChange(camera: CameraState): void;
  fileCards?: readonly FileCard[];
}

interface MinimapEntity {
  id: string;
  kind: "terminal" | "plugin" | "browser" | "note" | "files" | "material";

  bounds: SessionBounds;
  provider?: ProviderId | LocalToolId;
}

interface MinimapDragState {
  pointerId: number;
  startClient: { x: number; y: number };
  startCamera: CameraState;
  worldBounds: SessionBounds;
  moved: boolean;
}

export const CanvasMinimap = memo(CanvasMinimapView, (previous, next) => (
  previous.viewport === next.viewport
  && previous.camera === next.camera
  && previous.locale === next.locale
  && previous.interactionMode === next.interactionMode
  && previous.onCameraChange === next.onCameraChange
  && sameFileCards(previous.fileCards, next.fileCards)
  && minimapContentEqual(previous, next)
));

function CanvasMinimapView({
  viewport,
  camera,
  homeBounds,
  canvasRegions,
  sessions,
  stickyNotes,
  materials,
  pluginCanvas,
  fileCards = [],
  browserCanvas,
  layerOrder,
  locale,
  interactionMode,
  onCameraChange
}: CanvasMinimapProps): React.JSX.Element {
  const surface = useRef<HTMLSpanElement>(null);
  const dragState = useRef<MinimapDragState | null>(null);
  const [viewportSize, setViewportSize] = useState<Size>({ width: 1, height: 1 });
  const content = useRef<HTMLSpanElement>(null);
  const marker = useRef<HTMLElement>(null);
  const [restingCamera, setRestingCamera] = useState(camera.get);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const update = (): void => {
      const bounds = element.getBoundingClientRect();
      setViewportSize({
        width: Math.max(1, bounds.width),
        height: Math.max(1, bounds.height)
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewport]);

  const entities = useMemo<MinimapEntity[]>(() => [
    ...sessions.map((session) => ({
      id: terminalLayerId(session.id), kind: "terminal" as const, bounds: session, provider: session.terminalTool?.id ?? session.provider
    })),
    ...stickyNotes.map((note) => ({ id: noteLayerId(note.id), kind: "note" as const, bounds: note })),
    ...materials.map((material) => ({ id: materialLayerId(material.id), kind: "material" as const, bounds: material })),
    ...pluginCanvas.map((instance) => ({ id: pluginLayerId(instance.id), kind: "plugin" as const, bounds: instance })),
    ...fileCards.map((card) => ({ id: filesLayerId(card.id), kind: "files" as const, bounds: card })),
    ...(browserCanvas ? [{ id: browserLayerId, kind: "browser" as const, bounds: browserCanvas }] : [])
  ], [browserCanvas, fileCards, materials, pluginCanvas, sessions, stickyNotes]);

  const layerIndices = useMemo(
    () => new Map(layerOrder.map((id, index) => [id, index + 1])),
    [layerOrder]
  );
  const extent = useMemo(
    () => boundsUnion([homeBounds, ...canvasRegions, ...entities.map(entity => entity.bounds)]) ?? homeBounds,
    [homeBounds, canvasRegions, entities]
  );
  const worldBounds = useMemo(
    () => minimapWorldBounds([extent, cameraWorldViewport(restingCamera, viewportSize)]),
    [extent, restingCamera, viewportSize]
  );
  const homeArea = useMemo(
    () => minimapAreaForBounds(homeBounds, worldBounds),
    [homeBounds, worldBounds]
  );
  // Keep the projection used by click/drag current, including between wheel
  // frames. Only settle the icons onto the device pixel grid after motion.
  const liveWorld = useRef(worldBounds);
  useLayoutEffect(() => {
    const layer = content.current, frame = marker.current;
    if (!layer || !frame) return;
    const settle = createGestureSettle(active => {
      if (!active) setRestingCamera(camera.get());
    });
    const update = () => {
      const box = cameraWorldViewport(camera.get(), viewportSize);
      const world = minimapWorldBounds([extent, box]);
      liveWorld.current = world;
      const transform = minimapLayerTransform(worldBounds, world);
      layer.style.transform = transform;
      // Avoid magnifying old subpixel rounding after an abrupt jump from a
      // distant view (for example Home after zooming out).
      if (worldBounds.size.width > world.size.width * 1.5) {
        settle.dispose();
        setRestingCamera(camera.get());
      } else if (transform) settle.mark();
      else settle.dispose();
      const area = minimapAreaForBounds(box, world);
      if (!area) return;
      const pixels = minimapPixelArea(area, window.devicePixelRatio);
      frame.style.transform = `translate(${pixels.x}px, ${pixels.y}px)`;
      frame.style.width = `${pixels.width}px`;
      frame.style.height = `${pixels.height}px`;
    };
    update();
    const unsubscribe = camera.subscribe(update);
    return () => { settle.dispose(); unsubscribe(); };
  }, [camera, extent, viewportSize, worldBounds]);

  const navigate = (clientX: number, clientY: number): void => {
    const element = surface.current;
    if (!element) return;
    const bounds = element.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const target = minimapWorldPoint({
      x: (clientX - bounds.left) / bounds.width,
      y: (clientY - bounds.top) / bounds.height
    }, liveWorld.current);
    const current = camera.get();
    onCameraChange({
      zoom: current.zoom,
      x: viewportSize.width / 2 - target.x * current.zoom,
      y: viewportSize.height / 2 - target.y * current.zoom
    });
  };

  const dragNavigate = (pointerId: number, clientX: number, clientY: number): void => {
    const state = dragState.current;
    const element = surface.current;
    if (!state || state.pointerId !== pointerId || !element) return;
    const bounds = element.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const pointerDelta = {
      x: clientX - state.startClient.x,
      y: clientY - state.startClient.y
    };
    if (!state.moved) {
      if (Math.abs(pointerDelta.x) <= 3 && Math.abs(pointerDelta.y) <= 3) return;
      state.moved = true;
    }
    const next = minimapCameraForPointerDrag(
      interactionMode,
      state.startCamera,
      pointerDelta,
      { width: bounds.width, height: bounds.height },
      state.worldBounds
    );
    if (!next) return;
    onCameraChange(next);
  };

  return (
    <button
      className="canvas-minimap"
      type="button"
      data-interactive="true"
      data-interaction-mode={interactionMode}
      aria-label={t(locale, "minimap")}
      title={t(locale, "minimap")}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (interactionMode === "drag") {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragState.current = {
            pointerId: event.pointerId,
            startClient: { x: event.clientX, y: event.clientY },
            startCamera: camera.get(),
            worldBounds: liveWorld.current,
            moved: false
          };
        } else {
          dragState.current = null;
          navigate(event.clientX, event.clientY);
        }
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        dragNavigate(event.pointerId, event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        dragState.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel={(event) => {
        dragState.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onKeyDown={(event) => {
        const distance = event.shiftKey ? 180 : 72;
        const delta = event.key === "ArrowLeft"
          ? { x: distance, y: 0 }
          : event.key === "ArrowRight"
            ? { x: -distance, y: 0 }
            : event.key === "ArrowUp"
              ? { x: 0, y: distance }
              : event.key === "ArrowDown"
                ? { x: 0, y: -distance }
                : null;
        if (!delta) return;
        event.preventDefault();
        const current = camera.get();
        onCameraChange({ ...current, x: current.x + delta.x, y: current.y + delta.y });
      }}
    >
      <span className="canvas-minimap__surface" ref={surface} aria-hidden="true">
        <span className="canvas-minimap__content" ref={content}>
          {canvasRegions.map((region) => {
            const area = minimapAreaForBounds(region, worldBounds);
            return area ? (
              <i
                className="canvas-minimap__region"
                key={region.id}
                style={{ ...areaStyle(area), "--minimap-region-color": region.color } as CSSProperties}
              />
            ) : null;
          })}
          {homeArea && <i className="canvas-minimap__home" style={areaStyle(homeArea)} />}
          <span className="canvas-minimap__windows">
            {entities.map((entity) => {
              const area = minimapAreaForBounds(entity.bounds, worldBounds);
              if (!area) return null;
              const iconSize = Math.min(16,
                area.width * MINIMAP_SURFACE_SIZE.width - 4,
                area.height * MINIMAP_SURFACE_SIZE.height - 4
              );
              return (
                <i
                  className={`canvas-minimap__entity canvas-minimap__entity--${entity.kind}`}
                  key={entity.id}
                  style={{
                    ...areaStyle(area),
                    zIndex: layerIndices.get(entity.id) ?? 1,
                    "--minimap-icon-size": `${iconSize}px`
                  } as CSSProperties}
                >
                  {entity.provider && iconSize >= 8 && <ProviderIcon provider={entity.provider} size="small" />}
                </i>
              );
            })}
          </span>
        </span>
        <i className="canvas-minimap__viewport" ref={marker} style={{ top: 0, left: 0 }} />
      </span>
    </button>
  );
}

function areaStyle(area: { x: number; y: number; width: number; height: number }): CSSProperties {
  const pixels = minimapPixelArea(area, window.devicePixelRatio);
  return {
    left: pixels.x,
    top: pixels.y,
    width: pixels.width,
    height: pixels.height
  };
}

/** File cards carry no provider, so `minimapContentEqual` does not see them; compare their bounds here. */
function sameFileCards(
  previous: readonly FileCard[] | undefined,
  next: readonly FileCard[] | undefined
): boolean {
  const left = previous ?? [];
  const right = next ?? [];
  return left === right || (
    left.length === right.length
    && left.every((card, index) => (
      card.id === right[index].id
      && card.position.x === right[index].position.x
      && card.position.y === right[index].position.y
      && card.size.width === right[index].size.width
      && card.size.height === right[index].size.height
    ))
  );
}
