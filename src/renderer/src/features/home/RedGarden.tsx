import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AppSettings, SessionSnapshot } from "../../../../shared/contracts";
import { t } from "../../lib/i18n";
import { useWindowHidden } from "../workspace/surfaceLifecycle";
import { terminalCanvasWidgetId } from "../workspace/canvasWidgetFocus";
import { bindGardenCompass } from "./redGardenCompass";

interface RedGardenProps {
  settings: AppSettings;
  rows: SessionSnapshot[];
  index: number;
  paused: boolean;
  suspended: boolean;
  focusedWidgetId: string | null;
  onChange(patch: Partial<AppSettings>): Promise<void>;
  onSelect(session: SessionSnapshot): void;
  onOpen(session: SessionSnapshot): void;
}

export default function RedGarden({
  settings, rows, index, paused, suspended, focusedWidgetId, onChange, onSelect, onOpen
}: RedGardenProps): React.JSX.Element {
  const { locale, redGardenWind: wind, redGardenFlowers: flowers } = settings;
  const selected = rows[index];
  const dial = useRef<HTMLButtonElement>(null);
  const needle = useRef<HTMLElement>(null);
  const compass = useRef<ReturnType<typeof bindGardenCompass>>(undefined);
  const light = settings.appSkin === "red-garden-light";
  const switchLabel = t(locale, light ? "appSkinRedGarden" : "appSkinRedGardenLight");
  useLayoutEffect(() => {
    if (!dial.current || !needle.current || paused) return;
    const binding = bindGardenCompass(dial.current, needle.current);
    compass.current = binding;
    return () => {
      binding?.dispose();
      compass.current = undefined;
    };
  }, [paused]);
  useLayoutEffect(() => {
    if (selected) compass.current?.select(terminalCanvasWidgetId(selected.id));
  }, [selected?.id, selected?.position.x, selected?.position.y, selected?.size.width, selected?.size.height,
    settings.homeClockDesign, flowers, suspended, paused]);
  useLayoutEffect(() => {
    if (focusedWidgetId && !focusedWidgetId.startsWith("home:")) compass.current?.select(focusedWidgetId);
  }, [focusedWidgetId, paused]);
  const label = t(locale, "gardenCompass");
  const next = (delta: number): void => {
    if (rows.length) onSelect(rows[(index + delta + rows.length) % rows.length]);
  };

  return <>
    <div className="garden-prompt" aria-hidden="true">
      <b>david@yonosomu</b> ~ <b>❯</b> ./canvas<i />
    </div>
    <button className="garden-tone" type="button" data-interactive="true"
      aria-label={switchLabel} title={switchLabel}
      onClick={() => void onChange({ appSkin: light ? "red-garden" : "red-garden-light" })}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {light ? <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />
          : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>}
      </svg>
    </button>
    <button className="garden-wind" type="button" data-interactive="true"
      disabled={suspended || !flowers} aria-pressed={wind}
      onClick={() => void onChange({ redGardenWind: !wind })}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
        <path d="M2 8h10a3 3 0 1 0-3-3M4 12h15a3 3 0 1 0-3-3M2 16h11a3 3 0 1 1-3 3" />
      </svg>
      {t(locale, "gardenWind")}<i aria-hidden="true" />
    </button>
    <button ref={dial} className="garden-compass" type="button" data-interactive="true" disabled={!selected}
      aria-label={selected ? `${selected.title} · ${label}` : t(locale, "noActiveSessions")}
      title={selected ? `${selected.title} · ${label}` : undefined}
      onClick={() => rows.length === 1 ? onOpen(selected) : next(1)}
      onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.nativeEvent.isComposing) return;
        if (!["ArrowRight", "ArrowLeft", "Enter"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Enter") {
          if (!event.repeat && selected) onOpen(selected);
        } else next(event.key === "ArrowRight" ? 1 : -1);
      }}>
      <i ref={needle} aria-hidden="true" />
    </button>
    {!suspended && flowers && <FlowerBed motion={wind && !paused && !settings.canvasBackgroundPaused} />}
    <button type="button" className="garden-toggle" data-interactive="true"
      aria-label={t(locale, "gardenFlowers")} title={t(locale, "gardenFlowers")}
      disabled={suspended} aria-pressed={flowers} onClick={() => void onChange({ redGardenFlowers: !flowers })}>
      <b aria-hidden="true">❯</b> ./garden
    </button>
  </>;
}

// A single timer for the visible flowerbed. Fast pointer and wheel events
// only extend the deadline, without a render or a timeout per event.
export function bindGardenWind(bed: HTMLElement, host = window): () => void {
  const idleMs = 20_000;
  const events = ["pointermove", "pointerdown", "wheel", "keydown", "focus"] as const;
  let deadline = host.performance.now() + idleMs;
  const settle = (): void => {
    const remaining = deadline - host.performance.now();
    if (remaining > 0) timer = host.setTimeout(settle, remaining);
    else {
      timer = undefined;
      bed.dataset.windResting = "true";
    }
  };
  let timer: number | undefined = host.setTimeout(settle, idleMs);
  const resume = (): void => {
    deadline = host.performance.now() + idleMs;
    if (timer !== undefined) return;
    delete bed.dataset.windResting;
    timer = host.setTimeout(settle, idleMs);
  };
  for (const event of events) host.addEventListener(event, resume, { capture: true, passive: true });
  return () => {
    if (timer !== undefined) host.clearTimeout(timer);
    for (const event of events) host.removeEventListener(event, resume, true);
    delete bed.dataset.windResting;
  };
}

function FlowerBed({ motion }: { motion: boolean }): React.JSX.Element {
  const bed = useRef<HTMLDivElement>(null);
  const hidden = useWindowHidden();
  const [visible, setVisible] = useState(false);
  const moving = motion && !hidden && visible;
  useEffect(() => {
    if (moving && bed.current) return bindGardenWind(bed.current);
  }, [moving]);

  useEffect(() => {
    if (!bed.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(bed.current);
    return () => observer.disconnect();
  }, []);

  return <div className="garden-bed" ref={bed} aria-hidden="true">
    {moving && <div className="garden-petals">
      <i /><i /><i /><i /><i /><i /><i />
    </div>}
  </div>;
}
