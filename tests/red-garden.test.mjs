import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { findAll, importWithFakeReact } from "./helpers/fake-react.mjs";
import { DEFAULT_HOME_GRID_SIZE, DEFAULT_HOME_LAYOUT } from "../src/shared/contracts.ts";
import { redGardenLayout, gardenSelection, compassAngle, gardenHomeCamera } from "../src/renderer/src/features/home/redGardenLayout.ts";
import { bindGardenCompass } from "../src/renderer/src/features/home/redGardenCompass.ts";
import { createVineLayout } from "../src/renderer/src/features/home/gardenVines.ts";

const personalGrid = { columns: 12, rows: 8 };
const personal = [
  ["settings", 10, 6, 2, 2], ["limits", 0, 0, 6, 2], ["sessions", 6, 0, 6, 6],
  ["clock", 0, 2, 6, 4], ["launcher", 0, 6, 10, 2]
].map(([name, column, row, columnSpan, rowSpan]) => ({
  widgetId: "core." + name, column, row, columnSpan, rowSpan
}));

test("both Garden palettes recognise only exact personal and default Home layouts", () => {
  const snapshot = structuredClone(personal);
  for (const skin of ["red-garden", "red-garden-light"]) {
    assert.equal(redGardenLayout(skin, personalGrid, personal, false, false), "personal");
    assert.equal(redGardenLayout(skin, DEFAULT_HOME_GRID_SIZE, DEFAULT_HOME_LAYOUT, false, false), "standard");
    assert.equal(redGardenLayout(skin, DEFAULT_HOME_GRID_SIZE, personal, false, false), undefined);
    for (const [editing, shared] of [[true, false], [false, true]]) {
      assert.equal(redGardenLayout(skin, personalGrid, personal, editing, shared), undefined);
    }
    for (const change of [{ column: 8 }, { rowSpan: 1 }, { widgetId: "plugin:test:clock" }]) {
      const altered = [{ ...personal[0], ...change }, ...personal.slice(1)];
      assert.equal(redGardenLayout(skin, personalGrid, altered, false, false), undefined);
    }
    assert.equal(redGardenLayout(skin, personalGrid, [...personal, personal[0]], false, false), undefined);
  }
  assert.equal(redGardenLayout("classic", personalGrid, personal, false, false), undefined);
  assert.deepEqual(personal, snapshot);
});

test("Home keeps the minimap clear of both the gear and session count on either side", () => {
  const steps = [1, .9, .8, .75, 2 / 3, .5, .4, 1 / 3, .28, .25, .2];
  for (const [width, height] of [[1440, 818], [1470, 924], [1024, 650], [820, 520], [1920, 1000]]) {
    for (const home of [{ width: 1182, height: 702 }, { width: 1582, height: 1062 }]) {
      for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"]) {
        const camera = gardenHomeCamera({ width, height }, home, corner, steps);
        assert.ok(camera.x >= 24 && camera.y >= 24);
        const right = width - camera.x - home.width * camera.zoom;
        const bottom = height - camera.y - home.height * camera.zoom;
        assert.ok(bottom >= 73 && right >= 23);
        assert.ok((corner.endsWith("left") ? camera.x : right) >= 219);
        if (width === 1440 && home.width === 1182) assert.equal(camera.zoom, 1);
      }
    }
  }
});

test("compass selection survives session reorder and closing the selected window", () => {
  const rows = [{ id: "one" }, { id: "two" }];
  assert.equal(gardenSelection([], "two", "one"), -1);
  assert.equal(gardenSelection(rows, "two", "one"), 1);
  assert.equal(gardenSelection([...rows].reverse(), "two", "one"), 0);
  assert.equal(gardenSelection(rows, "closed", "two"), 1);
  assert.equal(gardenSelection(rows, null, null), 0);
});

test("the Red Garden controls change just one setting, cycle with arrows and open only the requested session", async t => {
  const ui = await importWithFakeReact("src/renderer/src/features/home/RedGarden.tsx", "default as RedGarden");
  ui.__reset();
  t.after(() => ui.__unmount());
  const rows = ["left", "north"].map(id => ({
    id, title: id, position: { x: 0, y: 0 }, size: { width: 220, height: 190 }
  }));
  const changes = [], opened = [], selections = [];
  const settings = { locale: "ru", appSkin: "red-garden", redGardenWind: true, redGardenFlowers: true };
  const render = (overrides = {}) => ui.__render(ui.RedGarden, {
    settings, rows, index: 0, paused: false, suspended: false, focusedWidgetId: null,
    onChange: patch => changes.push(patch), onOpen: row => opened.push(row.id),
    onSelect: row => selections.push(row.id), ...overrides
  });
  const button = (tree, name) => findAll(tree, node => node.type === "button" && node.props.className === "garden-" + name)[0].props;
  const tree = render();
  for (const name of ["wind", "toggle", "tone"]) button(tree, name).onClick();
  assert.deepEqual(changes, [{ redGardenWind: false }, { redGardenFlowers: false }, { appSkin: "red-garden-light" }]);
  const light = render({ settings: { ...settings, redGardenFlowers: false, appSkin: "red-garden-light" } });
  assert.equal(button(light, "wind").disabled, true);
  button(light, "tone").onClick();
  assert.deepEqual(changes.at(-1), { appSkin: "red-garden" });
  const dial = button(tree, "compass");
  dial.onClick();
  const key = (key, extra) => dial.onKeyDown({ key, nativeEvent: {}, preventDefault() {}, stopPropagation() {}, ...extra });
  key("ArrowLeft");
  key("ArrowRight", { metaKey: true });
  key("Enter", { repeat: true });
  key("Enter");
  assert.deepEqual(selections, ["north", "north"]);
  assert.deepEqual(opened, ["left"]);
  button(render({ rows: [rows[1]] }), "compass").onClick();
  assert.deepEqual(opened, ["left", "north"]);
  assert.equal(button(render({ rows: [], index: -1 }), "compass").disabled, true);
  assert.equal(button(render({ suspended: true }), "toggle").disabled, true);
});

test("TH-10: idle wind uses a single deadline, wakes on activity and removes timers and listeners on hide", async () => {
  const { bindGardenWind } = await importWithFakeReact("src/renderer/src/features/home/RedGarden.tsx", "bindGardenWind");
  let now = 0, id = 0;
  const handlers = new Map(), pending = new Map();
  const host = {
    performance: { now: () => now },
    setTimeout(fn, ms) { pending.set(++id, { fn, at: now + ms }); return id; },
    clearTimeout(key) { pending.delete(key); },
    addEventListener(key, fn, options) { assert.ok(options.capture && options.passive); handlers.set(key, fn); },
    removeEventListener(key, fn, capture) { assert.equal(capture, true); assert.equal(fn, handlers.get(key)); handlers.delete(key); }
  };
  const advance = ms => {
    now += ms;
    for (const [key, timer] of pending) if (timer.at <= now) { pending.delete(key); timer.fn(); }
  };
  const bed = { dataset: {} };
  const stop = bindGardenWind(bed, host);
  advance(15_000);
  for (let i = 0; i < 100; i++) handlers.get("pointermove")();
  assert.equal(id, 1);
  advance(5_000);
  assert.equal(bed.dataset.windResting, undefined);
  advance(15_000);
  for (const key of ["pointermove", "wheel", "keydown", "focus", "pointerdown"]) {
    assert.equal(bed.dataset.windResting, "true");
    assert.equal(pending.size, 0);
    handlers.get(key)();
    assert.equal(bed.dataset.windResting, undefined);
    assert.equal(pending.size, 1);
    advance(20_000);
  }
  handlers.get("focus")();
  stop();
  advance(60_000);
  assert.equal(handlers.size, 0);
  assert.equal(pending.size, 0);
  assert.equal(bed.dataset.windResting, undefined);
});

const normal = degrees => ((degrees % 360) + 360) % 360;
test("all 360 bearings and multi-turn paths follow the cursor with no long spin at north", () => {
  const origin = { x: 237, y: 120 };
  let previous = 0;
  for (const sign of [1, -1]) {
    for (let step = 0; step <= 1080; step++) {
      const theta = sign * step * Math.PI / 180;
      const target = { x: origin.x + 98 * Math.sin(theta), y: origin.y - 98 * Math.cos(theta) };
      const next = compassAngle(origin, target, previous);
      assert.ok(Math.abs(next - previous) < 1.00001);
      assert.ok(Math.abs(next - sign * step) < 1e-8);
      previous = next;
    }
    previous = 0;
  }
  assert.equal(compassAngle(origin, origin, -615), -615);
  assert.equal(compassAngle(origin, { x: 237, y: 230 }, 359), 180);
  assert.equal(normal(compassAngle(origin, { x: 36, y: 120 })), 270);
});

test("a pointer below Home, a left card, a session row and a moved card use the same live coordinate system", t => {
  class Box {
    constructor(left, top, width, height) {
      this.rect = { left, top, width, height };
      this.isConnected = true;
      this.dataset = {};
    }
    closest(selector) {
      if (selector === ".workspace") return workspace;
      if (selector === "[data-garden-target]") return this.dataset.gardenTarget ? this : null;
      return this === windowCard ? this : null;
    }
    getBoundingClientRect() { return this.rect; }
  }
  const listeners = new Map();
  const windowCard = new Box(5, 65, 50, 70);
  const control = new Box(160, 60, 80, 80);
  const row = new Box(520, 20, 120, 25);
  row.dataset.gardenTarget = "terminal:left";
  const workspace = {
    addEventListener(name, fn) { listeners.set(name, fn); },
    removeEventListener(name, fn) { if (fn === listeners.get(name)) listeners.delete(name); },
    querySelector(selector) { return selector.includes("terminal:left") ? windowCard : null; }
  };
  const frames = new Map();
  let tick = 0, intersect, disposed = false;
  const environment = {
    document: { hidden: false }, CSS: { escape: x => x }, Element: Box,
    PointerEvent: class { constructor(x, y, target) { Object.assign(this, { type: "pointermove", clientX: x, clientY: y, target }); } },
    requestAnimationFrame(fn) { frames.set(++tick, fn); return tick; },
    cancelAnimationFrame(id) { frames.delete(id); },
    IntersectionObserver: class {
      constructor(fn) { intersect = fn; }
      observe(el) { assert.equal(el, control); }
      disconnect() { disposed = true; }
    }
  };
  for (const [name, value] of Object.entries(environment)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : delete globalThis[name]);
  }
  const needle = { style: {} };
  const binding = bindGardenCompass(control, needle);
  const pointer = (x, y, el = control) => listeners.get("pointermove")(new PointerEvent(x, y, el));
  const paint = expected => {
    assert.equal(frames.size, 1, "coalesce moves into one animation frame");
    frames.values().next().value();
    frames.clear();
    assert.equal(normal(parseFloat(needle.style.transform.slice(7))), expected);
  };
  pointer(800, 100);
  pointer(200, 820);
  paint(180);
  listeners.get("pointerdown")({ type: "pointerdown", target: windowCard });
  paint(270);
  pointer(545, 32, row);
  paint(270);
  windowCard.rect = { left: 350, top: 20, width: 140, height: 160 };
  binding.select("terminal:left");
  paint(90);
  control.rect = { left: 300, top: 165, width: 240, height: 240 };
  listeners.get("focusin")({ type: "focusin", target: windowCard });
  paint(0);
  intersect([{ isIntersecting: false }]);
  pointer(80, 70);
  assert.equal(frames.size, 0);
  intersect([{ isIntersecting: true }]);
  pointer(330, 300);
  binding.dispose();
  assert.equal(frames.size, 0);
  assert.equal(listeners.size, 0);
  assert.equal(disposed, true);
});

test("window roses stay outside clipping surfaces and out of keyboard and pointer navigation", async () => {
  const source = file => readFile(new URL("../src/renderer/src/" + file, import.meta.url), "utf8");
  for (const card of ["terminal/TerminalCard", "browser/BrowserCard", "files/FileBrowserCard", "plugins/PluginCanvasCard"]) {
    const text = await source("features/" + card + ".tsx");
    assert.match(text, /<WindowRoses position=\{position\} size=\{size\} garden=\{garden\} id=\{[^}]+\} \/>\s*<article/);
  }
  const { WindowRoses } = await importWithFakeReact("src/renderer/src/features/home/WindowRoses.tsx", "WindowRoses");
  for (const [x, width, height, direction] of [[1222, 700, 430, -1], [-840, 800, 620, 1]]) {
    const card = { position: { x, y: -70 }, size: { width, height }, id: "session-1" };
    const home = { width: 1182, height: 702 };
    assert.equal(WindowRoses(card), null);
    const { props } = WindowRoses({ ...card, garden: { level: 1, home } });
    assert.equal(props["aria-hidden"], "true");
    assert.equal(props.style.width, width);
    assert.equal(props.style.transform, `translate(${x}px, ${height - 70}px) scaleX(${direction})`);
    const flowers = level => findAll(WindowRoses({ ...card, garden: { level, home } }), node => node.type === "i");
    const single = flowers(1);
    assert.equal(single.length, 11);
    assert.deepEqual(new Set(single.map(node => node.props["data-edge"])), new Set(["inner", "outer", "top", "bottom"]));
    const many = flowers(5);
    assert.equal(many.length, 23);
    for (const stem of single) {
      assert.deepEqual(many.find(item => item.key === stem.key), stem, "existing blooms keep the same keys and geometry");
      assert.equal(findAll(stem, node => node.type === "b").length, 3);
      const { "--duration": animationDuration, "--delay": animationDelay } = stem.props.style;
      assert.ok(parseFloat(animationDuration) >= 4.5);
      assert.ok(parseFloat(animationDuration) + parseFloat(animationDelay) <= 7.1);
    }
    assert.equal(flowers(40).length, 23);
  }
  const css = await source("styles/redGarden.css");
  assert.match(css, /\.garden-sprout \{ display: none; \}/);
  assert.match(css, /\.workspace__windows \.garden-sprout \{[^}]*pointer-events: none;/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.workspace\[data-garden-flowers="grow"\]/);
  assert.doesNotMatch(css, /garden-grow[^;]*infinite/);
  assert.doesNotMatch(css.slice(css.indexOf("@keyframes garden-grow")), /clip-path/);
  assert.match(css, /garden-open.*steps\(var\(--steps\)\)/);
  assert.match(css, /\.garden-vine \{[^}]*pointer-events: none;/);
  assert.match(await source("features/home/HomeZone.tsx"), /name="settings" size=\{garden \? 24 : 48\}/);
});

test("the three leaf joints and opening flowers use local, complete sprite sequences", async () => {
  for (const [sheet, count] of Object.entries({ rose: 4, bloom: 4, cup: 4, bud: 4, "petal-stages": 19, "bloom-stages": 17 })) {
    const data = await readFile(new URL("../src/renderer/src/assets/red-garden/" + sheet + ".svg", import.meta.url), "utf8");
    assert.equal((data.match(/<svg /g) ?? []).length, count + 1);
    assert.doesNotMatch(data, /<script|<animate|href="(?:https?:|file:)/);
  }
});

test("vines update live at the edges during drag and resize, and leave no links after hidden or closed", async t => {
  const ui = await importWithFakeReact("src/renderer/src/features/home/WindowRoses.tsx", "WindowRoses");
  const layer = await importWithFakeReact("src/renderer/src/features/home/VineLayer.tsx", "GardenVines", { checkSnapshots: true });
  t.after(() => { ui.__unmount(); layer.__unmount(); });
  const home = { position: { x: 0, y: 0 }, size: { width: 1182, height: 702 } };
  const vines = createVineLayout(home);
  const garden = { vines, home: home.size, level: 1 };
  const card = { position: { x: -840, y: 20 }, size: { width: 800, height: 620 }, id: "terminal:1", garden };
  const render = extra => ui.__render(ui.WindowRoses, { ...card, ...extra });
  const links = () => layer.__render(layer.GardenVines, { vines }).props.children;
  const snapshots = [];
  const unsubscribe = vines.subscribe(() => snapshots.push(vines.version()));
  render();
  const [link] = links();
  const bridge = link.type(link.props);
  assert.equal(bridge.props["aria-hidden"], "true");
  assert.equal(bridge.props.style.width, 40);
  assert.equal(findAll(bridge, node => node.props?.className === "garden-vine__stem").length, 2);
  render({ garden: { ...garden, level: 4 } });
  assert.deepEqual(snapshots, [1]);
  render({ size: { width: 700, height: 600 } });
  assert.equal(links()[0].key, link.key);
  assert.equal(links()[0].props.to.x, -140);
  render({ position: { x: -1041, y: 15 } });
  assert.equal(links().length, 0);
  render({ position: { x: 20, y: 780 } });
  assert.equal(links()[0].props.to.y, 780);
  render({ garden: undefined });
  assert.equal(links().length, 0);
  unsubscribe();
  const count = snapshots.length;
  render();
  ui.__unmount();
  assert.equal(links().length, 0);
  assert.equal(snapshots.length, count);
});

async function roseFixture(t) {
  const ui = await importWithFakeReact("src/renderer/src/features/home/WindowRoses.tsx", "WindowRoses", { checkSnapshots: true });
  ui.__reset();
  t.after(() => ui.__unmount());
  const home = { position: { x: 0, y: 0 }, size: { width: 1182, height: 702 } };
  const vines = createVineLayout(home);
  const card = { position: { x: 2000, y: 100 }, size: { width: 700, height: 430 }, id: "terminal:1" };
  const element = {};
  const render = (level, compact = false, position = card.position) => {
    ui.__flush();
    return ui.__render(() => {
      const tree = ui.WindowRoses({ ...card, position, garden: { level, compact, home: home.size, vines } });
      // Attach the observed placeholder before fake React runs layout effects.
      tree.props.ref.current = element;
      return tree;
    }, {});
  };
  return { render, vines, element, unmount: ui.__unmount };
}

const stems = tree => findAll(tree, node => node.type === "i");
const leaves = tree => findAll(tree, node => node.type === "b");
const cycles = tree => findAll(tree, node => node.props?.className === "garden-cycle");

function assertGrown(tree, count) {
  assert.equal(stems(tree).length, count);
  assert.equal(stems(tree).every(stem => stem.props["data-grown"] === true), true);
  assert.equal(leaves(tree).length, 0);
  assert.equal(cycles(tree).length, 0);
}

test("PF-04: a completed batch keeps its positions and only new shoots grow at higher density", async t => {
  const { render } = await roseFixture(t);
  const first = render(1);
  assert.equal(stems(first).length, 11);
  assert.equal(leaves(first).length, 33);
  assert.equal(cycles(first).length, 1);
  cycles(first)[0].props.onAnimationEnd({ animationName: "garden-settle" });
  const settled = render(1);
  assertGrown(settled, 11);
  const geometry = tree => stems(tree).map(({ key, props }) => [key, props["data-rose"], props["data-edge"], props.style]);
  assert.deepEqual(geometry(settled), geometry(first));

  const denser = render(5);
  assert.equal(stems(denser).length, 23);
  assert.deepEqual(stems(denser).filter(stem => stem.props["data-grown"]), stems(settled));
  assert.equal(leaves(denser).length, 12 * 3);
  assert.equal(cycles(denser).length, 1);
  cycles(denser)[0].props.onAnimationEnd({ animationName: "garden-settle" });
  assertGrown(render(5), 23);
});

test("PF-04: compact roses have no animated leaf children and stay grown when zoom returns", async t => {
  const { render } = await roseFixture(t);
  assertGrown(render(1, true), 11);
  assertGrown(render(1), 11);
  assert.equal(leaves(render(2)).length, 4 * 3);
  const compact = render(2, true);
  assertGrown(compact, 15);
  assert.deepEqual(stems(render(2)), stems(compact));
  assert.equal(compact.props["aria-hidden"], "true");
  assert.equal(findAll(compact, node => node.props?.tabIndex != null
    || node.props?.onClick || node.props?.onPointerDown).length, 0);
});

test("PF-05: tight corridors omit hidden stems and restore their keys when space returns", async t => {
  const { render, vines } = await roseFixture(t);
  const full = render(5);
  // The card spans x=2000..2700 and y=100..530. Gaps are 17, 18, 63 and 64 respectively.
  for (const [id, x, y] of [["left", 1883, 100], ["right", 2718, 100], ["top", 2000, -63], ["bottom", 2000, 594]]) {
    vines.set(id, { position: { x, y }, size: { width: 100, height: 100 } });
  }
  const tight = render(5);
  assert.deepEqual(stems(tight).map(stem => stem.props["data-edge"]), ["outer", "bottom", "bottom"]);
  assert.equal(leaves(tight).length, 9);
  assert.ok(stems(tight).every(stem => stem.props.style.visibility !== "hidden"));
  for (const id of ["left", "right", "top", "bottom"]) vines.remove(id);
  assert.deepEqual(stems(render(5)), stems(full));
});

test("PF-05: offscreen roses keep live vine geometry and return without replaying growth", async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  const observed = new Map();
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(target) { observed.set(target, this.callback); }
    unobserve(target) { observed.delete(target); }
    disconnect() { observed.clear(); }
  };
  t.after(() => previous ? Object.defineProperty(globalThis, "IntersectionObserver", previous) : delete globalThis.IntersectionObserver);
  const { render, vines, element, unmount } = await roseFixture(t);
  const notify = isIntersecting => observed.get(element)([{ target: element, isIntersecting }]);
  const pos = { x: 1382, y: 100 };
  const moved = { x: 1332, y: 100 };
  render(1, false, pos);
  notify(true);
  assert.equal(stems(render(1, false, pos)).length, 11);
  const [before] = vines.connections();
  notify(false);
  const hidden = render(1, false, moved);
  assert.equal(hidden.props.ref.current, element);
  assert.equal(stems(hidden).length, 0);
  assert.equal(cycles(hidden).length, 0);
  const [after] = vines.connections();
  assert.equal(after.key, before.key);
  assert.equal(after.to.x, moved.x);
  notify(true);
  assertGrown(render(1, false, moved), 11);
  unmount();
  assert.equal(observed.size, 0);
  assert.deepEqual(vines.connections(), []);
});
