# CanvasTTY — реестр проверок

**Срез от 19 декабря 2026 года · macOS 26.6.2 arm64 · Node 26.9.0 · CanvasTTY 2.0.0**

[Оглавление проекта](../spec/overview.md) · [План](plan.md) · [Связи](../spec/integration.md)

Всего сценариев — 167. В этом срезе **PASS** — 117, **PARTIAL** — 48, **BLOCKED** — 0, **NOT TESTED** — 2.

## Как читать результаты

В заголовке каждого раздела есть ссылка на правила модуля, реализацию и
ручные шаги по тем же ID. Указанные рядом тесты иллюстрируют основание
проверки. Ссылка на реализацию или стенд показывает, где проверять функцию,
и сама по себе не подтверждает её работу. Раскрывающиеся списки рядом с
таблицами указывают смежные проверки. Ссылки охватывают все файлы наборов
Node в tests, Even G2 и CanvasLink, включая платформенные пропуски.
Сопоставление файла с ID помогает выбрать регрессионные проверки.
Оно не гарантирует, что весь сценарий покрыт этим файлом.

- **PASS** — ожидаемый результат подтверждён в обозначенных условиях.
  Для Unit и Integration это проверяемый контракт на тестовых данных.
  Результат не распространяется автоматически на другие ОС и внешние CLI.
- **PARTIAL** — проверена часть сценария. В последнем столбце указано,
  что остаётся воспроизвести на реальном интерфейсе, устройстве или ОС.
- **NOT TESTED** — проверки с подходящими условиями не проводились.
  **BLOCKED** — известна причина, которая воспрепятствовала проверке.
  **FAIL** — зафиксировано расхождение с ожидаемым результатом.
- **Component** — тест элемента интерфейса. **UI** — проверка в окне
  приложения. **PTY** — реальная терминальная сессия. **Auto, UI**
  и **Auto, Manual** означают пройденные автоматические проверки части
  сценария и ещё необходимую очную проверку остальной части.

Штатная и локальная версии рассматриваются в одном реестре. Отдельно
проверялись установленная Personal, тестовая копия её интерфейса, реальные
dsh 0.2.2-rc.2 и dsh-TUI 0.21.3. Для тестовых запусков не требовались
обращения к платной модели, подтверждение доверия чужому проекту или
передача реальных пользовательских данных получателю отчётов.

## [CanvasTTY — спецификация проекта](../spec/overview.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| OV-01 | Раздельная установка | Manual | PASS | [electron-builder.personal.cjs](../electron-builder.personal.cjs) | Сверены идентификаторы и две папки данных. Обе установки прошли локальный `codesign --verify --deep --strict` |
| OV-02 | Возврат на домашний экран | UI, Manual | PASS | [index.ts](../src/main/index.ts) | Personal открылась без активных сессий. Язык русский, восстановление отключено, сохранена личная история без тестовых папок |
| OV-03 | Список разрешений | Manual | PASS | [ProviderRuntimeLaunch.ts](../src/main/services/agent-runtime/ProviderRuntimeLaunch.ts) | 22 декабря 2026 года при переименовании перенесены пять команд статуса Hermes. Двоичные файлы помощника совпали, остальные разрешения сохранены. |
| OV-04 | Смена статусов | Integration | PASS | [hermes-profile-runtime-hooks](../tests/hermes-profile-runtime-hooks.test.mjs) | Все пять синтетических событий прошли через canvastty-helper из установленной Personal, RuntimeGateway и TerminalManager. Получены idle → working → needs_approval с тоном waiting → working → idle. Живой диалог с моделью не использовался |

## [Приложение, окна и профиль](../spec/core.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| AP-01 | Один экземпляр | Auto, UI | PARTIAL | [startup-lifecycle](../tests/startup-lifecycle.test.mjs), [window-state](../tests/window-state.test.mjs) | Повторить запуск с системной ссылкой |
| AP-02 | Готовность служб | Auto, UI | PARTIAL | [ipc-readiness-gate](../tests/ipc-readiness-gate.test.mjs), [startup-independent-loads](../tests/startup-independent-loads.test.mjs), [renderer-boot-sequence](../tests/renderer-boot-sequence.test.mjs) | Проверить также видимость стартовой ошибки в Electron |
| AP-03 | Возврат окна | Auto, UI | PARTIAL | [window-state](../tests/window-state.test.mjs), [uncaught-error-recovery](../tests/uncaught-error-recovery.test.mjs), [session-reconciliation](../tests/session-reconciliation.test.mjs) | Проверить реальный Dock и потерю renderer |
| AP-04 | Выход | Integration | PASS | [mac-shutdown](../tests/mac-shutdown.test.mjs), [terminal-quit-exits](../tests/terminal-quit-exits.test.mjs) | Выход на Mac дождался PTY и независимой очистки после ошибки тестового сервиса |
| AP-05 | Геометрия окна | Auto, UI | PARTIAL | [window-chrome](../tests/window-chrome.test.mjs), [titlebar-layout](../tests/titlebar-layout.test.mjs), [ui-scale-chrome](../tests/ui-scale-chrome.test.mjs) | Нужна физическая смена дисплея |
| ST-01 | Поиск настроек | Auto, UI | PARTIAL | [settings-search](../tests/settings-search.test.mjs), [settings-polling](../tests/settings-polling.test.mjs), [settings-idle-polling](../tests/settings-idle-polling.test.mjs) | Сверить переход и фокус в окне |
| ST-02 | Защита профиля | Integration | PASS | [settings-file-preservation](../tests/settings-file-preservation.test.mjs), [atomic-write-cleanup](../tests/atomic-write-cleanup.test.mjs) | Сверены сохранность новой версии, резервирование и повтор записи во временном профиле |
| ST-03 | Наследование настроек | Integration | PASS | [settings-normalizer](../tests/settings-normalizer.test.mjs), [session-restore-v2](../tests/session-restore-v2.test.mjs), [settings-persistence](../tests/settings-persistence.test.mjs) | Миграция старого переключателя и повторное чтение настроек прошли |
| ST-04 | Предустановки клавиш | Auto, UI | PARTIAL | [app-shortcuts](../tests/app-shortcuts.test.mjs), [ru-shortcut-hints-i18n](../tests/ru-shortcut-hints-i18n.test.mjs), [canvas-navigation-shortcut](../tests/canvas-navigation-shortcut.test.mjs) | Проверить физическую клавиатуру и смену раскладки |

<details><summary>Смежные тесты модуля</summary>

- AP-01 — [boot-marks](../tests/boot-marks.test.mjs), [app-hardening](../tests/app-hardening.test.mjs)
- AP-03 — [window-ipc-contract](../tests/window-ipc-contract.test.mjs)
- AP-04 — [mac-application-menu](../tests/mac-application-menu.test.mjs), [stdio](../tests/stdio.test.mjs)
- ST-01 — [settings-ui](../tests/settings-ui.test.mjs), [modal-presence](../tests/modal-presence.test.mjs)
- ST-04 — [edit-context-menu](../tests/edit-context-menu.test.mjs)

</details>

## [Home, холст, карточки и фокус](../spec/workspace.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| HM-01 | Сетка Home | Auto, UI | PARTIAL | [home-layout](../tests/home-layout.test.mjs), [home-launcher-providers](../tests/home-launcher-providers.test.mjs), [settings-normalizer](../tests/settings-normalizer.test.mjs) | Повторить перетаскивание и чтение в приложении |
| HM-02 | Часы и таймеры | Unit | PASS | [home-time](../tests/home-time.test.mjs), [home-clock-schedule](../tests/home-clock-schedule.test.mjs) | На управляемых часах пауза, смена времени и чтение после перезапуска дали ожидаемые значения |
| HM-03 | Медиа | Integration | PASS | [home-media](../tests/home-media.test.mjs), [renderer-home-media-race](../tests/renderer-home-media-race.test.mjs) | Запоздалое чтение не восстановило отменённый выбор |
| HM-04 | Очередь внимания | Unit | PASS | [attention-notifications](../tests/attention-notifications.test.mjs), [attention-queue](../tests/attention-queue.test.mjs), [attention-queue-settings](../tests/attention-queue-settings.test.mjs) | Проверены задержка и отмена уведомления, системная служба заменена тестовой |
| CV-01 | Камера | Auto, UI | PARTIAL | [canvas-camera-geometry](../tests/canvas-camera-geometry.test.mjs), [canvas-zoom-limits](../tests/canvas-zoom-limits.test.mjs), [minimap-geometry](../tests/minimap-geometry.test.mjs) | В скрытом Electron проверены сдвиг рамки, выбор Home во время движения и переход к терминалу, отдаление до 41,6% и возврат. Границы и точка под курсором проверены в тестах геометрии, физический ввод отдельно |
| CV-02 | Жест и фокус | Auto, UI | PARTIAL | [canvas-wheel-routing](../tests/canvas-wheel-routing.test.mjs), [canvas-edge-pan-blur](../tests/canvas-edge-pan-blur.test.mjs), [canvas-widget-focus](../tests/canvas-widget-focus.test.mjs) | Проверить нативную поверхность браузера и трекпад |
| CV-03 | Выделение и перенос | Auto, UI | PARTIAL | [canvas-selection-gestures](../tests/canvas-selection-gestures.test.mjs), [canvas-stacking](../tests/canvas-stacking.test.mjs), [snap](../tests/snap.test.mjs) | Проверить разнотипные карточки |
| CV-04 | Границы области | Unit | PASS | [canvas-regions](../tests/canvas-regions.test.mjs) | Сверены точные координаты вложенного и пересекающего область окна |
| CV-05 | Отмена сортировки | Unit | PASS | [canvas-auto-sort](../tests/canvas-auto-sort.test.mjs) | Набор позиций для отмены исключил изменённые после сортировки |
| CV-06 | Быстрые команды | Auto, UI | PARTIAL | [radial-launcher](../tests/radial-launcher.test.mjs), [canvas-context-menu](../tests/canvas-context-menu.test.mjs), [canvas-launcher-settings](../tests/canvas-launcher-settings.test.mjs) | Проверить поиск и положение меню у края |
| CV-07 | Заметки | Auto, UI | PARTIAL | [sticky-notes](../tests/sticky-notes.test.mjs), [sticky-note-text](../tests/sticky-note-text.test.mjs), [sticky-note-gestures](../tests/sticky-note-gestures.test.mjs) | Проверить ввод, колесо и восстановление вместе |
| CV-08 | Панорамирование над Home | Unit, Component, UI | PARTIAL | [canvas-wheel-routing](../tests/canvas-wheel-routing.test.mjs) | В Personal над пустым списком холст сдвинулся и вернулся по «Домой». В Chromium проверены короткий и длинный списки, смена направления и продолжение жеста. Физический тачпад не проверен |
| UI-01 | Значки | UI, Unit | PARTIAL | [provider-icon-assets](../tests/provider-icon-assets.test.mjs), [minimap-geometry](../tests/minimap-geometry.test.mjs) | Оба знака видны одновременно на карточках, в списке и на мини-карте. Отдельно проверить свёрнутый вид |
| UI-02 | Duo и подсказки | UI, Component | PASS | [browser-fullscreen-visibility](../tests/browser-fullscreen-visibility.test.mjs) | В тестовой копии с TUI Duo и подсказки занимают разные строки. Проверены раскрытие списка и закрытие через Esc |
| UI-03 | Esc закрывает подсказки | UI, Unit | PASS | [app-shortcuts](../tests/app-shortcuts.test.mjs) | В реальном окне Esc свернул список, через Accessibility подтверждён возврат фокуса. Тесты охватывают фон и повторное нажатие |
| UI-04 | Esc остаётся у активного элемента | Unit | PASS | [app-shortcuts](../tests/app-shortcuts.test.mjs) | Тест проверил обработанные события, чужой фокус и незавершённый ввод |

<details><summary>Смежные тесты модуля</summary>

- HM-01 — [terminal-card-home-editing-visibility](../tests/terminal-card-home-editing-visibility.test.mjs)
- HM-04 — [home-model](../tests/home-model.test.mjs), [home-session-error-tooltip](../tests/home-session-error-tooltip.test.mjs), [error-details-summary](../tests/error-details-summary.test.mjs)
- CV-01 — [canvas-camera-store](../tests/canvas-camera-store.test.mjs), [canvas-preloaded-surfaces](../tests/canvas-preloaded-surfaces.test.mjs), [zoom](../tests/zoom.test.mjs)
- CV-02 — [canvas-navigation](../tests/canvas-navigation.test.mjs), [canvas-navigation-override](../tests/canvas-navigation-override.test.mjs), [canvas-pointer-frames](../tests/canvas-pointer-frames.test.mjs), [edge-pan](../tests/edge-pan.test.mjs), [fast-gestures](../tests/fast-gestures.test.mjs), [wheel-pan-compositing](../tests/wheel-pan-compositing.test.mjs), [middle-button-paste](../tests/middle-button-paste.test.mjs)
- CV-03 — [group-release](../tests/group-release.test.mjs), [session-placement](../tests/session-placement.test.mjs)

</details>

## [Панель запуска, провайдеры и локальные инструменты](../spec/launcher.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| PR-01 | Поиск CLI | Integration | PASS | [provider-cli-registry](../tests/provider-cli-registry.test.mjs), [provider-cli-integration](../tests/provider-cli-integration.test.mjs) | На искусственном PATH проверены имена файлов и неоднозначное имя agent |
| PR-02 | Состав каталога | Unit | PASS | [provider-catalog](../tests/provider-catalog.test.mjs), [agent-capabilities](../tests/agent-capabilities.test.mjs), [home-launcher-providers](../tests/home-launcher-providers.test.mjs), [local-tools](../tests/local-tools.test.mjs) | Сверены каталог, возможности и видимость доступных инструментов |
| PR-03 | Профиль запуска | Unit | PASS | [auto-profile](../tests/auto-profile.test.mjs), [opencode-auto](../tests/opencode-auto.test.mjs), [profile-hardening](../tests/profile-hardening.test.mjs) | Проверены фильтрация профилей и построение аргументов |
| PR-04 | Модель и усилие | Unit | PASS | [launch-model](../tests/launch-model.test.mjs), [orchestration-launch-extra](../tests/orchestration-launch-extra.test.mjs) | Некорректные модели и неподдерживаемые уровни усилия отклонены |
| PR-05 | Профили Hermes | Auto, UI | PARTIAL | [hermes-profiles](../tests/hermes-profiles.test.mjs), [hermes-profile-launch](../tests/hermes-profile-launch.test.mjs), [hermes-profile-ui](../tests/hermes-profile-ui.test.mjs) | Повторить изменение профиля вне приложения |
| PR-06 | История проектов | Integration | PASS | [project-history](../tests/project-history.test.mjs), [directory-path-from-clipboard](../tests/directory-path-from-clipboard.test.mjs) | Повторный запуск обновил существующую запись. Среды различены |
| PR-07 | Ключи и API | Integration | PASS | [provider-secrets-service](../tests/provider-secrets-service.test.mjs), [api-profiles](../tests/api-profiles.test.mjs), [provider-secrets-settings](../tests/provider-secrets-settings.test.mjs) | Проверены ссылка на синтетический ключ и отказ при недоступном хранилище |
| LA-01 | Состав панели | UI | PASS | [home-launcher-providers](../tests/home-launcher-providers.test.mjs), [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs) | Пять агентов доступны на личном холсте. LearnHarness сохранился на Mac и отсутствует в панели |
| LA-02 | Выбор папки | UI, Unit | PASS | [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs) | Обе формы открыты на Mac. В тесте формы выбраны недавний проект и путь из буфера до нажатия стрелки |
| LA-03 | Отмена и смена агента | UI | PASS | [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs) | В установленной Personal форма DeepSeek закрыта крестиком. Открытая следом FreeHand показала исходные настройки. Esc закрыл форму, личная история сохранилась |
| LA-04 | Ошибка пути и повтор | Integration, Component | PASS | [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs), [project-history](../tests/project-history.test.mjs), [local-tools](../tests/local-tools.test.mjs) | После ошибки пути в форме FreeHand выбрана существующая папка из недавних. TerminalManager создал один тестовый терминал и записал в историю только успешный запуск |
| LA-05 | Быстрый двойной запуск | Component | PASS | [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs) | Два нажатия до обновления React вызвали один запуск. При отказе управление разблокировалось |
| FH-01 | Запрос доверия | UI | PASS | [local-tools](../tests/local-tools.test.mjs) | FreeHand показал вопрос о доверии в терминале тестового проекта. Сессия закрыта без ответа |
| FH-02 | Передача параметров | Unit, Integration | PASS | [local-tools](../tests/local-tools.test.mjs), [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs) | Выбор формы и тестовый исполнитель подтверждают `--effort medium --continue` и рабочую папку |
| FH-03 | Перезапуск | Integration | PASS | [local-tools](../tests/local-tools.test.mjs) | Подменённый исполнитель получил одинаковые команду, аргументы и рабочую папку до и после перезапуска |

<details><summary>Смежные тесты модуля</summary>

- PR-03 — [claude-launch-settings](../tests/claude-launch-settings.test.mjs)
- PR-05 — [hermes-profile-session](../tests/hermes-profile-session.test.mjs)
- PR-07 — [api-profiles-settings](../tests/api-profiles-settings.test.mjs)

</details>

## [DeepSeek Harness — терминальный интерфейс dsh-TUI](../spec/deepseek.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| DS-01 | Новая сессия | UI, PTY | PASS | [local-tools](../tests/local-tools.test.mjs) | Из окна Personal запущен dsh-TUI 0.21.3 в выбранной вложенной папке с пробелом. Движок DSH, режим Read-only. Внешнее приложение не открылось |
| DS-02 | Доступ к файлам | Component, PTY, UI | PASS | [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs), [local-tools](../tests/local-tools.test.mjs), [deepseek-cli](../tests/deepseek-cli.test.mjs) | Все три режима проверены в изолированных PTY 108 × 30. После каждого запуска совпали контрольные суммы settings.json, cordis.yml и cordis.patch.yml. В окне проверены чтение и штатный режим, в компоненте формы — «Правки в проекте» |
| DS-03 | Чат своей папки | Integration, PTY, UI | PASS | [deepseek-sessions](../tests/deepseek-sessions.test.mjs) | У проверяемой папки две беседы, у одноимённой другой более свежая. Реальная история DSH, запуск TUI и данные подключения показали нужный UUID. В форме отдельно проверено продолжение тестового диалога без запроса модели |
| DS-04 | Нет чата или ошибка списка | Integration, Component | PASS | [deepseek-sessions](../tests/deepseek-sessions.test.mjs), [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs) | Реальный пустой проект и некорректный ответ тестового сервера ACP не открыли чужую историю. Для каждого случая компонент показал отдельное сообщение без служебного префикса. Повтор и запуск новой сессии доступны |
| DS-05 | Размер и перезапуск | Integration, UI, PTY | PASS | [local-tools](../tests/local-tools.test.mjs) | Тест подтвердил размер 980 × 620. После перезапуска из карточки вернулся dsh-TUI 0.21.3 в том же проекте. В PTY 108 × 30 проверена панель Todo через Ctrl+B |
| DS-06 | Команды оболочки | PTY | PASS | [deepseek-cli](../tests/deepseek-cli.test.mjs) | Каждая из трёх команд открыла dsh-TUI 0.21.3 в отдельном PTY. Команда версии вернула штатный dsh 0.2.2-rc.2 |

## [Терминалы, восстановление и история разговоров](../spec/terminal.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| TM-01 | Жизненный цикл PTY | Integration | PASS | [terminal-lifecycle](../tests/terminal-lifecycle.test.mjs), [terminal-launch](../tests/terminal-launch.test.mjs), [pty-safety](../tests/pty-safety.test.mjs), [unicode-cwd](../tests/unicode-cwd.test.mjs) | Выбор каталога, размеры и завершение проверены на тестовых PTY |
| TM-02 | Нагрузка | Integration | PASS | [terminal-output-flow-control](../tests/terminal-output-flow-control.test.mjs), [terminal-output-flood-cap](../tests/terminal-output-flood-cap.test.mjs), [terminal-output-batching](../tests/terminal-output-batching.test.mjs) | Искусственный поток подтвердил ограничение очереди, остановку и возобновление |
| TM-03 | Возврат к TUI | Integration, UI | PASS | [terminal-hidden-output](../tests/terminal-hidden-output.test.mjs), [terminal-replay-state](../tests/terminal-replay-state.test.mjs), [terminal-data-router](../tests/terminal-data-router.test.mjs) | На тестовых последовательностях нет повторной доставки. В Ghostty подтверждены разбор фонового вывода и восстановление основного экрана в том же PTY, см. PF-06 |
| TM-04 | Полный экран | Auto, UI | PARTIAL | [ghostty-terminal](../tests/ghostty-terminal.test.mjs), [terminal-fullscreen-host](../tests/terminal-fullscreen-host.test.mjs), [terminal-search-overlay](../tests/terminal-search-overlay.test.mjs) | В скрытом Electron проверен вход и выход из полного экрана карточки Ghostty и ввод в ней. Сверить системный фокус на двух движках |
| TM-05 | Ввод и выделение | Auto, UI | PARTIAL | [terminal-mouse-coordinates](../tests/terminal-mouse-coordinates.test.mjs), [terminal-file-drop](../tests/terminal-file-drop.test.mjs), [terminal-copy-on-select](../tests/terminal-copy-on-select.test.mjs), [terminal-pinned-input](../tests/terminal-pinned-input.test.mjs) | Проверить клавиатуру и буфер на целевой ОС |
| TM-06 | Переход из вывода | Unit | PASS | [terminal-file-links](../tests/terminal-file-links.test.mjs), [terminal-link-target](../tests/terminal-link-target.test.mjs), [terminal-links](../tests/terminal-links.test.mjs) | Проверены переносы строк, Unicode, URL и отделение позиции от имени файла |
| TM-07 | Выход и повтор | Auto, UI | PARTIAL | [terminal-failure-details](../tests/terminal-failure-details.test.mjs), [terminal-close-exits](../tests/terminal-close-exits.test.mjs), [session-reconciliation](../tests/session-reconciliation.test.mjs) | Проверить отображение и повтор в одном окне |
| RS-01 | Режимы старта | Integration | PASS | [session-restore-v2](../tests/session-restore-v2.test.mjs), [terminal-session-restore](../tests/terminal-session-restore.test.mjs) | Подменённый PTY получил запросы в соответствии с режимами восстановления |
| RS-02 | Одинаковые каталоги | Integration | PASS | [terminal-session-exact-resume](../tests/terminal-session-exact-resume.test.mjs), [session-restore-v2](../tests/session-restore-v2.test.mjs), [shell-codex-restore](../tests/shell-codex-restore.test.mjs) | Подтверждено различение ID бесед в одной папке и поведение без ID |
| RS-03 | Потерянная среда | Integration | PASS | [session-restore-v2](../tests/session-restore-v2.test.mjs), [session-hierarchy](../tests/session-hierarchy.test.mjs), [session-environments](../tests/session-environments.test.mjs) | Порядок восстановления учитывает родителей и отсутствие среды |
| RS-04 | Сохранённая раскладка | Integration | PASS | [workspace-presets](../tests/workspace-presets.test.mjs) | Проверены повторное использование живых карточек и частичное восстановление |
| RS-05 | История диалогов | Auto, UI | PARTIAL | [agent-chat-history](../tests/agent-chat-history.test.mjs), [agent-history-paths](../tests/agent-history-paths.test.mjs), [agent-chat-history-hud](../tests/agent-chat-history-hud.test.mjs) | Проверить длинный список и повторное открытие |

<details><summary>Смежные тесты модуля</summary>

- TM-01 — [terminal-manager-geometry](../tests/terminal-manager-geometry.test.mjs), [process-working-directory](../tests/process-working-directory.test.mjs), [node-pty-paused-exit](../tests/node-pty-paused-exit.test.mjs)
- TM-02 — [terminal-output](../tests/terminal-output.test.mjs), [terminal-output-costs](../tests/terminal-output-costs.test.mjs), [terminal-list-no-buffer](../tests/terminal-list-no-buffer.test.mjs), [terminal-write-scheduler](../tests/terminal-write-scheduler.test.mjs)
- TM-03 — [terminal-visibility](../tests/terminal-visibility.test.mjs), [surface-lifecycle](../tests/surface-lifecycle.test.mjs)
- TM-04 — [terminal-fit-geometry](../tests/terminal-fit-geometry.test.mjs), [terminal-renderer-cache](../tests/terminal-renderer-cache.test.mjs), [terminal-renderer-transition](../tests/terminal-renderer-transition.test.mjs), [terminal-viewport](../tests/terminal-viewport.test.mjs)
- TM-05 — [terminal-selection-redraw](../tests/terminal-selection-redraw.test.mjs), [terminal-shortcuts](../tests/terminal-shortcuts.test.mjs)
- TM-06 — [terminal-link-settings](../tests/terminal-link-settings.test.mjs)
- TM-07 — [terminal-title](../tests/terminal-title.test.mjs)
- RS-01 — [terminal-session-store](../tests/terminal-session-store.test.mjs), [terminal-bounds-persistence-coalesce](../tests/terminal-bounds-persistence-coalesce.test.mjs)

</details>

## [Оркестрация, доставка задач и локальное управление](../spec/orchestration.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| OR-01 | Независимость MCP | Integration | PASS | [orchestration-without-browser](../tests/orchestration-without-browser.test.mjs), [orchestration-launch-role](../tests/orchestration-launch-role.test.mjs), [orchestration-providers-wait](../tests/orchestration-providers-wait.test.mjs) | Каталоги и полномочия оркестратора проверены при отключённом браузере |
| OR-02 | Границы дерева | Integration | PASS | [agent-delegation-invariants](../tests/agent-delegation-invariants.test.mjs), [subagent-profile](../tests/subagent-profile.test.mjs), [session-hierarchy](../tests/session-hierarchy.test.mjs) | Проверены отказы при выходе из папки, превышении прав и ограничений дерева |
| OR-03 | Доставка без повтора | Integration | PASS | [prompt-delivery](../tests/prompt-delivery.test.mjs), [codex-prompt-delivery](../tests/codex-prompt-delivery.test.mjs), [kimi-prompt-delivery](../tests/kimi-prompt-delivery.test.mjs), [opencode-startup-delivery](../tests/opencode-startup-delivery.test.mjs) | Тесты сопоставили содержимое экрана с фактическими записями в PTY |
| OR-04 | Ожидание ответа | Integration | PASS | [orchestrator-approval-answers](../tests/orchestrator-approval-answers.test.mjs), [wait-for-agent-approval-signals](../tests/wait-for-agent-approval-signals.test.mjs) | Синтетический запрос разрешения заблокировал ввод оркестратора |
| OR-05 | Результат и таймаут | Integration | PASS | [orchestration-providers-wait](../tests/orchestration-providers-wait.test.mjs), [opencode-result](../tests/opencode-result.test.mjs), [secret-redaction](../tests/secret-redaction.test.mjs) | Сверены таймауты по клиентам и обработка ограниченного ответа |
| OR-06 | Настройка управления | Auto, UI | PARTIAL | [agent-control-settings](../tests/agent-control-settings.test.mjs), [agent-control-capabilities](../tests/agent-control-capabilities.test.mjs) | Сверить отказ в форме и обе локали |
| OR-07 | Чужое соединение | Integration | PASS | [agent-control](../tests/agent-control.test.mjs), [orchestration-gateway](../tests/orchestration-gateway.test.mjs) | Тестовые контроллеры разделены, устаревшие запросы отклонены |
| OR-08 | Дополнительные каналы | Auto, UI | PARTIAL | [claude-channel](../tests/claude-channel.test.mjs), [grok-acp](../tests/grok-acp.test.mjs), [kimi-input](../tests/kimi-input.test.mjs) | Нужна проверка на реальных версиях CLI |

<details><summary>Смежные тесты модуля</summary>

- OR-01 — [orchestration-helper-identity](../tests/orchestration-helper-identity.test.mjs), [orchestration-launch](../tests/orchestration-launch.test.mjs)
- OR-02 — [opencode-subagent-ask](../tests/opencode-subagent-ask.test.mjs)
- OR-03 — [launch-readiness](../tests/launch-readiness.test.mjs)
- OR-05 — [subagent-signal-exit](../tests/subagent-signal-exit.test.mjs)
- OR-08 — [claude-http-hooks](../tests/claude-http-hooks.test.mjs), [claude-http-hooks-real](../tests/claude-http-hooks-real.test.mjs)

</details>

## [События агентов, доступ и защита](../spec/security.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| SE-01 | Привязка события | Integration | PASS | [agent-runtime-gateway](../tests/agent-runtime-gateway.test.mjs), [provider-lifecycle](../tests/provider-lifecycle.test.mjs), [session-status](../tests/session-status.test.mjs) | Неподходящие полномочия и устаревшие события отклонены |
| SE-02 | Общая конфигурация | Integration | PASS | [config-overlay](../tests/config-overlay.test.mjs), [hermes-hooks-recovery](../tests/hermes-hooks-recovery.test.mjs), [agent-runtime-account-homes](../tests/agent-runtime-account-homes.test.mjs) | Проверены копии конфигураций с параллельными владельцами |
| SE-03 | Передача окружения | Unit | PASS | [agent-ambient-keys](../tests/agent-ambient-keys.test.mjs), [launch-environment](../tests/launch-environment.test.mjs) | Сопоставлены карты переменных перед запуском разных ролей |
| SE-04 | Запрет действия | Integration | PASS | [base-protection](../tests/base-protection.test.mjs), [base-protection-app-private](../tests/base-protection-app-private.test.mjs), [permission-gate-fail-closed](../tests/permission-gate-fail-closed.test.mjs) | Решения о запрете проверены на описаниях действий без их исполнения |
| SE-05 | Недоступная изоляция | Unit | PASS | [agent-isolation](../tests/agent-isolation.test.mjs), [isolation-linux-host](../tests/isolation-linux-host.test.mjs) | Проверен выбор режима и отказа. Реальные механизмы ОС учитываются в SE-06 |
| SE-06 | Проверка на ОС | Auto, Manual | PARTIAL | [agent-isolation](../tests/agent-isolation.test.mjs) | Нужны отдельные целевые системы |
| SE-07 | Аудит репозитория | Integration | PASS | [git-audit](../tests/git-audit.test.mjs) | Распознавание и устранение признаков риска проверены на тестовом репозитории |

<details><summary>Смежные тесты модуля</summary>

- SE-01 — [agent-runtime-provider-launch](../tests/agent-runtime-provider-launch.test.mjs), [omp-runtime-extension](../tests/omp-runtime-extension.test.mjs), [opencode-plugin-exports](../tests/opencode-plugin-exports.test.mjs)
- SE-03 — [sensitive-names](../tests/sensitive-names.test.mjs)
- SE-04 — [decision-hooks](../tests/decision-hooks.test.mjs), [http-path-regression](../tests/http-path-regression.test.mjs), [path-inside](../tests/path-inside.test.mjs), [permission-gate-fail-closed-real](../tests/permission-gate-fail-closed-real.test.mjs)

</details>

## [Браузер, вкладки и действия агентов](../spec/browser.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| BR-01 | Навигация и возврат | Integration | PASS | [browser-policy-store](../tests/browser-policy-store.test.mjs), [browser-service-tab-persistence](../tests/browser-service-tab-persistence.test.mjs) | Проверены нормализация, активная вкладка и восстановление после ошибки записи |
| BR-02 | Слои и жесты | Auto, UI | PARTIAL | [browser-native-view-sync](../tests/browser-native-view-sync.test.mjs), [browser-history-gesture](../tests/browser-history-gesture.test.mjs), [browser-canvas-hud](../tests/browser-canvas-hud.test.mjs), [browser-fullscreen-visibility](../tests/browser-fullscreen-visibility.test.mjs) | Проверка с реальным окном Electron и локальной страницей прошла, включая масштабирование. Остаются жест истории и переход с физического тачпада через границу нативной страницы |
| BR-03 | Неактивная вкладка | Unit | PASS | [browser-tab-lifecycle](../tests/browser-tab-lifecycle.test.mjs), [browser-tab-lifecycle-automation](../tests/browser-tab-lifecycle-automation.test.mjs) | Управляемые часы подтвердили пороги и исключения для занятых вкладок |
| BR-04 | Ссылка на элемент | Integration | PASS | [browser-command-dispatcher](../tests/browser-command-dispatcher.test.mjs), [browser-automation-hardening](../tests/browser-automation-hardening.test.mjs) | Проверены порядок действий и актуальность ссылок на элементы |
| BR-05 | Ввод и индикатор | Auto, UI | PARTIAL | [browser-editor-input](../tests/browser-editor-input.test.mjs), [browser-automation-dialog](../tests/browser-automation-dialog.test.mjs), [browser-automation-presence](../tests/browser-automation-presence.test.mjs) | Проверить переход от агента к человеку |
| BR-06 | Передача файлов | Integration | PASS | [browser-policy-store](../tests/browser-policy-store.test.mjs), [browser-service-download-wait](../tests/browser-service-download-wait.test.mjs) | Проверены выход из корня, ограничения размера и очистка копий тестовых файлов |
| BR-07 | Аудит и очистка | Auto, UI | PARTIAL | [browser-audit-store](../tests/browser-audit-store.test.mjs), [browser-core-activity-isolation](../tests/browser-core-activity-isolation.test.mjs) | Вручную проверить очистку действующего профиля Chromium |
| BR-08 | Фоновый движок | Integration | PASS | [browser-engine-tabs](../tests/browser-engine-tabs.test.mjs) | Подменённый движок проверяет передачу вкладки без авторизованного сайта |
| BR-09 | Потеря страницы | Auto, UI | PARTIAL | [browser-service-crash-reload](../tests/browser-service-crash-reload.test.mjs), [browser-service-owner-visibility](../tests/browser-service-owner-visibility.test.mjs) | Нужна проверка реального сбоя страницы |

<details><summary>Смежные тесты модуля</summary>

- BR-01 — [browser-address-focus](../tests/browser-address-focus.test.mjs), [browser-card-presentation](../tests/browser-card-presentation.test.mjs)
- BR-02 — [browser-canvas-controllers](../tests/browser-canvas-controllers.test.mjs), [browser-canvas-freeze](../tests/browser-canvas-freeze.test.mjs), [browser-canvas-integration](../tests/browser-canvas-integration.test.mjs), [browser-canvas-sink-viewport](../tests/browser-canvas-sink-viewport.test.mjs), [browser-canvas-wheel](../tests/browser-canvas-wheel.test.mjs), [browser-empty-viewport](../tests/browser-empty-viewport.test.mjs), [browser-history-swipe](../tests/browser-history-swipe.test.mjs), [browser-history-swipe-preload](../tests/browser-history-swipe-preload.test.mjs), [browser-history-swipe-service](../tests/browser-history-swipe-service.test.mjs), [browser-hud-smoke-input](../tests/browser-hud-smoke-input.test.mjs), [browser-snapshot-motion](../tests/browser-snapshot-motion.test.mjs), [browser-viewport](../tests/browser-viewport.test.mjs)
- BR-03 — [browser-automation-busy-throttling](../tests/browser-automation-busy-throttling.test.mjs)
- BR-04 — [cdp-tab-driver](../tests/cdp-tab-driver.test.mjs), [agent-browser-helper](../tests/agent-browser-helper.test.mjs)
- BR-05 — [browser-agent-registry](../tests/browser-agent-registry.test.mjs), [browser-canvas-cursor](../tests/browser-canvas-cursor.test.mjs), [agent-browser-provider-launch](../tests/agent-browser-provider-launch.test.mjs), [hermes-profile-browser-bridge](../tests/hermes-profile-browser-bridge.test.mjs)
- BR-06 — [browser-download-button](../tests/browser-download-button.test.mjs)
- BR-09 — [browser-smoke-readiness](../tests/browser-smoke-readiness.test.mjs), [provider-electron-smoke](../tests/provider-electron-smoke.test.mjs)

</details>

## [Файлы, материалы, замечания и передача агенту](../spec/materials.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| FL-01 | Каталог сессии | Integration | PASS | [files-current-cwd](../tests/files-current-cwd.test.mjs), [files-root-selection](../tests/files-root-selection.test.mjs) | Проверены поставщик текущей папки и запоздалый результат после закрытия |
| FL-02 | Границы чтения | Integration | PASS | [file-access-service](../tests/file-access-service.test.mjs), [files-ipc-security](../tests/files-ipc-security.test.mjs), [files-root-selection](../tests/files-root-selection.test.mjs) | Проверены ограничения путей и доступ через IPC по ID корня |
| FL-03 | Предпросмотр | Integration | PASS | [file-rendering-safety](../tests/file-rendering-safety.test.mjs), [file-text-preview](../tests/file-text-preview.test.mjs), [file-media-stream](../tests/file-media-stream.test.mjs) | Проверены очистка разметки, усечение и диапазоны ответа локального протокола |
| FL-04 | Поиск и возврат | Auto, UI | PARTIAL | [file-card-restore](../tests/file-card-restore.test.mjs), [file-browser-selectors](../tests/file-browser-selectors.test.mjs), [file-access-service](../tests/file-access-service.test.mjs) | Проверить поиск и повторное открытие в приложении |
| MA-01 | Добавление | Auto, UI | PARTIAL | [material-service](../tests/material-service.test.mjs), [material-clipboard](../tests/material-clipboard.test.mjs), [material-file-safety](../tests/material-file-safety.test.mjs) | Проверить три источника в одном рабочем пространстве |
| MA-02 | Сохранение текста | Integration | PASS | [material-text](../tests/material-text.test.mjs), [material-text-model](../tests/material-text-model.test.mjs) | Проверены сохранность исходного формата и отказ при конфликте |
| MA-03 | Срок хранения | Integration | PASS | [material-text](../tests/material-text.test.mjs), [material-storage](../tests/material-storage.test.mjs), [material-state](../tests/material-state.test.mjs) | Проверены сохранение связанных версий и срок жизни черновиков |
| MA-04 | Привязка замечаний | Auto, UI | PARTIAL | [material-remarks-model](../tests/material-remarks-model.test.mjs), [material-reference-picking](../tests/material-reference-picking.test.mjs), [material-remark-panel](../tests/material-remark-panel.test.mjs) | Проверить привязки и визуальное положение после изменения масштаба |
| MA-05 | Предпросмотр и передача | Integration | PASS | [material-handoff-service](../tests/material-handoff-service.test.mjs), [material-handoff-text](../tests/material-handoff-text.test.mjs), [materials-shared](../tests/materials-shared.test.mjs) | Предпросмотр сопоставлен с отправленным пакетом и вводом тестового PTY |
| MA-06 | Прерванная отправка | Integration | PASS | [material-handoff-service](../tests/material-handoff-service.test.mjs) | Пропажа подтверждения вставки не вызвала повторную отправку |

<details><summary>Смежные тесты модуля</summary>

- FL-03 — [file-code-highlight](../tests/file-code-highlight.test.mjs), [file-language](../tests/file-language.test.mjs), [file-links](../tests/file-links.test.mjs), [file-text-highlight](../tests/file-text-highlight.test.mjs)
- MA-01 — [material-bounded-read](../tests/material-bounded-read.test.mjs), [material-card-lifetime](../tests/material-card-lifetime.test.mjs), [material-image-dimensions](../tests/material-image-dimensions.test.mjs), [material-renderer-model](../tests/material-renderer-model.test.mjs)
- MA-02 — [material-text-ui](../tests/material-text-ui.test.mjs)
- MA-04 — [material-popover](../tests/material-popover.test.mjs)
- MA-05 — [material-handoff-dialog](../tests/material-handoff-dialog.test.mjs)

</details>

## [Расширения, службы и окна приложений](../spec/plugins.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| PL-01 | Каталог и вход | Integration | PASS | [github-auth](../tests/github-auth.test.mjs), [github-auth-integration](../tests/github-auth-integration.test.mjs), [plugin-catalog-selection](../tests/plugin-catalog-selection.test.mjs) | Проверены отмена и повтор входа с искусственными ответами GitHub |
| PL-02 | Установка и откат | Integration | PASS | [plugin-manager](../tests/plugin-manager.test.mjs), [plugin-install-ownership](../tests/plugin-install-ownership.test.mjs) | Ошибка установки не затронула постороннюю папку, повтор удался |
| PL-03 | Владение поверхностью | Auto, UI | PARTIAL | [plugin-frame-replies](../tests/plugin-frame-replies.test.mjs), [plugin-frame-visibility](../tests/plugin-frame-visibility.test.mjs), [plugin-input-bridge](../tests/plugin-input-bridge.test.mjs) | Сверить изолированные окна в Electron |
| PL-04 | Медиатека и секреты | Integration | PASS | [plugin-media-service](../tests/plugin-media-service.test.mjs), [plugin-file-service](../tests/plugin-file-service.test.mjs), [plugin-secrets-service](../tests/plugin-secrets-service.test.mjs) | Роли и отзыв проверены на тестовой библиотеке и хранилище |
| PL-05 | Доверие к службе | Integration | PASS | [plugin-services](../tests/plugin-services.test.mjs), [plugin-service-groups](../tests/plugin-service-groups.test.mjs) | Тестовая служба после подмены не получила прежнего доверия |
| PL-06 | Поля и среды | Integration | PASS | [launch-contributors](../tests/launch-contributors.test.mjs), [plugin-policy-budget-secrets](../tests/plugin-policy-budget-secrets.test.mjs), [environment-keeps](../tests/environment-keeps.test.mjs) | Подтверждено применение политики и сохранение привязки среды |
| PL-07 | События и инструменты | Integration | PASS | [plugin-tools-events-cards](../tests/plugin-tools-events-cards.test.mjs), [plugin-hook-runner](../tests/plugin-hook-runner.test.mjs) | Состав доступных инструментов и событий согласован с выданными правами |
| PL-08 | Запрос браузера и HUD | Auto, UI | PARTIAL | [plugin-browser-open-integration](../tests/plugin-browser-open-integration.test.mjs), [plugin-hermes-hud-integration](../tests/plugin-hermes-hud-integration.test.mjs), [hermes-hud-service](../tests/hermes-hud-service.test.mjs) | Проверить наблюдение процесса Hermes Desktop |
| NW-01 | Системное окно | Auto, Manual | PARTIAL | [desktop-windows](../tests/desktop-windows.test.mjs), [desktop-linux](../tests/desktop-linux.test.mjs) | Нужны реальные Windows и Linux с оконным менеджером |

<details><summary>Смежные тесты модуля</summary>

- PL-01 — [github-signin-errors-ui](../tests/github-signin-errors-ui.test.mjs), [plugin-pagination](../tests/plugin-pagination.test.mjs)
- PL-03 — [plugin-bounds](../tests/plugin-bounds.test.mjs), [plugin-canvas-rendering](../tests/plugin-canvas-rendering.test.mjs)
- PL-04 — [plugin-storage-events](../tests/plugin-storage-events.test.mjs)
- PL-05 — [plugin-service-notice](../tests/plugin-service-notice.test.mjs), [plugin-startup-order](../tests/plugin-startup-order.test.mjs)
- PL-06 — [launch-options-section](../tests/launch-options-section.test.mjs), [plugin-launch-choices](../tests/plugin-launch-choices.test.mjs)
- PL-08 — [plugin-browser-open-broker](../tests/plugin-browser-open-broker.test.mjs), [plugin-browser-open-policy](../tests/plugin-browser-open-policy.test.mjs), [plugin-browser-open-queue](../tests/plugin-browser-open-queue.test.mjs)

</details>

## [Canvas Duo — совместная работа вдвоём](../spec/duo.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| DU-01 | Приглашение | Integration | PASS | [canvas-duo](../tests/canvas-duo.test.mjs), [duo-invitation](../tests/duo-invitation.test.mjs), [duo-workspace](../tests/duo-workspace.test.mjs) | Проверены срок ссылки, занятый слот гостя и повторное соединение |
| DU-02 | Один документ | Integration | PASS | [duo-document](../tests/duo-document.test.mjs), [duo-deltas](../tests/duo-deltas.test.mjs) | Проверены независимые изменения, явный конфликт и отсутствие восстановления удалённого объекта |
| DU-03 | Отзыв управления | Integration | PASS | [canvas-duo](../tests/canvas-duo.test.mjs), [duo-workspace](../tests/duo-workspace.test.mjs), [duo-document](../tests/duo-document.test.mjs) | Отзыв остановил управление, при восстановлении оно не вернулось самостоятельно |
| DU-04 | Частные действия | Integration | PASS | [duo-document](../tests/duo-document.test.mjs), [browser-ipc-security](../tests/browser-ipc-security.test.mjs) | Подтверждены отдельные права гостя на просмотр и изменение. Для локальных команд также IN-02 |
| DU-05 | Файл между участниками | Integration | PASS | [duo-file-transfer](../tests/duo-file-transfer.test.mjs) | Проверены ограничения входных данных, целостность и отзыв в ходе передачи |
| DU-06 | Совместная демонстрация | Auto, Manual | PARTIAL | [duo-p2p](../tests/duo-p2p.test.mjs), [duo-full-canvas](../tests/duo-full-canvas.test.mjs), [duo-browser-paste](../tests/duo-browser-paste.test.mjs), [duo-diagnostics](../tests/duo-diagnostics.test.mjs) | Повторить на двух реальных узлах |

## [Телефон, очки и удалённое окно](../spec/devices.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| CP-01 | Привязка клиента | Integration | PASS | [local-link](../tests/local-link.test.mjs), [even-g2-network](../tests/even-g2-network.test.mjs), [mobile-companion-transport](../tests/mobile-companion-transport.test.mjs), [pairing](../integrations/even-g2/tests/pairing.test.mjs) | Проверены подтверждение и защита обмена между тестовыми участниками |
| CP-02 | Допуск к PTY | Integration | PASS | [companion-access](../tests/companion-access.test.mjs), [companion-sessions](../tests/companion-sessions.test.mjs), [mobile-companion-sessions](../tests/mobile-companion-sessions.test.mjs) | Сверены права, повторы ID команд и отзыв текущей версии разрешения |
| CP-03 | Веб-клиент | Auto, Manual | PARTIAL | [mobile-companion-client](../tests/mobile-companion-client.test.mjs), [mobile-companion-transport](../tests/mobile-companion-transport.test.mjs) | Нужны реальные телефон и сеть либо USB |
| EG-01 | Клиент Even | Unit | PASS | [client](../integrations/even-g2/tests/client.test.mjs), [hud](../integrations/even-g2/tests/hud.test.mjs), [model](../integrations/even-g2/tests/model.test.mjs) | Проверена модель клиента. Физическая гарнитура не подключалась |
| EG-02 | Сетевой манифест | Integration | PASS | [network-policy](../integrations/even-g2/tests/network-policy.test.mjs), [origin](../integrations/even-g2/tests/origin.test.mjs) | Манифест и собранный пакет согласованы во временной копии |
| EG-03 | Диктовка | Auto, Manual | PARTIAL | [even-g2-controller](../tests/even-g2-controller.test.mjs), [companion-presentation](../tests/companion-presentation.test.mjs) | Нужны очки, микрофон и локальная модель |
| CL-01 | Доступ к окну | Integration | PASS | [security](../integrations/canvaslink/tests/security.test.cjs), [embedded-lifecycle](../integrations/canvaslink/tests/embedded-lifecycle.test.cjs), [settings-host](../integrations/canvaslink/tests/settings-host.test.cjs) | Проверены состояние службы и срок действия доступа на тестовом хосте |
| CL-02 | Жесты и ввод | Integration | PASS | [frontend](../integrations/canvaslink/tests/frontend.test.cjs), [gestures-ui](../integrations/canvaslink/tests/gestures-ui.test.cjs), [remote-select](../integrations/canvaslink/tests/remote-select.test.cjs), [settings-touch](../integrations/canvaslink/tests/settings-touch.test.cjs) | Прошли проверки Chromium с тестовым транспортом без телефона |
| CL-03 | Восстановление Android | Integration | PASS | [android-session](../integrations/canvaslink/tests/android-session.test.cjs) | Выполнен отдельно с временным Temurin JDK 21. Автономное восстановление сохранило сопряжение, при таймауте экран освободился. Физический телефон не использовался |
| CL-04 | Физическое устройство | Auto, Manual | PARTIAL | [canvaslink-install](../tests/canvaslink-install.test.mjs), [graphics-quality](../integrations/canvaslink/tests/graphics-quality.test.cjs), [transport-recovery](../integrations/canvaslink/tests/transport-recovery.test.cjs) | Физический Android и локальная сеть |

<details><summary>Смежные тесты модуля</summary>

- CP-01 — [companion-settings-link](../tests/companion-settings-link.test.mjs)
- EG-01 — [companion-presentation-idle-dispose](../tests/companion-presentation-idle-dispose.test.mjs)
- CL-01 — [host-peer](../integrations/canvaslink/tests/host-peer.test.cjs)
- CL-02 — [control-delivery](../integrations/canvaslink/tests/control-delivery.test.cjs), [delivery](../integrations/canvaslink/tests/delivery.test.cjs), [owned-focus](../integrations/canvaslink/tests/owned-focus.test.cjs), [owned-pointer](../integrations/canvaslink/tests/owned-pointer.test.cjs), [ui-harness-cleanup](../integrations/canvaslink/tests/ui-harness-cleanup.test.cjs)
- CL-04 — [icon](../integrations/canvaslink/tests/icon.test.cjs)

</details>

## [Оформление, живые темы и талисманы](../spec/appearance.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| TH-01 | Независимые настройки | Unit | PASS | [appearance-settings](../tests/appearance-settings.test.mjs), [theme-backgrounds](../tests/theme-backgrounds.test.mjs) | Временные изменения не подменили независимые поля оформления |
| TH-02 | Импорт обоев | Integration | PASS | [wallpaper-registry](../tests/wallpaper-registry.test.mjs) | Проверены установка и чтение медиа во временной библиотеке |
| TH-03 | Рамки и состояния | Integration | PASS | [pixel-skin-pack-registry](../tests/pixel-skin-pack-registry.test.mjs), [pixel-skin-card-geometry](../tests/pixel-skin-card-geometry.test.mjs), [terminal-border-skins](../tests/terminal-border-skins.test.mjs) | Проверены полнота ролей, размеры и границы под текст |
| TH-04 | Отказ при смене темы | Integration | PASS | [author-themes](../tests/author-themes.test.mjs) | Подтверждены откат реестра, сохранение настроек и повторное применение |
| TH-05 | Анимация под нагрузкой | Auto, UI | PARTIAL | [terminal-background-sync](../tests/terminal-background-sync.test.mjs), [terminal-ascii-background](../tests/terminal-ascii-background.test.mjs), [ascii-context-recovery](../tests/ascii-context-recovery.test.mjs), [terminal-text-backdrop](../tests/terminal-text-backdrop.test.mjs) | Проверить реальные кадры и нагрузку GPU |
| TH-06 | Передача талисмана | Integration | PASS | [mascot-installation](../tests/mascot-installation.test.mjs) | Проверен повтор регистрации с подменённым внешним исполнителем |
| TH-07 | Авторский набор | Manual | NOT TESTED | [test_engine.py](../design-engine/tools/test_engine.py), [test_live_engine.py](../design-engine/tools/test_live_engine.py) | Нужен сквозной прогон инструментов и просмотр результата |
| TH-08 | Переключение Red Garden | Integration, UI | PASS | [settings-normalizer](../tests/settings-normalizer.test.mjs) | На диске проверены обе гаммы, независимость ветра и цветов, возврат к classic. В Personal после обновления сохранилась тёмная гамма |
| TH-09 | Компас и сессии | Component, UI | PARTIAL | [red-garden](../tests/red-garden.test.mjs) | Пустой и заполненный списки видны в Personal. Цикл выбора, стрелки и Enter проверены с подменой обработчиков. Полный путь с клавиатуры в реальный PTY не проверен |
| TH-10 | Движение и сетка | Unit, Component, UI | PARTIAL | [red-garden](../tests/red-garden.test.mjs) | Проверены сетки, переключатели, один таймер покоя и его очистка. В скрытом Electron ветер стих после 20 с и вернулся при движении указателя. Редактор с ручной раскладкой и системной настройкой движения ещё не испытан |
| TH-11 | Работающий терминал | Component, UI, PTY | PARTIAL | [terminal-lifecycle](../tests/terminal-lifecycle.test.mjs) | В Personal смена гаммы сохранила работающий терминал Ghostty. Для второго движка проверен код жизненного цикла, живая сессия не проверялась |
| TH-12 | Направление компаса | Unit, Component | PASS | [red-garden](../tests/red-garden.test.mjs) | Два направления по три оборота, юг, запад, смена фокуса и размеров проверены с подменой координат. Выбор зависит от реальной позиции окна, порядок строк не влияет |
| TH-13 | Розы у окон | Component, UI | PARTIAL | [red-garden](../tests/red-garden.test.mjs) | В Personal видны цветы у терминала. В компоненте проверены перетаскивание, изменение размера, отключение сада и закрытие. Пауза проверена в Chromium, системное уменьшение движения на Mac не переключали |
| TH-14 | Гаммы и шестерёнка | Integration, UI | PASS | [red-garden](../tests/red-garden.test.mjs), [settings-normalizer](../tests/settings-normalizer.test.mjs) | В Personal проверены светлая и тёмная гаммы и видимость шестерёнки. Проверены отступы мини-карты для четырёх углов и повторное чтение настроек |
| TH-15 | Лозы между окнами | Unit, Component | PASS | [garden-vines](../tests/garden-vines.test.mjs), [red-garden](../tests/red-garden.test.mjs) | Проверены три направления, препятствие, сетка 10 × 10, изменение зазора и закрытие. На тестовой сцене Chromium при 6 и 240 есть связь, при 241 её нет. Расчёт независим от камеры |
| TH-16 | Рост и плотность | Component, UI | PASS | [red-garden](../tests/red-garden.test.mjs) | Обе гаммы, 11–23 побега на свободном окне. При расширении узкого зазора семь взрослых роз сохраняют возраст. В Chromium проверены 17 фаз через 0,5 с и возврат из паузы без изменения изображения. См. PF-08. |

<details><summary>Смежные тесты модуля</summary>

- TH-02 — [wallpaper-agent-prompt](../tests/wallpaper-agent-prompt.test.mjs)
- TH-03 — [pixel-pack-files](../tests/pixel-pack-files.test.mjs), [pixel-skin-engine](../tests/pixel-skin-engine.test.mjs), [pixel-theme-agent-prompt](../tests/pixel-theme-agent-prompt.test.mjs), [terminal-border-skins-renderer](../tests/terminal-border-skins-renderer.test.mjs)
- TH-04 — [bundled-live-terminal-presets](../tests/bundled-live-terminal-presets.test.mjs), [skin-pack-cache](../tests/skin-pack-cache.test.mjs)
- TH-05 — [terminal-ascii-worker](../tests/terminal-ascii-worker.test.mjs), [terminal-background-appearance](../tests/terminal-background-appearance.test.mjs), [terminal-background-choices](../tests/terminal-background-choices.test.mjs), [terminal-background-colors](../tests/terminal-background-colors.test.mjs), [terminal-background-preview](../tests/terminal-background-preview.test.mjs), [terminal-fine-dots](../tests/terminal-fine-dots.test.mjs), [terminal-webgl-frames](../tests/terminal-webgl-frames.test.mjs), [webgl-context-pool](../tests/webgl-context-pool.test.mjs)

</details>

## [Лимиты, история использования и диагностика](../spec/usage.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| LM-01 | Окна квот | Unit | PASS | [limits-normalizer](../tests/limits-normalizer.test.mjs), [claude-limits-adapter](../tests/claude-limits-adapter.test.mjs), [grok-limits-adapter](../tests/grok-limits-adapter.test.mjs), [quota-used-left-labels](../tests/quota-used-left-labels.test.mjs) | Сопоставлены тестовые ответы и представление окон квот |
| LM-02 | Повторное чтение | Auto, UI | PARTIAL | [limits-dispose](../tests/limits-dispose.test.mjs), [limits-normalizer](../tests/limits-normalizer.test.mjs) | Проверить признак устаревания и освобождение на работающем CLI |
| LM-03 | Источники истории | Integration | PASS | [usage-readers](../tests/usage-readers.test.mjs), [usage-account-scope](../tests/usage-account-scope.test.mjs), [usage-plugin-privacy](../tests/usage-plugin-privacy.test.mjs), [usage-collector](../tests/usage-collector.test.mjs) | Синтетические счётчики подтвердили раздельный учёт и удаление идентификатора из сводки |
| LM-04 | Оценка расхода | Unit | PASS | [usage-report](../tests/usage-report.test.mjs), [usage-attribution-integration](../tests/usage-attribution-integration.test.mjs), [usage-ui](../tests/usage-ui.test.mjs) | На фиксированных рядах подтверждены раздельные окна и интервалы без оценки |
| DG-01 | Очистка журналов | Integration | PASS | [diagnostic-log-duo](../tests/diagnostic-log-duo.test.mjs), [secret-redaction](../tests/secret-redaction.test.mjs) | Временный журнал не содержит исходной ссылки и синтетического секрета |
| DG-02 | Квитанция и повтор | Manual | NOT TESTED | [diagnosticIpc.ts](../src/main/ipc/diagnosticIpc.ts) | Нужен изолированный получатель. Внешний отчёт не отправлялся |
| DG-03 | Сервер приёма | Integration | PASS | [collector.mjs](../server/diagnostics/collector.mjs) | Тест локального получателя вернул 201, 201, 409 и 400. В выделенной папке один отчёт, совпадение ID подтверждено |

<details><summary>Смежные тесты модуля</summary>

- LM-01 — [codex-api-limits-ui](../tests/codex-api-limits-ui.test.mjs), [codex-system-proxy](../tests/codex-system-proxy.test.mjs)
- LM-03 — [usage-history-service](../tests/usage-history-service.test.mjs), [usage-sqlite-discovery](../tests/usage-sqlite-discovery.test.mjs), [mac-history-snapshot](../tests/mac-history-snapshot.test.mjs)
- LM-04 — [usage-ui-integration](../tests/usage-ui-integration.test.mjs)

</details>

## [Сборка, выпуск, обновления и ресурсы](../spec/release.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| BL-01 | Состав сборки | Integration | PASS | [node-pty-patch](../tests/node-pty-patch.test.mjs), [node-pty-bundle-audit](../tests/node-pty-bundle-audit.test.mjs), [packaging-runtime](../tests/packaging-runtime.test.mjs) | Проверены правила упаковки и тестовый архив с нативной частью |
| BL-02 | Совместимость помощников | Integration | PASS | [native-helper-catalog](../tests/native-helper-catalog.test.mjs), [native-helper-mcp-parity](../tests/native-helper-mcp-parity.test.mjs), [native-helper-runtime-parity](../tests/native-helper-runtime-parity.test.mjs) | Сверены встроенные каталоги и ответы двух реализаций |
| BL-03 | Рабочая сборка Personal | Build, UI | PARTIAL | [electron-builder.personal.cjs](../electron-builder.personal.cjs), [startup-lifecycle](../tests/startup-lifecycle.test.mjs) | 22 декабря 2026 года CanvasTTY by yonosomu arm64 прошла проверку типов и строгую проверку подписи. Сверены Finder, Dock, идентификатор, сохранность профиля и заголовок реального окна в Red Garden при ширине 1440 и 920. Запуск изолирован, без сессий. Системное меню и параллельная штатная установка в этом прогоне не проверялись. |
| BL-04 | Пакеты основных платформ | Auto, Manual | PARTIAL | [appimage-smoke](../tests/appimage-smoke.test.mjs), [windows-pipe-host-transport](../tests/windows-pipe-host-transport.test.mjs), [release-artifacts](../tests/release-artifacts.test.mjs) | Нужна приёмка всех типов установщика на целевых системах |
| BL-05 | Выпуск и приватность | Integration | PASS | [repository-security](../tests/repository-security.test.mjs), [release-artifacts](../tests/release-artifacts.test.mjs) | Проверены содержимое дерева и правила приёмки выпусков без публикации |
| UP-01 | Переходы обновления | Integration | PASS | [update-service](../tests/update-service.test.mjs), [settings-updates](../tests/settings-updates.test.mjs), [mac-update-cache](../tests/mac-update-cache.test.mjs) | Состояния проверены на подменённых адаптерах. Рабочая установка не заменялась |
| UP-02 | Ручной режим | Auto, Manual | PARTIAL | [update-notice](../tests/update-notice.test.mjs), [settings-updates](../tests/settings-updates.test.mjs) | Требуется наблюдение таймера и меню в пакетах |
| PF-01 | Стоимость холста | Integration | PASS | [Методика](performance-benchmark.md), [стенд](../scripts/bench-runtime.mjs) | По три сопоставимых прогона исходной и итоговой сборок на восьми реальных PTY. В покое без окон CPU приложения 0,5 → 0,6% одного ядра. При передаче 30,0 Ми единиц UTF-16 за прогон CPU вырос с 44,1 до 49,1%, RSS снизился с 763,3 до 729,3 МиБ, после нагрузки с 698,4 до 644,1 МиБ. Дочерние процессы и фазы см. в методике |
| PF-02 | Панорамирование тачпадом | Unit, UI | PARTIAL | [canvas-zoom-limits](../tests/canvas-zoom-limits.test.mjs), [жест](../scripts/bench-runtime/app/garden.cjs) | 120 событий со сменой направления. Без видимой вкладки 120 → 0 синхронных подтверждений. В компоненте проверены потеря фокуса, отложенный кадр, скрытие и возврат. Нужен физический трекпад, см. CV-02, CV-08 и BR-02 |
| PF-03 | Появление окна | Unit, Integration, UI | PASS | [session-launch-preferences](../tests/session-launch-preferences.test.mjs), [settings-persistence](../tests/settings-persistence.test.mjs) | В сравнении исходной версии с B по трём сериям из пяти терминалов медиана до центрирования 267,1 → 26,8 мс. Самое медленное открытие в B заняло 140,7 мс при ориентире 100 мс. В отдельном Electron форма FreeHand и реальный PTY с подставным CLI дали DOM-фокус и центрирование через 24 мс, маркер прочитан и подтверждён. Повторы, сбои и ожидание записи папки и профиля Hermes проверены на подменённом хранилище. Системный фокус и время ответа модели не измерялись. В C для пяти окон p50 составил 16,0 мс, самое долгое открытие 55,3 мс, см. PF-09 |
| PF-04 | Затраты сада | Component, UI | PASS | [red-garden](../tests/red-garden.test.mjs), [garden-vines](../tests/garden-vines.test.mjs) | Обе гаммы в скрытом Electron. При непрерывном жесте фаза роста после фиксации паузы не менялась 377 мс, затем рост возобновился. Отдаление до 41,6% и возврат не запустили рост заново. На пяти окнах p95 между кадрами 399,6 → 17,3 мс, в первой контрольной серии B без роз — 17,5 мс. См. также TH-10 и TH-16 |
| PF-05 | Масштаб рабочей области | Unit, UI | PASS | [minimap-geometry](../tests/minimap-geometry.test.mjs), [стенд](../scripts/bench-runtime/app/garden.cjs) | В первой серии B для 1, 5, 20 и 50 реальных PTY p95 движения во время роста составил 17,5, 17,2, 17,3 и 17,2 мс соответственно. На пяти терминалах итоговой сборки 124 → 2 обновления React за 120 шагов. В Electron проверены сдвиг рамки, переход на Home по ещё движущейся мини-карте и возврат к окну |
| PF-06 | Дальние терминалы | Unit, Integration, UI | PASS | [terminal-paint-visibility](../tests/terminal-paint-visibility.test.mjs), [parked-ghostty](../scripts/bench-runtime/app/parked-ghostty.cjs) | Реальный PTY, Ghostty WebGPU. Буфер 1343 × 714 → 0 × 0 через 636 мс, восстановлен за 29 мс. Совпали ID сессии, PID оболочки и элемент canvas. Подтверждены разбор и поиск маркера в альтернативном экране, возврат к основному экрану и ввод в полноэкранной карточке. Границы проверки фокуса см. TM-04 |
| PF-07 | Стабильность памяти | Integration, UI | PASS | [циклы закрытия](../scripts/bench-runtime/app/garden.cjs) | В B пять серий по пять реальных PTY за 114 с, после закрытия нет карточек и сессий, RSS 503,1 → 590,0 МиБ. В дополнительных 15 сериях с явной сборкой мусора каждый раз оставалось 1 551 обработчик и 1 292 узла, число процессов вернулось к исходному. Проверка не исключает утечек за много часов |
| PF-08 | Графический слой сада | Unit, Integration, UI | PASS | [Оформление](../spec/appearance.md) | 47 побегов и одна лоза в двух гаммах. Расхождение в доле роста до 0,75 п. п. Взрослый сад не перерисовывался в покое. В скрытом Electron проверены отказ при запуске, потеря контекста и возврат на Metal с сохранением трёх PTY. Скрытие и смена размера дополнительно проверены с виртуальными часами. |
| PF-09 | Сопоставление B и C | Integration | PASS | [Стенд](../scripts/bench-runtime.mjs) | Скрытые окна 1 440 × 1 000, DPR 2. С пятью PTY каждый режим проверен трижды, с 20 и 50 выполнено по одному прогону B и C. При пяти PTY во время роста загрузка CPU снизилась с 76,6% до 22,4% ядра, RSS после роста с 883,8 до 743,9 МиБ. При перемещении холста со взрослыми розами загрузка CPU выросла с 39,1% до 44,2%. Ввод с трекпада и вывод на дисплей не проверялись, см. PF-02. |

<details><summary>Смежные тесты модуля</summary>

- BL-01 — [renderer-build-config](../tests/renderer-build-config.test.mjs), [renderer-bundle-splitting](../tests/renderer-bundle-splitting.test.mjs)
- BL-02 — [agent-helpers-launch](../tests/agent-helpers-launch.test.mjs), [canonical-json](../tests/canonical-json.test.mjs), [ndjson](../tests/ndjson.test.mjs)
- BL-04 — [electron-smoke-launch-guard](../tests/electron-smoke-launch-guard.test.mjs), [v2-profile](../tests/v2-profile.test.mjs)
- BL-05 — [build-dependency-security](../tests/build-dependency-security.test.mjs), [js-yaml-security](../tests/js-yaml-security.test.mjs), [docs-links](../tests/docs-links.test.mjs)
- UP-01 — [host-version](../tests/host-version.test.mjs)
- PF-01 — [canvas-card-render-cost](../tests/canvas-card-render-cost.test.mjs), [raf-accumulator](../tests/raf-accumulator.test.mjs), [pty-resource-smoke-cycle](../tests/pty-resource-smoke-cycle.test.mjs)
- PF-08, TH-13–TH-16 — [побеги](../tests/garden-sprouts.test.mjs), [траектории](../tests/garden-trails.test.mjs), [рост](../tests/garden-bloom.test.mjs), [атлас](../tests/garden-atlas.test.mjs)
- PF-08, PF-05 — [состояние сада](../tests/garden-scene.test.mjs), [разворот камеры](../tests/garden-coverage.test.mjs), [подготовка кадра](../tests/garden-batch.test.mjs), [остановка и сбои](../tests/garden-renderer.test.mjs)
- PF-09 — [движок и условия сравнения](../tests/bench-garden.test.mjs), [годность замеров](../scripts/bench/trial.test.mjs)

</details>

## [Интеграция модулей и границы процессов](../spec/integration.md)

| ID | Сценарий | Метод | Статус | Проверка или граница | Результат и ограничение |
|---|---|---|---|---|---|
| IX-01 | Приложение и IPC | Integration | PASS | [browser-ipc-security](../tests/browser-ipc-security.test.mjs), [files-ipc-security](../tests/files-ipc-security.test.mjs), [material-ipc-security](../tests/material-ipc-security.test.mjs) | Команды от посторонних источников остановлены до запуска и доступа к данным |
| IX-02 | Локальный канал | Integration | PASS | [gateway-socket](../tests/gateway-socket.test.mjs), [agent-browser-protocol-gateway](../tests/agent-browser-protocol-gateway.test.mjs), [agent-runtime-gateway](../tests/agent-runtime-gateway.test.mjs) | Права и очистка сокета проверены на macOS. Нативный канал Windows проверяется отдельно |
| IX-03 | Возврат к работе | Auto, UI | PARTIAL | [workspace-presets](../tests/workspace-presets.test.mjs), [material-handoff-service](../tests/material-handoff-service.test.mjs), [terminal-session-exact-resume](../tests/terminal-session-exact-resume.test.mjs) | Нужен единый прогон от передачи до продолжения |
| IX-04 | Частный и общий холст | Auto, UI | PARTIAL | [browser-ipc-security](../tests/browser-ipc-security.test.mjs), [local-tools](../tests/local-tools.test.mjs), [canvas-duo](../tests/canvas-duo.test.mjs) | Отдельные проверки IN-02 не покрывают полный переход туда и обратно |
| IN-01 | Недопустимые команды | Unit, Integration | PASS | [browser-ipc-security](../tests/browser-ipc-security.test.mjs), [local-tools](../tests/local-tools.test.mjs) | Пройдены тесты доверенного фрейма, запрета лишних полей и подмены CLI |
| IN-02 | Совместный холст | Component, Integration | PASS | [browser-ipc-security](../tests/browser-ipc-security.test.mjs), [agent-launch-dialog](../tests/agent-launch-dialog.test.mjs) | Проверены скрытие кнопок с кэшированным списком и отказ IPC для хоста и гостя, включая переход в Duo во время поиска UUID |
| IN-03 | Сохранение и миграция | Integration | PASS | [local-tools](../tests/local-tools.test.mjs) | Проверены старый маркер FreeHand, отклонение неверной записи, параметры TUI для новой и продолженной сессии и запрет автозапуска |

## Окружение и воспроизведение

1. Основной набор Node выполняется через [изолированный запуск](../scripts/test-isolated.mjs)
   в рабочем дереве этой версии. В отдельном окружении заданы временные
   HOME, кэш и короткий TMPDIR. На macOS длина пути к локальному сокету
   влияет на результат. Для полного прогона используется `npm test`.
   В полном прогоне из 3 431 теста прошли 3 423, ошибок нет, восемь
   пропущены. Пропуски относятся к PowerShell и UNC в Windows, нативному
   окну Linux, двум проверкам bubblewrap, запуску из недоступного AppImage
   и двум проверкам настоящего Claude Code. Эти условия остаются
   неподтверждёнными.
2. Дополнительно выполнены все 23 тестовых файла CanvasLink и Even G2
   на временной копии источников. В первом прогоне прошли 166 тестов,
   оставшийся CL-03 прошёл отдельно с временным JDK 21. Всего прошли
   167 тестов без ошибок. Использован Chromium с искусственной
   сценой и подменённым транспортом. Доступ к устройствам не требовался.
   Для повтора с отдельной рабочей копией и локальными зависимостями подходят
   `npm run test:even` и `npm run test:canvaslink`.
3. Для DG-03 использован локальный процесс приёмника на loopback с
   отдельной пустой папкой. Две одинаковые записи, несовместимая запись
   с тем же ID и некорректное вложение дали ожидаемые ответы. После
   проверки процесс остановлен. Реальный адрес отчётов не использовался.
4. Для личного профиля результаты интерфейса и реального PTY указаны
   индивидуально. Отдельный успешный прогон 72 тестов в 11 файлах
   после перехода на dsh-TUI входит в историю этой настройки. После
   доработки формы и запрета запуска в Duo дополнительно прошёл 51 тест
   целевой выборки, после правки теста старта и подготовки рабочего
   дерева — ещё 29 проверок. После уточнения сценариев DS-04 и LA-04
   успешно выполнены 52 проверки формы, CLI, ссылок, соответствия ID и
   безопасности репозитория. Частичные выборки пересекаются с основным
   набором и не добавляются к его числу тестов.
5. Для Red Garden прошли 314 целевых тестов и проверка типов. В отдельной
   сцене Chromium использованы реальные компоненты растений на тестовых
   прямоугольниках. Проверены обе гаммы, рост и пауза, зазоры 6, 40, 132,
   240 и 241. В установленном Personal проверены запуск, вид Home и
   прокрутка над пустым списком. Подпись приложения и совпадение
   `app.asar` со сборкой подтверждены. Задержки при открытии окон и
   перемещении холста воспроизведены и измерены отдельно в PF-01–PF-07.
6. Для варианта B повторно прошли проверка типов и 430 целевых тестов.
   В Electron с временным профилем прошли проверки [скрытого xterm](../scripts/smoke-hidden-terminal-electron.mjs)
   и [браузера](../scripts/smoke-browser-electron.mjs) с локальной страницей.
   В Chromium проверены девять состояний роста и масштаба в двух гаммах.
   Для теста паузы ростка сначала требовалось дождаться применения паузы
   браузером. Время анимации оставалось постоянным между следующими
   событиями жеста. Показатели времени в [методике](performance-benchmark.md)
   сняты отдельно от функциональных проверок и полного набора Node.
   Итоговая сборка Personal открылась с сохранённой тёмной темой, розами,
   ветром и Ghostty. Перед отдельным замером интерфейс показывал семь
   сессий. За 10,05 с шесть процессов приложения в среднем использовали
   3,4% одного ядра. Суммарный RSS в конце измерения составил 1 287,2 МиБ.
   Активность в сессиях не контролировалась. Физический жест на трекпаде
   в итоговой сборке не проверен.
7. В Personal C отдельно прошли 483 целевых теста, проверка типов,
   проверка секретов и личных путей в исходниках и сборке. Скрытые
   проверки терминала и браузера повторены успешно. В изолированной
   копии с тремя PTY отключали только контекст сада. При потере контекста
   действующие карточки сохранились. Параметр «Авто» остался выбран.
   Через поиск настроек проверен переход «Обычная» → «Авто». Смена
   гаммы сохранила графический слой. Отдельно проверен запуск без WebGL2
   с ростом обычных роз. В изолированном Electron дополнительно загружены
   интерфейс и preload из установленного `app.asar`. Проверены русские
   названия «Графика сада», «Авто» и «Обычная» и сохранение трёх сессий
   после сбоя графики. Приложение из Finder не запускалось. Результаты
   14 фоновых прогонов приведены в [отчёте стенда](performance-benchmark.md).

Число тестов и количество продуктовых сценариев различаются. Для изменения
правила требуется повторно проверить его ID и связи из [плана](plan.md).
Непроверенные в этой конфигурации платформы, внешний выпуск и физические
устройства сохраняют собственный статус.
