import { useEffect, useState, type RefObject } from "react";
import {
  OFFSCREEN_MARGIN,
  OFFSCREEN_SUSPEND_DELAY_MS,
  surfaceLifecycle,
  useWindowHidden
} from "../workspace/surfaceLifecycle";

// Observe the card, not the canvas that may disappear when its backing store is released.
// Chromium tracks the transformed scene. JS only runs when a card crosses the warm margin.
export function useTerminalVisibility(
  card: RefObject<HTMLElement | null>,
  { summary, hidden, focused, fullscreen }: {
    summary: boolean; hidden: boolean; focused: boolean; fullscreen: boolean;
  }
) {
  const [offscreen, setOffscreen] = useState(false);
  const windowHidden = useWindowHidden();
  useEffect(() => {
    const element = card.current;
    if (!element || fullscreen || typeof IntersectionObserver === "undefined") {
      setOffscreen(false);
      return;
    }
    let disposed = false;
    let timer: number | undefined;
    const cancel = (): void => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };
    const observer = new IntersectionObserver((entries) => {
      const latest = entries.at(-1);
      if (disposed || !latest) return;
      if (latest.isIntersecting) {
        cancel();
        setOffscreen(false);
      } else if (timer === undefined) {
        timer = window.setTimeout(() => {
          timer = undefined;
          setOffscreen(true);
        }, OFFSCREEN_SUSPEND_DELAY_MS);
      }
    }, { root: element.closest(".workspace"), rootMargin: `${100 * OFFSCREEN_MARGIN}%` });
    observer.observe(element);
    return () => {
      disposed = true;
      observer.disconnect();
      cancel();
    };
  }, [card, fullscreen]);

  // A fullscreen portal may still have the last intersection from its canvas position.
  // Panning and minimizing must never stop the parser, including replies to a background TUI.
  const parked = windowHidden || (!fullscreen && offscreen);
  const delivery = surfaceLifecycle({ summary, hidden, focused });
  const paint = parked ? "suspended" : delivery;
  return { delivery, paint, parked } as const;
}
