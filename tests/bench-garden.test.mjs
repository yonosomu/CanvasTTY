import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { options, validateGardenSeries } from "../scripts/bench-runtime.mjs";
import { assertVisibleGarden, watchVisibility } from "../scripts/bench-runtime/app/garden-window.cjs";
import { gardenState, checkGarden, gardenFeatureStatus, stationaryFrames } from "../scripts/bench-runtime/app/garden-probe.cjs";

test("PF-09 retains hidden runs and rejects incompatible visibility, profile and control flags", () => {
  assert.equal(options(["--garden", "--check-parked"]).visible, false);
  assert.equal(options(["--garden", "--visible", "--garden-dom"]).gardenDom, true);
  assert.equal(options(["--garden", "--visible", "--no-flowers"]).visible, true);
  for (const flags of [
    ["--visible"], ["--garden-dom"], ["--visible", "--garden", "--micro-only"],
    ["--garden", "--visible", "--pan-only"], ["--garden", "--visible", "--check-parked"],
    ["--garden", "--no-flowers", "--garden-dom"], ["--garden", "--runs", "0"]
  ]) assert.throws(() => options(flags));
});

test("PF-09 requires a throwaway home, userData, project, no restore and matching switches", t => {
  const tmp = mkdtempSync(join(tmpdir(), "ctb-test-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const make = prefix => mkdtempSync(join(tmp, "ctb-" + prefix + "-"));
  const data = make("u");
  const env = {
    HOME: make("home"), TMPDIR: tmp, BENCH_WORK: make("w"), BENCH_USERDATA: data, CANVASTTY_USER_DATA_DIR: data,
    BENCH_VISIBLE: "1", BENCH_GARDEN: "on", BENCH_GARDEN_DOM: "1", BENCH_TERMINALS: "5", BENCH_CYCLES: "1",
    BENCH_CHECK_PARKED: "0", BENCH_CHECK_WIND: "0", BENCH_PAN_ONLY: "0"
  };
  const save = extra => writeFileSync(join(data, "settings.json"), JSON.stringify({
    sessionRestoreMode: "off", lastDirectory: env.BENCH_WORK, appSkin: "red-garden", redGardenFlowers: true,
    redGardenRenderer: "dom", ...extra
  }));
  save();
  assertVisibleGarden(env);
  for (const changed of [
    { BENCH_VISIBLE: "0" }, { HOME: tmp }, { CANVASTTY_USER_DATA_DIR: tmp }, { BENCH_WORK: data },
    { BENCH_PAN_ONLY: "1" }, { BENCH_GARDEN_DOM: "0" }, { BENCH_CHECK_PARKED: "1" },
    { BENCH_GARDEN: "off" }, { BENCH_TERMINALS: "51" }, { BENCH_CYCLES: "0" }
  ]) assert.throws(() => assertVisibleGarden({ ...env, ...changed }));
  save({ sessionRestoreMode: "ask" });
  assert.throws(() => assertVisibleGarden(env));
  save({ redGardenRenderer: "auto", redGardenFlowers: false });
  assertVisibleGarden({ ...env, BENCH_GARDEN: "off", BENCH_GARDEN_DOM: "0" });
});

// Serialize exactly as webContents.executeJavaScript does. No Electron,
// app, terminal or desktop is needed by these tests.
const evaluate = (fn, input, context) => runInNewContext("(" + fn.toString() + ")(" + JSON.stringify(input) + ")", context);

test("PF-09 floats only the test window and interrupts a run on native input or visibility loss", async () => {
  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { getBackgroundThrottling: () => true });
    isVisible() { return Boolean(this.visible); }
    hide() { this.visible = false; this.emit("hide"); }
    isFocused() { return false; }
    isFocusable() { return false; }
    isDestroyed() { return false; }
    isAlwaysOnTop() { return this.floating; }
    setAlwaysOnTop(on, level) { this.floating = on && level === "floating"; }
    setVisibleOnAllWorkspaces(on, options) { this.allSpaces = on && options.visibleOnFullScreen && options.skipTransformProcessType; }
    setIgnoreMouseEvents(ignore) { this.clickThrough = ignore; }
    setContentSize(w, h) { this.size = [w, h]; }
    getSize() { return this.size; }
    getContentSize() { return this.size; }
    setPosition(x, y) { this.position = [x, y]; }
    showInactive() {
      assert.equal(this.floating, true);
      assert.equal(this.allSpaces, true);
      assert.equal(this.clickThrough, false);
      assert.deepEqual(this.size, [980, 680]);
      assert.deepEqual(this.position, [448, 42]);
      this.visible = true;
      this.emit("show");
    }
  }
  const screen = { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 30, width: 1440, height: 850 } }) };
  const require = createRequire(import.meta.url);
  const file = new URL("../scripts/bench-runtime/app/garden-window.cjs", import.meta.url);
  const context = {
    __benchHiddenShim: true, __benchVisibleGarden: true, process: { platform: "darwin", env: { BENCH_USERDATA: "trial" } },
    module: { exports: {} }, require: id => id === "electron" ? { screen, BrowserWindow } : require(id)
  };
  runInNewContext(readFileSync(file, "utf8"), context);
  const { showGarden } = context.module.exports;
  for (const type of ["mouseDown", "mouseWheel", "focus", "minimize", "hide", "close", "closed"]) {
    const report = {};
    const win = new BrowserWindow();
    assert.throws(() => showGarden(win, "different", report));
    assert.equal(win.isVisible(), false);
    const interrupted = showGarden(win, "trial", report);
    if (type.startsWith("mouse")) {
      let blocked = false;
      win.webContents.emit("before-mouse-event", { preventDefault: () => { blocked = true; } }, { type });
      assert.equal(blocked, true);
    } else win.emit(type);
    await assert.rejects(interrupted, new RegExp(type));
    assert.equal(report.windowEvents[1].event, type);
    assert.equal(win.isVisible(), false);
    assert.equal(report.windowEvents.length, 2);
  }
});

test("PF-09 re-exposing or resizing the page does not hide a break in visibility", () => {
  const handlers = {};
  const listen = (event, fn) => { handlers[event] = fn; };
  const context = { innerWidth: 1440, innerHeight: 1000, devicePixelRatio: 2,
    document: { hidden: false, addEventListener: listen }, window: { addEventListener: listen } };
  assert.equal(evaluate(watchVisibility, null, context), true);
  context.document.hidden = true;
  handlers.visibilitychange();
  context.document.hidden = false;
  handlers.visibilitychange();
  assert.equal(context.window.__benchVisible, false);
  assert.equal(evaluate(watchVisibility, null, context), true);
  context.innerWidth--;
  handlers.resize();
  assert.equal(context.window.__benchVisible, false);
  for (const type of ["dragenter", "dragover", "drop"]) {
    assert.equal(evaluate(watchVisibility, null, context), true);
    let blocked = 0;
    const dataTransfer = { dropEffect: "copy", get files() { assert.fail("read external drag"); } };
    handlers[type]({ preventDefault() { blocked++; }, stopImmediatePropagation() { blocked++; }, dataTransfer });
    assert.equal(blocked, 2);
    assert.equal(dataTransfer.dropEffect, "none");
    assert.equal(context.window.__benchVisible, false);
  }
});

const box = () => ({ width: 20, height: 20, left: 0, top: 0, right: 20, bottom: 20 });
const stem = running => ({ dataset: {}, getBoundingClientRect: box,
  getAnimations: () => running ? [{ playState: "running" }] : [] });
const surface = dataset => ({ dataset, width: 800, height: 600, getBoundingClientRect: box });
const state = (stems, surfaces, phase = "growth", vines = []) => evaluate(gardenState, phase, {
  innerWidth: 1440, innerHeight: 1000, getComputedStyle: () => ({ visibility: "visible", opacity: "1" }),
  document: { querySelectorAll: selector => ({
    ".garden-sprout i": stems, ".garden-vine svg": vines, "canvas.garden-canvas": surfaces
  }[selector] ?? []) }
});

test("PF-09 distinguishes B, off and an uninitialized canvas without reading profile defaults", () => {
  const before = state([stem(true), stem(false)], []);
  const mature = state([stem(false), stem(false)], [], "mature");
  assert.equal(before.renderer, "dom");
  assert.equal(before.stems, 2);
  assert.equal(before.growing, 1);
  const withVines = state([stem(true)], [], "growth", [{ closest: () => stem(true) }, { closest: () => stem(false) }]);
  assert.equal(withVines.vines, 2);
  assert.equal(withVines.growing, 2, "one active stem plus one active connection");
  for (const dom of [true, false]) checkGarden({ on: true, dom, before, after: before, mature });
  assert.throws(() => checkGarden({ on: true, dom: true, before: mature, after: mature, mature }), /no active/);
  const off = state([], []);
  const pending = state([], [surface({})], "launch");
  assert.equal(off.renderer, "off");
  assert.equal(pending.renderer, "pending");
  checkGarden({ on: false, before: off, after: off, mature: off });
  assert.throws(() => checkGarden({ on: true, before: off, after: off, mature: off }));
  assert.throws(() => checkGarden({ on: false, before: off, after: off, mature: pending }));
});

test("PF-09 needs one visible WebGL layer, increasing paint count and a settled scene", () => {
  const counters = { stems: "34", vines: "2", growing: "15", paints: "4", backend: "metal" };
  const before = state([], [surface(counters)]);
  const after = state([], [surface({ ...counters, paints: "75" })]);
  const mature = state([], [surface({ ...counters, growing: "0", paints: "80" })], "mature");
  assert.equal(before.renderer, "webgl2");
  assert.equal(before.backend, "metal");
  assert.equal(before.stems, 34);
  assert.equal(before.vines, 2);
  const good = { on: true, before, after, mature };
  checkGarden(good);
  for (const change of [{ dom: true }, { on: false }, { after: before }, { mature: after }, { after: { ...after, backend: "other" } },
    { mature: state([stem(false)], [], "mature") }]) assert.throws(() => checkGarden({ ...good, ...change }));
  for (const change of [{ paints: "0" }, { growing: "-1" }, { growing: "37" }, { vines: "" }, { stems: "NaN" }]) {
    assert.throws(() => state([], [surface({ ...counters, ...change })]));
  }
  assert.throws(() => state([stem(true)], [surface(counters)]));
  assert.throws(() => state([], [surface(counters), surface(counters)]));
  assert.throws(() => state([], [{ ...surface(counters), width: 0 }]));
});

test("PF-09 never creates a graphics context or exports a raw renderer string", () => {
  const counters = { stems: "12", vines: "1", growing: "13", paints: "4" };
  for (const [marker, category] of [["Metal", "metal"], ["SwiftShader", "swiftshader"], ["other", "other"],
    ["unknown", "unknown"], [undefined, "unknown"], ["private model string (Metal)", "unknown"]]) {
    const canvas = surface({ ...counters, backend: marker });
    canvas.getContext = () => assert.fail("must support transferred OffscreenCanvas");
    const sample = state([], [canvas]);
    assert.equal(sample.backend, category);
    assert.equal(JSON.stringify(sample).includes("private"), false);
  }
});

test("PF-09 labels Electron's shared WebGL policy separately from the active backend", () => {
  assert.deepEqual(gardenFeatureStatus({ webgl2: "enabled", webgl: "disabled" }),
    { webgl2Status: "enabled", webgl2StatusSource: "webgl2" });
  assert.deepEqual(gardenFeatureStatus({ webgl: "unavailable_software" }),
    { webgl2Status: "unavailable_software", webgl2StatusSource: "webgl" });
  for (const features of [undefined, {}, { webgl2: "private model string" }]) {
    assert.deepEqual(gardenFeatureStatus(features), { webgl2Status: "unknown", webgl2StatusSource: "unknown" });
  }
});

test("PF-09 retains fallback diagnostics while excluding them and mixed devices from comparisons", () => {
  const trial = (renderer, backend) => ({
    valid: true, viewport: { width: 980, height: 680, dpr: 2 },
    scenarios: { mature: { renderer, backend, stems: renderer === "off" ? 0 : 11 } }
  });
  const fallback = trial("dom");
  assert.match(validateGardenSeries([fallback], {}), /--garden-dom/);
  assert.equal(fallback.valid, false);
  assert.equal(fallback.scenarios.mature.stems, 11);
  assert.equal(validateGardenSeries([trial("dom")], { gardenDom: true }), undefined);
  assert.equal(validateGardenSeries([trial("off")], { noFlowers: true }), undefined);
  assert.equal(validateGardenSeries([trial("webgl2", "metal"), trial("webgl2", "metal")], {}), undefined);
  for (const mismatch of [trial("dom"), trial("webgl2", "swiftshader"), trial("webgl2", "unknown"),
    { ...trial("webgl2", "metal"), viewport: { width: 1440, height: 1000, dpr: 2 } }]) {
    const samples = [trial("webgl2", "metal"), mismatch];
    assert.match(validateGardenSeries(samples, {}), /changed/);
    assert.ok(samples.every(s => !s.valid));
  }
});

test("PF-09 samples consecutive callbacks inside the existing three second window and releases its last frame", async () => {
  let at, tick, finish, cancelled;
  const pending = evaluate(stationaryFrames, 3000, {
    performance: { now: () => at },
    setTimeout: (callback, delay) => { assert.equal(delay, 3000); finish = callback; },
    requestAnimationFrame: callback => { tick = callback; return 42; },
    cancelAnimationFrame: id => { cancelled = id; }
  });
  for (at of [10, 26, 43, 74]) tick();
  finish();
  assert.deepEqual([...await pending], [16, 17, 31]);
  assert.equal(cancelled, 42);
});
