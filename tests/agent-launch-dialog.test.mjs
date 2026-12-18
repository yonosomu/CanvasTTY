import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { findAll, importWithFakeReact, tick } from "./helpers/fake-react.mjs";
import { SettingsStore } from "../src/main/services/SettingsStore.ts";
import { TerminalManager } from "../src/main/services/TerminalManager.ts";
import { availableRegistry, fakeSpawner } from "./helpers/terminal.mjs";
import { tmpdir } from "node:os";

const { AgentLaunchDialog, __render, __flush, __reset, __unmount } = await importWithFakeReact(
  "src/renderer/src/features/launcher/AgentLaunchDialog.tsx", "AgentLaunchDialog"
);

const dialogPath = new URL("../src/renderer/src/features/launcher/AgentLaunchDialog.tsx", import.meta.url);

test("the Home dock hides local CLIs on a shared canvas even if the private list is cached", async t => {
  const dock = await importWithFakeReact("src/renderer/src/features/home/HomeLauncherDock.tsx", "default as HomeLauncherDock");
  const previous = globalThis.window;
  const tools = [{ id: "freehand", name: "FreeHand" }, { id: "deepseek", name: "DeepSeek Harness" }];
  let requests = 0;
  globalThis.window = { canvasTTY: { localTools: { list: async () => { requests++; return tools; } } } };
  t.after(() => { dock.__unmount(); globalThis.window = previous; });
  const settings = new SettingsStore(tmpdir(), "ru", "darwin").get();
  const labels = onOpenLocalTool => {
    dock.__flush();
    const tree = dock.__render(dock.HomeLauncherDock, { settings, onOpenLocalTool });
    return findAll(tree, node => node.type === "button" && node.props.className.includes("launcher-button--local"))
      .map(node => node.props["aria-label"]);
  };
  const launch = () => assert.fail("a render should not launch a tool");
  assert.deepEqual(labels(undefined), []);
  assert.equal(requests, 0);
  labels(launch); await tick();
  assert.deepEqual(labels(launch), ["FreeHand", "DeepSeek Harness"]);
  assert.deepEqual(labels(undefined), []);
  assert.equal(requests, 1);
});

test("FreeHand and DeepSeek share the project dialog and send only native CLI choices", async t => {
  const previous = globalThis.window;
  const previousDocument = globalThis.document;
  const launches = [];
  let closed = 0, onEscape;
  globalThis.document = { activeElement: null, body: {} };
  globalThis.window = {
    addEventListener(name, callback) { if (name === "keydown") onEscape = callback; },
    removeEventListener() {},
    canvasTTY: { window: { platform: "darwin" }, clipboard: { readText: async () => "/projects/project name" } }
  };
  t.after(() => { __unmount(); globalThis.window = previous; globalThis.document = previousDocument; });
  __reset();
  const settings = new SettingsStore(tmpdir(), "ru", "darwin").get();
  settings.locale = "ru";
  settings.projectHistory = [{ path: "/projects/recent", lastLaunchedAt: 1, favorite: false }];
  const props = { provider: { id: "freehand", name: "FreeHand" }, settings,
    projectsAvailable: true, onClose: () => { closed++; }, onLaunch: async (...args) => launches.push(args) };
  let tree = __render(AgentLaunchDialog, props);
  const render = () => { __flush(); tree = __render(AgentLaunchDialog, props); };
  const button = label => findAll(tree, node => node.type === "button" && node.props.children === label)[0];
  const byClass = name => findAll(tree, node => node.type === "button" && node.props.className === name)[0];
  render();
  const icon = () => findAll(tree, node => node.type?.name === "ProviderIcon")[0]?.props.provider;
  assert.equal(icon(), "freehand");
  assert.equal(button("Оркестратор"), undefined);
  button("Продолжить последнюю").props.onClick(); render();
  button("Средняя").props.onClick(); render();
  byClass("launch-projects__toggle").props.onClick(); render();
  byClass("launch-projects__select").props.onClick(); render();
  assert.equal(launches.length, 0);
  byClass("launch-submit").props.onClick(); await tick();
  assert.deepEqual(launches[0], [{ id: "freehand", effort: "medium", resume: true }, "normal", "/projects/recent", null, "agent"]);
  props.provider = { id: "deepseek", name: "DeepSeek Harness" };
  render(); render();
  assert.equal(button("Средняя"), undefined);
  assert.equal(button("Авто"), undefined);
  assert.equal(button("Новая сессия").props["aria-pressed"], true);
  assert.equal(icon(), "deepseek");
  byClass("folder-field__paste").props.onClick(); await tick(); render();
  assert.equal(button("Выкл."), undefined);
  assert.equal(button("Как в TUI").props["aria-pressed"], true);
  assert.ok(button("Правки в проекте"));
  button("Только чтение").props.onClick(); render();
  byClass("launch-submit").props.onClick(); await tick();
  assert.deepEqual(launches[1], [{ id: "deepseek", access: "read-only", resume: false }, "normal", "/projects/project name", null, "agent"]);
  onEscape({ key: "Escape" });
  assert.equal(closed, 3);
  assert.equal(launches.length, 2);
});

test("DS-04: DeepSeek blocks double clicks, distinguishes missing and unreadable history and allows a new session", async t => {
  const previous = globalThis.window, previousDocument = globalThis.document;
  globalThis.document = { activeElement: null, body: {} };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, canvasTTY: { window: { platform: "darwin" } } };
  t.after(() => { __unmount(); globalThis.window = previous; globalThis.document = previousDocument; });
  __reset();
  const settings = new SettingsStore(tmpdir(), "ru", "darwin").get();
  settings.locale = "ru";
  const launches = [];
  const missing = "В этой папке пока нет сессий DeepSeek. Выбери «Новая сессия».";
  const unavailable = "Не удалось получить историю DeepSeek. Попробуй ещё раз или выбери «Новая сессия».";
  let closed = 0;
  const props = {
    provider: { id: "deepseek", name: "DeepSeek Harness" }, settings, projectsAvailable: true,
    onClose: () => { closed++; },
    onLaunch: async tool => {
      launches.push(tool);
      if (tool.resume) {
        const message = launches.length === 1 ? missing : unavailable;
        throw new Error("Error invoking remote method 'local-tools:start': Error: " + message);
      }
    }
  };
  let tree = __render(AgentLaunchDialog, props);
  const render = () => { __flush(); tree = __render(AgentLaunchDialog, props); };
  const byClass = name => findAll(tree, node => node.props?.className === name)[0];
  const select = label => { findAll(tree, n => n.type === "button" && n.props.children === label)[0].props.onClick(); render(); };
  render();
  select("Продолжить последнюю");
  const launch = byClass("launch-submit").props.onClick;
  launch(); launch(); render();
  assert.equal(launches.length, 1);
  assert.equal(byClass("launch-submit").props.disabled, true);
  await tick(); render();
  assert.equal(byClass("dialog-error").props.children, missing);
  assert.equal(byClass("launch-submit").props.disabled, false);
  assert.equal(closed, 0);
  byClass("launch-submit").props.onClick(); await tick(); render();
  assert.equal(byClass("dialog-error").props.children, unavailable);
  assert.equal(byClass("launch-submit").props.disabled, false);
  assert.equal(closed, 0);
  select("Новая сессия");
  select("Правки в проекте");
  byClass("launch-submit").props.onClick(); await tick(); render();
  assert.equal(byClass("dialog-error"), undefined);
  assert.deepEqual(launches.map(tool => tool.resume), [true, true, false]);
  assert.equal(launches[2].access, "workspace-write");
  assert.equal(closed, 1);
});

test("LA-04: correcting a missing project in the FreeHand dialog records only the successful launch", async t => {
  const previous = globalThis.window, previousDocument = globalThis.document;
  const project = await mkdtemp(join(tmpdir(), "canvas retry "));
  const missing = join(project, "missing");
  const calls = [], history = [];
  const terminals = new TerminalManager(() => {}, availableRegistry(), undefined, undefined, true, fakeSpawner(calls, {}));
  terminals.configureProjectLaunch(path => history.push(path));
  globalThis.document = { activeElement: null, body: {} };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, canvasTTY: {
    window: { platform: "darwin" }, clipboard: { readText: async () => missing }
  } };
  t.after(async () => {
    __unmount(); globalThis.window = previous; globalThis.document = previousDocument;
    terminals.disposeAll();
    await rm(project, { recursive: true, force: true });
  });
  __reset();
  const settings = new SettingsStore(project, "ru", "darwin").get();
  settings.locale = "ru";
  settings.projectHistory = [{ path: project, lastLaunchedAt: 1, favorite: false }];
  let closed = 0;
  const props = { provider: { id: "freehand", name: "FreeHand" }, settings, projectsAvailable: true,
    onClose: () => { closed++; },
    onLaunch: async (terminalTool, profile, cwd) => terminals.create({
      provider: "terminal", profile, cwd, position: { x: 0, y: 0 }
    }, { terminalTool })
  };
  let tree = __render(AgentLaunchDialog, props);
  const byClass = name => findAll(tree, node => node.props?.className === name)[0];
  const click = async name => {
    byClass(name).props.onClick(); await tick(); __flush(); tree = __render(AgentLaunchDialog, props);
  };
  __flush(); tree = __render(AgentLaunchDialog, props);
  await click("folder-field__paste");
  await click("launch-submit");
  assert.ok(byClass("dialog-error").props.children.includes(missing));
  assert.equal(closed, 0);
  assert.deepEqual(history, []);
  await click("launch-projects__toggle");
  await click("launch-projects__select");
  assert.equal(byClass("dialog-error"), undefined);
  await click("launch-submit");
  assert.equal(calls.length, 1);
  assert.equal(closed, 1);
  assert.deepEqual(history, [project]);
});

test("agent launcher can import its project path from the clipboard", async () => {
  const source = await readFile(dialogPath, "utf8");

  assert.match(source, /window\.canvasTTY\.clipboard\.readText\(\)/);
  assert.match(source, /directoryPathFromClipboard/);
  assert.match(source, /folder-field__paste/);
  assert.match(source, /aria-label=\{t\(locale, "pasteProjectPath"\)\}/);
});

test("keyboard focus follows a project between recent and favorite blocks", async (t) => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  const body = {};
  globalThis.document = { activeElement: body, body };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, canvasTTY: {
    window: { platform: "linux" }, settings: { setProjectFavorite: async () => {} }
  } };
  t.after(() => { __unmount(); globalThis.window = previousWindow; globalThis.document = previousDocument; });
  __reset();
  const settings = new SettingsStore(tmpdir(), "en", "linux").get();
  settings.projectHistory = [{ path: "/a", lastLaunchedAt: 1, favorite: false }];
  const props = { provider: "claude", settings, projectsAvailable: true, onClose() {}, onAcknowledge: async () => {},
    onEnableAgentControl: async () => {}, onLaunch: async () => {} };
  let tree = __render(AgentLaunchDialog, props);
  const render = () => { __flush(); tree = __render(AgentLaunchDialog, props); return tree; };
  const star = () => findAll(tree, (node) => node.type === "button" && node.props.className === "launch-projects__star")[0];
  render();
  findAll(tree, (node) => node.type === "button" && node.props["aria-expanded"] === false)[0].props.onClick();
  render();
  let focused = "";
  const destination = { dataset: { projectKey: star().props["data-project-key"] }, getAttribute: () => "true", focus: () => { focused = "favorite"; } };
  const toggle = { focus: () => { focused = "toggle"; } };
  let visibleStar = true;
  findAll(tree, (node) => node.type === "section")[0].props.ref.current = {
    querySelectorAll: () => visibleStar ? [destination] : [], querySelector: (selector) => selector === ".launch-projects__toggle" ? toggle : null
  };
  const source = {};
  document.activeElement = source;
  star().props.onClick({ currentTarget: source });
  document.activeElement = body;
  props.settings = { ...settings, projectHistory: [{ ...settings.projectHistory[0], favorite: true }] };
  render();
  assert.equal(focused, "favorite");
  const favoriteSource = {};
  document.activeElement = favoriteSource;
  star().props.onClick({ currentTarget: favoriteSource });
  document.activeElement = body;
  destination.getAttribute = () => "false";
  focused = "";
  props.settings = { ...settings, projectHistory: [{ ...settings.projectHistory[0], favorite: false }] };
  render();
  assert.equal(focused, "favorite", "the visible recent star receives focus");
  findAll(tree, (node) => node.type === "button" && node.props["aria-expanded"] === true)[0].props.onClick();
  render();
  props.settings = { ...settings, projectHistory: [{ ...settings.projectHistory[0], favorite: true }] };
  render();
  document.activeElement = favoriteSource;
  star().props.onClick({ currentTarget: favoriteSource });
  document.activeElement = body;
  visibleStar = false;
  props.settings = { ...settings, projectHistory: [{ ...settings.projectHistory[0], favorite: false }] };
  render();
  assert.equal(focused, "toggle");
});

test("focus follows a Windows project after its path spelling changes", (t) => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  const body = {}, source = {};
  globalThis.document = { activeElement: body, body };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, canvasTTY: {
    window: { platform: "win32" }, settings: { setProjectFavorite: async () => {} }
  } };
  t.after(() => { __unmount(); globalThis.window = previousWindow; globalThis.document = previousDocument; });
  __reset();
  const settings = new SettingsStore(tmpdir(), "en", "win32").get();
  settings.projectHistory = [{ path: "C:\\Projects\\App", lastLaunchedAt: 1, favorite: false }];
  const props = { provider: "claude", settings, projectsAvailable: true, onClose() {}, onAcknowledge: async () => {},
    onEnableAgentControl: async () => {}, onLaunch: async () => {} };
  let tree = __render(AgentLaunchDialog, props);
  const render = () => { __flush(); tree = __render(AgentLaunchDialog, props); return tree; };
  render();
  findAll(tree, (node) => node.type === "button" && node.props["aria-expanded"] === false)[0].props.onClick();
  render();
  const star = findAll(tree, (node) => node.type === "button" && node.props.className === "launch-projects__star")[0];
  let focused = false;
  const destination = { dataset: { projectKey: JSON.stringify(["c:/projects/app", "null"]) },
    getAttribute: () => "true", focus: () => { focused = true; } };
  findAll(tree, (node) => node.type === "section")[0].props.ref.current = {
    querySelectorAll: () => [destination], querySelector: () => null
  };
  document.activeElement = source;
  star.props.onClick({ currentTarget: source });
  document.activeElement = body;
  props.settings = { ...settings, projectHistory: [{ path: "c:/projects/app", lastLaunchedAt: 2, favorite: true }] };
  render();
  assert.equal(focused, true);
});

test("project selection keeps the launch settings and favorites use shared state", async (t) => {
  const previous = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.document = { activeElement: null, body: {} };
  const updates = [];
  globalThis.window = { addEventListener() {}, removeEventListener() {}, canvasTTY: {
    window: { platform: "linux" },
    settings: { setProjectFavorite: async (key, favorite) => updates.push({ key, favorite }) }
  } };
  t.after(() => { __unmount(); globalThis.window = previous; globalThis.document = previousDocument; });
  __reset();
  const settings = new SettingsStore(tmpdir(), "en", "linux").get();
  settings.projectHistory = [
    { path: "/a/same", lastLaunchedAt: 2, favorite: false },
    { path: "/b/same", lastLaunchedAt: 1, favorite: true }
  ];
  const launches = [];
  const props = { provider: "claude", settings, projectsAvailable: true, onClose() {}, onAcknowledge: async () => {},
    onEnableAgentControl: async () => {}, onLaunch: async (...args) => launches.push(args) };
  let tree = __render(AgentLaunchDialog, props);
  const render = () => { __flush(); tree = __render(AgentLaunchDialog, props); return tree; };
  const button = (label) => findAll(tree, (node) => node.type === "button" && node.props["aria-label"] === label)[0];
  render();
  const toggle = findAll(tree, (node) => node.type === "button" && node.props["aria-expanded"] === false)[0];
  toggle.props.onClick(); render();
  findAll(tree, (node) => node.type === "button" && node.props.title === "/a/same")[0].props.onClick(); render();
  assert.ok(findAll(tree, (node) => node.type === "strong" && node.props.title === "/a/same").length);
  assert.ok(button("/b/same"));
  button("Add to favorites: /a/same").props.onClick({ currentTarget: {} });
  await tick();
  assert.equal(updates[0].favorite, true);
  assert.match(updates[0].key, /\/a\/same/);
  findAll(tree, (node) => node.type === "button" && node.props.className === "launch-submit")[0].props.onClick();
  await tick();
  assert.equal(launches[0][2], "/a/same");
  assert.equal(launches[0][3], null);
  assert.equal(launches[0][4], "agent");
});
