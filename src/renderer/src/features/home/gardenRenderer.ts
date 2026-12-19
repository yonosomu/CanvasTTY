import type { CameraStore } from "../workspace/cameraStore";
import type { GardenGrowth } from "./WindowRoses";
import { createGardenScene, gardenViewport, holdsGardenViewport, type GardenViewport, type GardenFrame } from "./gardenScene.ts";
import { createGardenBatch } from "./gardenBatch.ts";
import { createGardenDevice } from "./gardenGL.ts";
import atlasURL from "../../assets/red-garden/garden-atlas.webp";

export interface GardenMotion {
  garden: GardenGrowth;
  light: boolean;
  moving: boolean;
  hidden: boolean;
}

// Decode off the main thread. Uploading the original HTMLImageElement can
// otherwise synchronously decode and premultiply the entire atlas on launch.
export async function decodeGardenAtlas(signal: AbortSignal) {
  const response = await fetch(atlasURL, { signal });
  if (!response.ok) throw Error("Garden atlas unavailable");
  return createImageBitmap(await response.blob(), { premultiplyAlpha: "premultiply" });
}

export function paintGarden(canvas: HTMLCanvasElement, viewport: HTMLElement, camera: CameraStore,
  initial: GardenMotion, image: ImageBitmap, failed: (painted: boolean) => void) {
  const device = createGardenDevice(canvas, image);
  const scene = createGardenScene();
  const batch = createGardenBatch();
  const size = { width: viewport.clientWidth, height: viewport.clientHeight };
  let motion = initial;
  let frame: GardenFrame | undefined;
  let area: GardenViewport | undefined;
  let request = 0, draws = 0, growing = 0, diagnosticAt = -Infinity, lastPaint = -Infinity;
  let dirty = true, stopped = false;
  let elapsed = 0, last = performance.now();

  // Advance only while the scene is visible and the camera is still.
  // Time is in seconds throughout the geometry code.
  function advance() {
    const now = performance.now();
    if (!motion.moving && !motion.hidden) elapsed += (now - last) / 1000;
    last = now;
  }

  function schedule() {
    if (!stopped && !motion.hidden && !request) request = requestAnimationFrame(paint);
  }
  function invalidate() {
    dirty = true;
    schedule();
  }
  function resize() {
    size.width = viewport.clientWidth;
    size.height = viewport.clientHeight;
    area = undefined;
    invalidate();
  }
  // Both gestures and short jumps can reuse the cached world rectangle.
  // After a pinch, refine the final scale even if the buffer still fits.
  function reusable(rect: GardenViewport | undefined): rect is GardenViewport {
    const current = camera.get();
    return !!rect && (motion.moving || current.zoom === rect.zoom) && holdsGardenViewport(rect, current, size);
  }
  function paint() {
    request = 0;
    if (stopped || motion.hidden || !size.width || !size.height) return;
    advance();
    if (!dirty) {
      if (!growing || motion.moving) return;
      // The slow growth of a plant needs at most 30 updates per second.
      // Camera movement stays on the compositor's full refresh cadence.
      if (elapsed - lastPaint < .031) { schedule(); return; }
    }
    try {
      const changed = dirty;
      if (!reusable(area)) {
        area = gardenViewport(camera.get(), size, window.devicePixelRatio || 1);
        canvas.style.left = area.x + "px";
        canvas.style.top = area.y + "px";
        canvas.style.width = area.width + "px";
        canvas.style.height = area.height + "px";
        dirty = true;
      }
      if (!frame || dirty) frame = scene.update(motion.garden, area, elapsed);
      dirty = false;
      const previous = growing;
      growing = batch.fill(frame, area, elapsed, motion.light);
      device.draw(batch, area, motion.light);
      lastPaint = elapsed;
      draws++;
      // The isolated benchmark reads counters outside timed intervals.
      if (changed || previous !== growing || elapsed >= diagnosticAt || !growing) {
        diagnosticAt = elapsed + .25;
        canvas.dataset.stems = String(frame.plants.length);
        canvas.dataset.vines = String(frame.links.length);
        canvas.dataset.growing = String(growing);
        canvas.dataset.paints = String(draws);
      }
      if (growing && !motion.moving) schedule();
    } catch {
      fail();
    }
  }

  const observer = new ResizeObserver(resize);
  let unsubscribe = initial.garden.vines.subscribe(invalidate);
  function followCamera() {
    if (!reusable(area)) invalidate();
  }
  const unwatch = camera.subscribe(followCamera);
  const dispose = () => {
    if (stopped) return;
    stopped = true;
    if (request) cancelAnimationFrame(request);
    observer.disconnect();
    window.removeEventListener("resize", resize);
    canvas.removeEventListener("webglcontextlost", fail);
    unsubscribe();
    unwatch();
    device.dispose();
  };
  function fail() {
    if (stopped) return;
    dispose();
    failed(draws > 0);
  }
  canvas.addEventListener("webglcontextlost", fail);
  window.addEventListener("resize", resize);
  observer.observe(viewport);
  schedule();
  return {
    update(next: GardenMotion) {
      if (stopped) return;
      advance();
      const prev = motion;
      motion = next;
      if (motion.garden.vines !== prev.garden.vines) {
        // A Home resize replaces the layout, not the underlying canvas.
        unsubscribe();
        unsubscribe = motion.garden.vines.subscribe(invalidate);
      }
      if (motion.hidden) {
        if (request) cancelAnimationFrame(request);
        request = 0;
      } else if (motion.garden !== prev.garden || motion.light !== prev.light || prev.hidden) {
        invalidate();
      } else if (prev.moving && !motion.moving) {
        followCamera();
        if (growing) schedule();
      }
    },
    dispose
  };
}
