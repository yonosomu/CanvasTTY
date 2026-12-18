import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { transformSync } from "esbuild";
import { persistSettingsUpdate } from "../src/renderer/src/features/settings/persistSettings.ts";
import { DEFAULT_SESSION_SIZE, findNearHomeSessionPosition } from "../src/renderer/src/features/workspace/sessionPlacement.ts";
import { upsertSnapshot } from "../src/renderer/src/lib/sessionReconciliation.ts";
import { DEEPSEEK_CARD_SIZE } from "../src/shared/localTools.ts";

const source = await readFile(new URL("../src/renderer/src/App.tsx", import.meta.url), "utf8");
const changedStart = source.indexOf("    const unsubscribeSettings = window.canvasTTY.settings.onChanged(");
const changedEnd = source.indexOf("    void loadCriticalSnapshot(", changedStart);
const start = source.indexOf("  const runSequencedSettingsOp =");
const end = source.indexOf("  const openAgent =", start);
assert.ok(changedStart !== -1 && changedEnd > changedStart);
assert.ok(start !== -1 && end > start);
const { code } = transformSync("const active = true;\n" + source.slice(changedStart, changedEnd) + source.slice(start, end),
  { loader: "ts", target: "esnext" });

function launcher() {
  const ref = current => ({ current });
  const settings = { locale: "en", lastDirectory: "/A", lastHermesProfile: "default", pluginCanvas: [], stickyNotes: [] };
  const writes = [], cameras = [], toasts = [], created = [], bounds = [];
  const state = { role: "idle" };
  const create = async request => {
    if (request.cwd === "/missing") throw Error("missing directory");
    const id = String(created.push(request));
    return { ...request, id, size: request.size ?? DEFAULT_SESSION_SIZE };
  };
  const scope = {
    settings, settingsRef: ref(settings), pendingLaunchPreferencesRef: ref(null), useCallback: fn => fn,
    setPendingLaunchPreferences: next => { scope.pendingLaunchPreferencesRef.current = next; },
    settingsSaveSequenceRef: ref(0), minFallbackSettingsSequenceRef: ref(0), inFlightSettingsSavesRef: ref(0),
    skippedSavedSettingsRef: ref(null), latestSettingsSaveFailedRef: ref(false), dispatchingSettingsUpdateRef: ref(false),
    setSettings: next => { scope.settingsRef.current = next; }, persistSettingsUpdate,
    plugins: [], environmentOptions: () => [],
    window: { canvasTTY: {
      plugins: { list: async () => [] },
      settings: { onChanged: fn => { scope.changed = fn; }, update: patch => {
        const save = Promise.withResolvers();
        writes.push({ patch, ...save });
        return save.promise;
      } },
      localTools: { start: (tool, cwd, position) => create({ tool, cwd, position, size: tool.id === "deepseek" ? DEEPSEEK_CARD_SIZE : DEFAULT_SESSION_SIZE }) }
    } },
    t: (_, key) => key, showToast: message => toasts.push(message),
    duoWorkspace: { get: () => ({ reply: { state } }) },
    terminalApi: { create, setBounds: (id, value) => bounds.push({ id, ...value }) },
    sessionsRef: ref([]), materialsRef: ref([]), pendingSessionPlacements: ref([]),
    setSessions() {}, setActiveSessionId: id => { scope.active = id; }, upsertSnapshot,
    DEFAULT_SESSION_SIZE, DEEPSEEK_CARD_SIZE, findNearHomeSessionPosition,
    homeGridPixelSize: () => ({ width: 900, height: 600 }),
    isPixelSkinThemeId: id => id === "pixel", isPixelSkinPackId: () => false,
    PIXEL_SKIN_CARD_SIZE: { width: 800, height: 500 },
    isHomeCamera: ref(true), setCamera: camera => cameras.push(camera), focusCamera: (position, size) => ({ position, size })
  };
  const { launch, terminal, persist } = new Function(...Object.keys(scope),
    code + "\nreturn { launch: createSession, terminal: openTerminal, persist: persistSettings };")(...Object.values(scope));
  const dialogProp = source.match(/<AgentLaunchDialog\s+provider=\{launchProvider\}\s+settings=\{(.+)\}/)[1];
  const dialogSettings = new Function("settings", "pendingLaunchPreferences", "launchProvider", "return " + dialogProp);
  const dialog = () => dialogSettings(scope.settingsRef.current, scope.pendingLaunchPreferencesRef.current, "hermes");
  return { launch, terminal, persist, dialog, writes, cameras, toasts, state, scope, created, bounds };
}

test("a slow or failed preference save never delays focus, leaves a reserved slot or reclaims the camera", async () => {
  const { launch, writes, cameras, toasts, scope } = launcher();
  let launched;
  const done = launch("codex", "normal", "/Проект B").then(card => { launched = card; });
  await tick();
  assert.ok(launched, "return the session before the preference promise settles");
  assert.equal(scope.active, launched.id);
  assert.deepEqual(cameras, [{ position: launched.position, size: launched.size }]);
  assert.equal(scope.isHomeCamera.current, false);
  assert.deepEqual(scope.pendingSessionPlacements.current, []);
  assert.deepEqual(writes[0].patch, { lastDirectory: "/Проект B" });
  scope.isHomeCamera.current = true;
  writes[0].reject(Error("disk full"));
  await done;
  await tick();
  assert.deepEqual(toasts, ["settingsFailed"]);
  assert.equal(scope.settingsRef.current.lastDirectory, "/A");
  assert.equal(scope.isHomeCamera.current, true);
  assert.equal(cameras.length, 1);
  const retry = launch("codex", "normal", "/Проект B");
  await tick();
  assert.deepEqual(writes[1].patch, writes[0].patch);
  writes[1].resolve({ ...scope.settings, ...writes[1].patch });
  await retry;
  await tick();
  assert.equal(scope.settingsRef.current.lastDirectory, "/Проект B");
  assert.deepEqual(toasts, ["settingsFailed"]);
});

test("launching in the confirmed directory skips saves, and Hermes persists just its changed profile", async () => {
  const { launch, writes, scope, created } = launcher();
  const first = launch("terminal", "normal", "/A");
  const second = launch("hermes", "normal", "/A", undefined, "agent", undefined, undefined, undefined, "default");
  await tick();
  assert.equal(writes.length, 0);
  assert.notDeepEqual((await first).position, (await second).position);
  const next = launch("hermes", "normal", "/A", undefined, "agent", undefined, undefined, undefined, "research");
  await tick();
  assert.deepEqual(writes.map(item => item.patch), [{ lastHermesProfile: "research" }]);
  assert.equal(created.at(-1).hermesProfile, "research");
  writes[0].resolve({ ...scope.settings, lastHermesProfile: "research" });
  await next;
  await tick();
  assert.equal(scope.settingsRef.current.lastHermesProfile, "research");
});

test("A to B to A survives an old React snapshot and a failed final save keeps the earlier confirmation", async () => {
  const { launch, writes, cameras, scope, toasts } = launcher();
  const hermes = (cwd, profile) => launch("hermes", "normal", cwd, undefined, "agent", undefined, undefined, undefined, profile);
  const first = hermes("/B", "research");
  const second = hermes("/A", "default");
  await tick();
  assert.deepEqual(writes.map(item => item.patch), [
    { lastDirectory: "/B", lastHermesProfile: "research" },
    { lastDirectory: "/A", lastHermesProfile: "default" }
  ]);
  assert.equal(cameras.length, 2);
  const saved = { ...scope.settings, ...writes[0].patch, projectHistory: [{ path: "/B" }] };
  writes[0].resolve(saved);
  writes[1].reject(Error("disk full"));
  const [, last] = await Promise.all([first, second]);
  await tick();
  assert.deepEqual(scope.settingsRef.current, saved);
  assert.deepEqual(toasts, ["settingsFailed"]);
  assert.deepEqual(cameras.at(-1).position, last.position);
});

test("failed creates and Duo guests do not persist a folder, and local tools keep their launch geometry", async () => {
  const { launch, writes, state, scope, cameras, bounds } = launcher();
  await assert.rejects(launch("terminal", "normal", "/missing"), /missing directory/);
  assert.deepEqual(scope.pendingSessionPlacements.current, []);
  assert.equal(cameras.length, 0);
  state.role = "guest";
  await launch("terminal", "normal", "/shared");
  await assert.rejects(launch({ id: "deepseek" }, "normal", "/A"), /private canvas/);
  state.role = "idle";
  const deepseek = launch({ id: "deepseek" }, "normal", "/A");
  scope.settingsRef.current.terminalBorderSkin = "pixel";
  const pixel = launch("terminal", "normal", "/A");
  await tick();
  assert.equal(writes.length, 0);
  assert.deepEqual((await deepseek).size, DEEPSEEK_CARD_SIZE);
  assert.deepEqual((await pixel).size, scope.PIXEL_SKIN_CARD_SIZE);
  assert.deepEqual(bounds[0].size, cameras.at(-1).size);
});

test("the next terminal uses the latest project before its save settles and falls back on failure", async () => {
  const { launch, terminal, writes, created, scope, toasts } = launcher();
  await launch({ id: "freehand", effort: "medium", resume: false }, "normal", "/Проект B");
  await terminal();
  assert.equal(created.at(-1).cwd, "/Проект B");
  assert.deepEqual(writes.map(item => item.patch), [{ lastDirectory: "/Проект B" }]);
  assert.equal(scope.settingsRef.current.lastDirectory, "/A");
  writes[0].reject(Error("disk full"));
  await tick();
  assert.equal(toasts.at(-1), "settingsFailed");
  await terminal();
  assert.equal(created.at(-1).cwd, "/A");
  assert.equal(writes.length, 1);
});

test("FreeHand and dsh-TUI share the chosen directory during a slow write without duplicating it", async () => {
  const { launch, writes, created, scope, dialog } = launcher();
  const freehand = { id: "freehand", effort: "medium", resume: false };
  const dsh = { id: "deepseek", access: "read-only", resume: true };
  await launch(freehand, "normal", "/B");
  await launch(dsh, "normal", dialog().lastDirectory);
  assert.deepEqual(created.map(({ tool, cwd }) => ({ tool, cwd })), [{ tool: freehand, cwd: "/B" }, { tool: dsh, cwd: "/B" }]);
  assert.deepEqual(writes.map(item => item.patch), [{ lastDirectory: "/B" }]);
  writes[0].resolve({ ...scope.settings, lastDirectory: "/B" });
  await tick();
  assert.equal(scope.settingsRef.current.lastDirectory, "/B");
});

test("a later Hermes launch starts with the new profile and an older reply cannot erase its selection", async () => {
  const { launch, writes, dialog, scope } = launcher();
  const hermes = (cwd, profile) => launch("hermes", "normal", cwd, undefined, "agent", undefined, undefined, undefined, profile);
  await hermes("/B", "research");
  assert.equal(dialog().lastHermesProfile, "research");
  await hermes(dialog().lastDirectory, "client");
  assert.deepEqual(writes[1].patch, { lastHermesProfile: "client" });
  const confirmed = { ...scope.settings, ...writes[0].patch };
  writes[0].resolve(confirmed);
  await tick();
  assert.equal(dialog().lastDirectory, "/B");
  assert.equal(dialog().lastHermesProfile, "client");
  writes[1].reject(Error("disk full"));
  await tick();
  assert.equal(dialog().lastHermesProfile, "research");
  assert.equal(dialog().lastDirectory, "/B");
});

test("a concurrent settings save cannot expose a stale folder while the launch confirmation is held as fallback", async () => {
  const { launch, terminal, writes, persist, dialog, scope, created } = launcher();
  await launch("codex", "normal", "/B");
  const other = persist({ locale: "ru" });
  writes[0].resolve({ ...scope.settings, lastDirectory: "/B" });
  await tick();
  assert.equal(dialog().lastDirectory, "/B");
  await terminal();
  assert.equal(created.at(-1).cwd, "/B");
  assert.equal(writes.length, 2);
  writes[1].reject(Error("disk full"));
  await assert.rejects(other, /disk full/);
  assert.equal(dialog().lastDirectory, "/B");
});

test("a project-history echo does not reset a pending folder and survives a rejected preference write", async () => {
  const { launch, writes, dialog, scope } = launcher();
  await launch({ id: "deepseek", access: "default", resume: false }, "normal", "/B");
  const history = [{ path: "/B", lastLaunchedAt: 123, favorite: true }];
  scope.changed({ ...scope.settings, projectHistory: history });
  assert.equal(dialog().lastDirectory, "/B");
  writes[0].reject(Error("disk full"));
  await tick();
  assert.equal(dialog().lastDirectory, "/A");
  assert.deepEqual(dialog().projectHistory, history);
});

test("a failed launch preference stops being offered even if unrelated settings are still being applied", async () => {
  const { launch, writes, persist, dialog, scope, toasts } = launcher();
  const other = persist({ locale: "ru" });
  await launch("codex", "normal", "/B");
  assert.equal(dialog().lastDirectory, "/B");
  writes[1].reject(Error("disk full"));
  await tick();
  assert.equal(toasts.at(-1), "settingsFailed");
  assert.equal(dialog().lastDirectory, "/A");
  writes[0].resolve({ ...scope.settings, locale: "ru" });
  await other;
  assert.equal(dialog().locale, "ru");
});
