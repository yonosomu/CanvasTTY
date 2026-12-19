import { useLayoutEffect, useRef, type RefObject } from "react";
import type { CameraStore } from "../workspace/cameraStore";
import { useWindowHidden } from "../workspace/surfaceLifecycle";
import type { GardenMotion, paintGarden } from "./gardenRenderer";

interface Props extends GardenMotion {
  camera: CameraStore;
  viewport: RefObject<HTMLDivElement | null>;
  onFailure(painted: boolean): void;
}

/** Load GPU code and pixels only when the first decorated window appears.
 * Keep registering bounds during startup and fallback without remounting cards. */
export function GardenCanvas({ camera, viewport, garden, light, moving, hidden: covered, onFailure }: Props) {
  const hidden = useWindowHidden() || covered;
  const canvas = useRef<HTMLCanvasElement>(null);
  const binding = useRef<ReturnType<typeof paintGarden> | undefined>(undefined);
  const motion = useRef({ garden, light, moving, hidden });
  useLayoutEffect(() => {
    motion.current = { garden, light, moving, hidden };
    binding.current?.update(motion.current);
  }, [garden, light, moving, hidden]);

  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function start() {
      const renderer = await import("./gardenRenderer");
      if (signal.aborted) return;
      const image = await renderer.decodeGardenAtlas(signal);
      try {
        if (signal.aborted) return;
        if (!canvas.current || !viewport.current) throw Error("Garden viewport unavailable");
        binding.current = renderer.paintGarden(canvas.current, viewport.current, camera, motion.current, image, onFailure);
      } finally {
        image.close();
      }
    }
    void start().catch(() => { if (!signal.aborted) onFailure(false); });
    return () => {
      controller.abort();
      binding.current?.dispose();
      binding.current = undefined;
    };
  }, [camera, viewport, onFailure]);
  return <canvas className="garden-canvas" ref={canvas} aria-hidden="true" />;
}
