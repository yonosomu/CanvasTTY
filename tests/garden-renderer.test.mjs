import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { Script } from "node:vm";
import { buildSync } from "esbuild";
import { createVineLayout } from "../src/renderer/src/features/home/gardenVines.ts";

// Execute the scheduler, scene, batch and device together. Only the browser,
// animation clock and WebGL API are stand-ins. No wall-clock sleeps or GPU.
const bundle = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      export { paintGarden } from "./src/renderer/src/features/home/gardenRenderer.ts";
      export { gardenAtlas } from "./src/renderer/src/features/home/gardenAtlas.ts";
    `
  },
  bundle: true, write: false, platform: "browser", format: "iife", globalName: "renderer",
  loader: { ".webp": "empty" }
});
const script = new Script(bundle.outputFiles[0].text + "\nrenderer;");
const bounds = x => ({ position: { x, y: 120 }, size: { width: 490, height: 310 } });

function animationClock() {
  let now = 0, id = 0;
  const frames = new Map(), timers = new Map();
  const api = {
    performance: { now: () => now },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
    setTimeout(fn, delay = 0) { timers.set(++id, { fn, at: now + delay }); return id; },
    clearTimeout(key) { timers.delete(key); }
  };
  function tick(ms = 0) {
    const end = now + ms;
    for (let count = 0; timers.size; count++) {
      const [key, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (timer.at > end) break;
      assert.ok(count < 1000, "timer loop without a frame");
      timers.delete(key);
      now = timer.at;
      timer.fn();
    }
    now = end;
    // Callbacks requested during a frame belong to the next tick.
    for (const [key, fn] of [...frames]) if (frames.delete(key)) fn(now);
  }
  return { api, tick, pending: () => frames.size + timers.size, queuedFrame: () => frames.values().next().value };
}

function target() {
  return Object.assign(new EventEmitter(), {
    addEventListener: EventEmitter.prototype.on, removeEventListener: EventEmitter.prototype.off
  });
}

function fakeGPU(canvas, fault, adapter) {
  const resources = new Set(), paints = [];
  let lost = false, light = 0, releases = 0;
  function lose() {
    lost = true;
    resources.clear();
    canvas.emit("webglcontextlost");
  }
  const gl = {
    NO_ERROR: 0,
    isContextLost: () => lost,
    getExtension: name => name === "WEBGL_debug_renderer_info"
      ? { UNMASKED_RENDERER_WEBGL: 999 } : { loseContext() { releases++; lose(); } },
    getParameter: key => key === 999 ? adapter : 8192,
    getProgramParameter: () => fault !== "link",
    getProgramInfoLog: () => "link failed",
    getUniformLocation: (_, name) => name,
    getError: () => fault === "upload" ? 1 : 0,
    get drawingBufferWidth() { return canvas.width; },
    get drawingBufferHeight() { return canvas.height; },
    uniform1i(name, value) { if (name === "light") light = value; },
    clear() { paints.push({ light, instances: 0 }); },
    bufferSubData(_target, _offset, data) { paints.at(-1).joint = Array.from(data.subarray(0, 8)); },
    drawArraysInstanced(_mode, _first, _size, count) {
      if (fault === "draw") throw Error("draw failed");
      paints.at(-1).instances = count;
    }
  };
  for (const name of ["Program", "Buffer", "Texture", "Shader"]) {
    gl["create" + name] = () => { const object = {}; resources.add(object); return object; };
    gl["delete" + name] = object => resources.delete(object);
  }
  // Shader compilation and driver state setters have no side effects here.
  const device = new Proxy(gl, { get: (target, key) => key in target ? target[key] : () => {} });
  canvas.getContext = kind => kind === "webgl2" && fault !== "missing" ? device : null;
  return { paints, lose, resources, releases: () => releases };
}

function fixture({ hidden = false, compact = false, fault, adapter, probe = false } = {}) {
  const clock = animationClock();
  const window = Object.assign(target(), clock.api, { devicePixelRatio: 1 });
  const canvas = Object.assign(target(), { dataset: {}, style: {} });
  if (probe) canvas.ownerDocument = { documentElement: { dataset: { gardenProbe: "true" } } };
  const gpu = fakeGPU(canvas, fault, adapter);
  const viewport = { clientWidth: 980, clientHeight: 680 };
  const observers = new Set(), watchers = new Set(), subscriptions = new Set();
  class ResizeObserver {
    constructor(fn) { this.fn = fn; }
    observe(target) { assert.equal(target, viewport); observers.add(this.fn); }
    disconnect() { observers.delete(this.fn); }
  }
  const { paintGarden, gardenAtlas } = script.runInNewContext({ ...clock.api, window, ResizeObserver });
  const vines = createVineLayout(bounds(-2000));
  vines.set("card", bounds(200));
  const subscribe = vines.subscribe;
  vines.subscribe = fn => {
    const stop = subscribe(fn);
    subscriptions.add(fn);
    return () => { subscriptions.delete(fn); stop(); };
  };
  let view = { x: 0, y: 0, zoom: 1 };
  const camera = {
    get: () => view,
    subscribe(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    set(next) { view = { ...view, ...next }; for (const fn of watchers) fn(); }
  };
  const image = { width: gardenAtlas.width, height: gardenAtlas.height };
  const garden = { vines, home: { width: 1200, height: 800 }, compact, level: 1 };
  let motion = { garden, hidden, moving: false, light: false };
  let binding, failures = 0, paintedOnFailure;
  function start() {
    binding = paintGarden(canvas, viewport, camera, motion, image, painted => { failures++; paintedOnFailure = painted; });
  }
  function listeners() {
    return [observers.size, watchers.size, subscriptions.size, window.listenerCount("resize"), canvas.listenerCount("webglcontextlost")];
  }
  function released() {
    assert.deepEqual(listeners(), [0, 0, 0, 0, 0]);
    assert.equal(clock.pending(), 0);
    assert.equal(gpu.resources.size, 0);
  }
  return {
    ...clock, ...gpu, canvas, window, camera, garden, vines, start, listeners, released,
    failures: () => failures, paintedOnFailure: () => paintedOnFailure, dispose: () => binding.dispose(),
    update(patch) { motion = { ...motion, ...patch }; binding.update(motion); },
    resize(width) { viewport.clientWidth = width; for (const fn of observers) fn(); }
  };
}

test("PF-08: growth uses one clock, publishes counters, then stops painting completely", () => {
  const p = fixture();
  p.start();
  assert.deepEqual(p.listeners(), [1, 1, 1, 1, 1]);
  p.tick();
  const data = p.canvas.dataset;
  assert.equal(data.stems, "11");
  assert.equal(data.growing, "11");
  for (let i = 0; i < 60; i++) {
    assert.equal(p.pending(), 1);
    p.tick(1000 / 60);
  }
  assert.ok(p.paints.length > 1 && p.paints.length <= 31, "at most 30 growth paints plus the initial frame");
  assert.ok(Number(data.paints) > 1);
  p.tick(8000);
  assert.equal(data.growing, "0");
  assert.equal(p.paints.at(-1).instances, 11);
  assert.equal(Number(data.paints), p.paints.length);
  assert.equal(p.pending(), 0);
  const count = p.paints.length;
  p.update({});
  p.tick(60_000);
  assert.equal(p.paints.length, count);
  p.vines.remove("card");
  p.tick();
  assert.equal(data.stems, "0");
  assert.equal(p.paints.at(-1).instances, 0);
  assert.equal(p.pending(), 0);
  p.dispose();
  p.released();
});

test("PF-04, PF-08: pan and hide freeze joint geometry, then resume at the same age", () => {
  const p = fixture();
  p.start();
  p.tick();
  p.tick(1800);
  const start = p.paints.at(-1);
  assert.ok(start.joint?.every(Number.isFinite));
  p.update({ moving: true });
  p.camera.set({ x: 30 });
  p.tick(30_000);
  assert.equal(p.paints.at(-1), start, "the compositor can reuse a nearby frame");
  assert.equal(p.pending(), 0);
  p.camera.set({ x: 320 });
  p.tick();
  assert.notDeepEqual(p.paints.at(-1).joint, start.joint, "re-centre after leaving the cached area");
  p.camera.set({ x: 0 });
  p.tick();
  assert.deepEqual(p.paints.at(-1).joint, start.joint);
  p.update({ moving: false });
  p.tick(1000);
  const resumed = p.paints.at(-1);
  assert.notDeepEqual(resumed.joint, start.joint);
  p.update({ hidden: true });
  p.vines.set("card", bounds(200));
  p.window.emit("resize");
  assert.equal(p.pending(), 0);
  p.tick(30_000);
  assert.equal(p.paints.at(-1), resumed);
  p.update({ hidden: false });
  p.tick();
  assert.deepEqual(p.paints.at(-1).joint, resumed.joint);
  p.tick(8000);
  assert.equal(p.pending(), 0);
  p.dispose();
  p.released();
});

test("PF-08: hidden and zero-size views wait, resize, camera, palette and density changes coalesce", () => {
  const p = fixture({ hidden: true, compact: true });
  p.start();
  assert.equal(p.pending(), 0);
  p.resize(0);
  p.update({ hidden: false });
  p.tick();
  assert.equal(p.paints.length, 0);
  assert.equal(p.pending(), 0);
  p.resize(800);
  p.resize(1000);
  p.camera.set({ x: 25 });
  p.update({ light: true, garden: { ...p.garden, level: 5 } });
  assert.equal(p.pending(), 1);
  p.tick();
  assert.equal(p.paints.length, 1);
  assert.equal(p.paints[0].light, 1);
  assert.equal(p.canvas.dataset.stems, "23");
  assert.equal(p.canvas.dataset.growing, "0");
  assert.equal(p.pending(), 0);
  const width = p.canvas.width;
  p.window.devicePixelRatio = 2;
  p.window.emit("resize");
  p.vines.set("other", bounds(750));
  p.tick();
  assert.equal(p.canvas.width, 2 * width);
  assert.equal(p.canvas.dataset.vines, "1");
  assert.equal(p.pending(), 0);
  p.dispose();
  p.released();
});

test("TH-13, PF-08: compact mode supersedes a pending growth frame and does not restart old plants", () => {
  const p = fixture();
  p.start();
  p.tick();
  p.tick(8);
  assert.equal(p.pending(), 1);
  p.update({ garden: { ...p.garden, compact: true } });
  p.tick(16);
  assert.equal(p.canvas.dataset.growing, "0");
  assert.equal(p.pending(), 0);
  const settled = p.paints.at(-1).joint;
  p.update({ garden: p.garden });
  p.tick(16);
  assert.deepEqual(p.paints.at(-1).joint, settled);
  assert.equal(p.pending(), 0);
  p.update({ garden: { ...p.garden, level: 5 } });
  p.tick(16);
  assert.equal(p.canvas.dataset.stems, "23");
  assert.equal(p.canvas.dataset.growing, "12", "only the newly added shoots should grow");
  assert.equal(p.pending(), 1);
  p.dispose();
  p.released();
});

test("PF-08: disposal cancels queued work, removes every listener and never triggers fallback", () => {
  const p = fixture();
  p.start();
  const late = p.queuedFrame();
  p.dispose();
  p.released();
  p.dispose();
  late?.(100);
  p.update({ light: true });
  p.camera.set({ zoom: .9 });
  p.window.emit("resize");
  p.vines.remove("card");
  p.lose();
  p.tick(10_000);
  assert.equal(p.paints.length, 0);
  assert.equal(p.releases(), 1);
  assert.equal(p.failures(), 0);
  p.released();
});

test("PF-08: losing the context while growing, hidden or settled triggers fallback exactly once", () => {
  for (const phase of ["growing", "hidden", "settled"]) {
    const p = fixture({ compact: phase === "settled" });
    p.start();
    p.tick();
    if (phase === "hidden") p.update({ hidden: true });
    const count = p.paints.length;
    p.lose();
    p.released();
    p.lose();
    p.update({ hidden: false });
    p.tick(10_000);
    p.dispose();
    assert.equal(p.paints.length, count);
    assert.equal(p.failures(), 1);
    assert.equal(p.paintedOnFailure(), true);
    p.released();
  }
});

test("PF-08: initialization errors leave no subscriptions and a draw failure releases the device", () => {
  for (const fault of ["missing", "link", "upload"]) {
    const p = fixture({ fault });
    assert.throws(p.start);
    p.released();
  }
  const p = fixture({ compact: true, fault: "draw" });
  p.start();
  p.tick();
  p.released();
  p.tick(10_000);
  assert.equal(p.failures(), 1);
  assert.equal(p.paintedOnFailure(), false);
  assert.equal(p.releases(), 1);
  p.released();
});

test("PF-08: a mature cache follows short camera jumps or a stopped pan with no additional draw", () => {
  const p = fixture({ compact: true });
  p.start();
  p.tick();
  p.camera.set({ x: 30 });
  p.tick();
  p.update({ moving: true });
  p.camera.set({ x: 110 });
  p.update({ moving: false });
  p.tick();
  assert.equal(p.paints.length, 1);
  assert.equal(p.pending(), 0);
  p.camera.set({ x: 420 });
  p.tick();
  assert.equal(p.paints.length, 2);
  p.update({ moving: true });
  p.camera.set({ zoom: 1.01 });
  p.tick();
  p.update({ moving: false });
  p.tick();
  assert.equal(p.paints.length, 3, "refine the cached view after zoom stops");
  assert.equal(p.pending(), 0);
  p.dispose();
  p.released();
});

test("PF-08: resizing Home replaces its layout without replacing the device or restarting growth", () => {
  const p = fixture();
  p.start();
  p.tick();
  p.tick(8000);
  const next = createVineLayout(bounds(-2000));
  next.set("card", bounds(200));
  p.update({ garden: { ...p.garden, vines: next } });
  p.tick();
  assert.equal(p.canvas.dataset.growing, "0");
  assert.equal(p.releases(), 0);
  p.vines.remove("card");
  assert.equal(p.pending(), 0);
  next.set("new", bounds(740));
  p.tick();
  assert.equal(p.canvas.dataset.vines, "1");
  assert.ok(Number(p.canvas.dataset.growing) > 0);
  p.dispose();
  next.remove("card");
  p.released();
});

test("PF-09: adapter categories are opt-in and contain no driver strings", () => {
  for (const [adapter, expected] of [["ANGLE Metal", "metal"], ["SwiftShader Metal", "swiftshader"],
    ["WebKit WebGL", "unknown"], [null, "unknown"], ["Any other device", "other"]]) {
    const p = fixture({ adapter, probe: true });
    p.start();
    assert.equal(p.canvas.dataset.backend, expected);
    p.dispose();
    p.released();
  }
  const normal = fixture({ adapter: "ANGLE Metal" });
  normal.start();
  assert.equal(normal.canvas.dataset.backend, undefined);
  normal.dispose();
});
