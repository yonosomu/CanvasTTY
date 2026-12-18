import { useEffect, useState } from "react";
import type { AgentProviderId, AppSettings, LocalTool } from "../../../../shared/contracts";
import { ProviderIcon } from "../../components/ProviderIcon";
import { UiIcon } from "../../components/UiIcon";
import { t } from "../../lib/i18n";
import { homeLauncherColumnCount, PROVIDERS, resolveHomeLauncherProviders } from "../../lib/providers";

export default function HomeLauncherDock({ settings, onOpenTerminal, onOpenAgent, onOpenBrowser, onOpenExplorer, onOpenLocalTool }: {
  settings: AppSettings; onOpenTerminal(): void; onOpenAgent(provider: AgentProviderId): void; onOpenBrowser(): void; onOpenExplorer(): void;
  onOpenLocalTool?(tool: LocalTool): void;
}): React.JSX.Element {
  const locale = settings.locale, launcherProviders = resolveHomeLauncherProviders(settings);
  const [tools, setTools] = useState<LocalTool[]>([]);
  const local = Boolean(onOpenLocalTool);
  useEffect(() => {
    if (!local) return;
    let active = true;
    void window.canvasTTY.localTools.list().then(items => {
      if (active) setTools(items);
    }).catch(() => { /* The local workspace may have been shared while listing. */ });
    return () => { active = false; };
  }, [local]);
  return (
        <section
          className="tile launcher-dock"
          style={{ "--launcher-columns": homeLauncherColumnCount(launcherProviders) + (local ? tools.length : 0) } as React.CSSProperties}
        >
          <button className="launcher-button launcher-button--terminal" type="button" onClick={() => onOpenTerminal()} title={t(locale, "terminal")}>
            <ProviderIcon provider="terminal" size="large" /><span>{t(locale, "terminal")}</span>
          </button>
          {launcherProviders.map((provider) => (
            <button className="launcher-button" type="button" key={provider} onClick={() => onOpenAgent(provider)} title={PROVIDERS[provider].label}>
              <ProviderIcon provider={provider} size="large" /><span>{PROVIDERS[provider].label}</span>
            </button>
          ))}
          {onOpenLocalTool && tools.map(tool => {
            const { id, name } = tool;
            const hint = locale === "ru" ? "Выбрать проект и запустить в терминале" : "Choose a project and start in a terminal";
            return (
              <button type="button" className="launcher-button launcher-button--local" key={id}
                onClick={() => onOpenLocalTool(tool)} title={`${name} — ${hint}`} aria-label={name}>
                <ProviderIcon provider={id} size="large" />
                <span>{id === "deepseek" ? "DeepSeek" : name}</span>
              </button>
            );
          })}
          <button
            className="launcher-button launcher-button--browser"
            type="button"
            onClick={onOpenBrowser}
            title={t(locale, "browser")}
            aria-label={t(locale, "browser")}
          >
            <UiIcon name="browser" size="3.23em" /><span>{t(locale, "browser")}</span>
          </button>
          <button className="launcher-button launcher-button--files" type="button" onClick={onOpenExplorer}
            title={locale === "ru" ? "Файлы — проводник и предпросмотр" : "Files — explorer and previews"}
            aria-label={locale === "ru" ? "Открыть проводник" : "Open file explorer"}>
            <UiIcon name="folder-open" size="3.23em" /><span>{locale === "ru" ? "Файлы" : "Files"}</span>
          </button>
        </section>
  );
}
