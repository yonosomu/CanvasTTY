import { lazy, Suspense } from "react";
import type { AppSettings, LocaleId } from "../../../../shared/contracts";
import { ClockTile } from "./ClockTile";
import { PixelDigits } from "./PixelDigits";

const Dashboard = lazy(() => import("./ClockWidget"));

export function HomeClock({ locale, now, settings, garden, onChange, onEditorPresenceChange }: {
  locale: LocaleId;
  now: Date;
  settings: AppSettings;
  garden?: boolean;
  onEditorPresenceChange?(present: boolean): void;
  onChange?(patch: Partial<AppSettings>): Promise<void>;
}): React.JSX.Element {
  if (settings.homeClockDesign === "new") {
    return <Suspense fallback={null}><Dashboard locale={locale} now={now} settings={settings} onChange={onChange}
      onEditorPresenceChange={onEditorPresenceChange} /></Suspense>;
  }
  const formatLocale = locale === "ru" ? "ru-RU" : "en-GB";
  const time = now.toLocaleTimeString(formatLocale, { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString(formatLocale, garden
    ? { weekday: "long", day: "numeric", month: "long" }
    : { weekday: "short", day: "numeric", month: "long", year: "numeric" });

  return (
    <ClockTile settings={settings}>
      <time className="clock-tile__time" dateTime={now.toISOString()}>{settings.homeClockFont === "pixel"
        ? <PixelDigits value={time} /> : garden ? <>{time.slice(0, 2)}<span className="garden-colon">:</span>{time.slice(3)}</> : time}</time>
      <span className="clock-tile__date">{date}</span>
    </ClockTile>
  );
}
