import type { Point } from "../../../../shared/contracts";
import { compassAngle } from "./redGardenLayout.ts";

function center(element: Element): Point {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

// Pointer, dial and live card rects all use viewport coordinates. This also
// covers local drag previews, where the stored session bounds are still old.
export function bindGardenCompass(dial: HTMLElement, needle: HTMLElement) {
  const workspace = dial.closest(".workspace");
  if (!workspace) return;
  let frame: number | undefined;
  let angle = 0;
  let visible = true;
  let target: Element | Point | null = null;
  const findWindow = (id: string) => workspace.querySelector(
    `.workspace__windows [data-canvas-widget-id="${CSS.escape(id)}"]`
  );

  const draw = (): void => {
    frame = undefined;
    if (!target || !visible || document.hidden) return;
    if (target instanceof Element && !target.isConnected) return;
    const point = target instanceof Element ? center(target) : target;
    const next = compassAngle(center(dial), point, angle);
    if (Math.abs(next - angle) < .05) return;
    angle = next;
    needle.style.transform = `rotate(${angle}deg)`;
  };
  const pointTo = (next: Element | Point | null): void => {
    target = next;
    if (visible && frame === undefined) frame = requestAnimationFrame(draw);
  };
  const track = (event: Event): void => {
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest(".workspace__windows [data-canvas-widget-id]");
    if (card) return pointTo(card);
    const row = event.target.closest<HTMLElement>("[data-garden-target]");
    if (row?.dataset.gardenTarget) return pointTo(findWindow(row.dataset.gardenTarget));
    if (visible && event.type === "pointermove" && event instanceof PointerEvent) {
      pointTo({ x: event.clientX, y: event.clientY });
    }
  };
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && target) pointTo(target);
  });
  observer.observe(dial);
  const events = ["pointermove", "pointerdown", "focusin"];
  for (const name of events) workspace.addEventListener(name, track, { passive: true, capture: true });
  return {
    select(id: string) { pointTo(findWindow(id)); },
    dispose() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      for (const name of events) workspace.removeEventListener(name, track, true);
      observer.disconnect();
    }
  };
}
