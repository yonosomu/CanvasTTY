import assert from "node:assert/strict";
import test from "node:test";
import { importWithFakeReact } from "./helpers/fake-react.mjs";
import { BrowserCanvasWheelSequence, BROWSER_CANVAS_WHEEL_IDLE_MS } from "../src/main/services/browser/BrowserCanvasFreeze.ts";

async function fixture(t, zoom) {
  const previous = { window: globalThis.window, requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame };
  const frames = new Map(), timers = new Map();
  const armed = [];
  let id = 0, reads = 0, relay;
  const window = Object.assign(new EventTarget(), {
    document: Object.assign(new EventTarget(), { visibilityState: "visible" }),
    setTimeout: callback => { timers.set(++id, callback); return id; },
    clearTimeout: handle => timers.delete(handle),
    canvasTTY: {
      canvasNavigation: { armOwnerWheelSequence(x, y) { armed.push({ x, y }); }, setPointerBindingState() {}, onOverrideState: () => () => {} },
      browser: { onCanvasWheel(listener) { relay = listener; return () => { relay = undefined; }; } }
    }
  });
  Object.assign(globalThis, { window,
    requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: handle => frames.delete(handle) });
  const hook = await importWithFakeReact("src/renderer/src/features/workspace/useCanvasWheelNavigation.ts", "useCanvasWheelNavigation");
  const cameraRef = { current: { x: -123.45, y: 67.89, zoom } };
  const commits = [];
  const viewport = Object.assign(new EventTarget(), {
    classList: { toggle() {} },
    getBoundingClientRect() { reads++; return {left:0,top:0,width:1000,height:800}; }
  });
  const settings = {useScrollWheelToZoom:true,zoomSensitivity:"normal",invertCanvasWheel:false,canvasWheelCaptureMode:"off"};
  const options = {
    viewport: {current: viewport}, cameraRef, widgetFocusRef: {current: {id: null}},
    settings,
    commitCamera(next) { commits.push(next); cameraRef.current = next; }
  };
  const render = browserWheelVisible => hook.__render(hook.useCanvasWheelNavigation, { ...options, browserWheelVisible });
  const controller = render(false);
  t.after(() => { hook.__unmount(); Object.assign(globalThis, previous); });
  return { controller, cameraRef, commits, timers, settings, armed, render, relay: event => relay(event),
    pending: hook.__pending, reads: () => reads, window, unmount: hook.__unmount,
    frame() { const callbacks = [...frames.values()]; frames.clear(); for (const callback of callbacks) callback(); } };
}

function wheel(h, deltaY, clientX = 501, clientY = 399) {
  h.controller.applyCanvasWheel({clientX,clientY,deltaX:0,deltaY,ctrlKey:false,metaKey:false});
}

test("PF-02: blur drops an unpainted pan, settles both gestures and accepts a fresh pan", async t => {
  const h = await fixture(t, 0.8);
  h.settings.useScrollWheelToZoom = false;
  h.controller.zoomBy(1.22);
  const before = h.cameraRef.current;
  wheel(h, 30);
  h.window.dispatchEvent(new Event("blur"));
  h.frame();
  assert.equal(h.cameraRef.current, before);
  assert.equal(h.timers.size, 0);
  wheel(h, 4);
  h.frame();
  assert.equal(h.cameraRef.current.y, before.y - 4);
});

test("PF-02: hiding the owner discards a pending pinch and late native input before Dock restore", async t => {
  const h = await fixture(t, 0.8);
  h.render(true);
  const { document } = h.window;
  const pinch = { tabId: "tab", clientX: 35, clientY: 28, deltaX: 0, deltaY: 8, ctrlKey: true, metaKey: false };
  h.relay(pinch);
  document.visibilityState = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  h.relay(pinch);
  wheel(h, 6);
  assert.equal(h.armed.length, 0, "hidden owner cannot restart native ownership");
  document.visibilityState = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  h.frame();
  assert.equal(h.commits.length, 0);
  h.relay(pinch);
  h.frame();
  assert.equal(h.commits.length, 1);
  h.relay(pinch);
  h.unmount();
  h.frame();
  assert.equal(h.commits.length, 1);
  assert.equal(h.timers.size, 0);
});

test("PF-02: no browser round trips for pan, inertia or pinch on a local canvas", async t => {
  const h = await fixture(t, 0.8);
  h.settings.useScrollWheelToZoom = false;
  const before = h.cameraRef.current;
  for (let i = 0; i < 240; i++) wheel(h, i < 180 ? 2 : -1);
  h.frame();
  assert.equal(h.commits.length, 1);
  assert.equal(h.cameraRef.current.y, before.y - 300);
  h.controller.applyCanvasWheel({ clientX: 100, clientY: 165, deltaX: 0, deltaY: -10, ctrlKey: true, metaKey: false });
  h.frame();
  assert.ok(h.cameraRef.current.zoom > before.zoom);
  assert.equal(h.armed.length, 0);
});

test("PF-02: the first visible step arms synchronously and the final momentum step extends ownership", async t => {
  const h = await fixture(t, 1);
  h.settings.useScrollWheelToZoom = false;
  wheel(h, 3);
  h.render(true);
  const sequence = new BrowserCanvasWheelSequence();
  let now = 0;
  for (let i = 0; i < 8; i++) {
    const x = i === 0 ? 280 : 300;
    wheel(h, 2, x, 110);
    assert.equal(h.armed.length, i + 1, "the current event is armed before the animation frame");
    assert.deepEqual(h.armed[i], { x, y: 110 });
    sequence.begin(h.armed[i], now);
    assert.equal(sequence.shouldFreeze({ x: 303, y: 100, width: 200, height: 100 }), i > 0);
    h.frame();
    assert.equal(sequence.expired(now + BROWSER_CANVAS_WHEEL_IDLE_MS - 1), false);
    now += 90;
  }
  assert.equal(sequence.expired(now - 90 + BROWSER_CANVAS_WHEEL_IDLE_MS), true);
  h.render(false);
  wheel(h, -12);
  assert.equal(h.armed.length, 8);
  h.render(true);
  h.controller.applyCanvasWheel({ clientX: 102, clientY: 204, deltaX: 0, deltaY: -5, ctrlKey: false, metaKey: true });
  assert.equal(h.armed.length, 9);
  assert.deepEqual(h.armed.at(-1), { x: 102, y: 204 });
});

test("PF-02: a wheel already armed by the native page or relay moves the camera only once", async t => {
  const h = await fixture(t, 0.8);
  h.settings.useScrollWheelToZoom = false;
  h.render(true);
  const before = h.cameraRef.current;
  const event = { tabId: "tab", clientX: 42, clientY: 80, deltaX: 6, deltaY: 8, ctrlKey: false, metaKey: false };
  h.relay(event);
  h.frame();
  assert.deepEqual(h.cameraRef.current, { x: before.x - 6, y: before.y - 8, zoom: before.zoom });
  h.relay({ ...event, ctrlKey: true });
  h.frame();
  assert.ok(h.cameraRef.current.zoom < before.zoom);
  assert.equal(h.commits.length, 2);
  assert.equal(h.armed.length, 0);
});

for (const [name, zoom, factor, deltaY] of [["minimum",0.2,0.82,100],["maximum",1.35,1.22,-100]]) {
  test(`40 button presses at the ${name} zoom do not move or re-rasterize the scene`, async t => {
    const h = await fixture(t, zoom);
    const before = h.cameraRef.current;
    for (let i=0;i<40;i++) h.controller.zoomBy(factor);
    assert.equal(h.cameraRef.current, before);
    assert.equal(h.commits.length, 0);
    assert.equal(h.reads(), 0);
    assert.equal(h.timers.size, 0);
    assert.equal(h.pending(), 0, "no zoom-gesture state change");
  });
  test(`40 wheel events at the ${name} zoom do not move or re-rasterize the scene`, async t => {
    const h = await fixture(t, zoom);
    for(let i=0;i<40;i++) h.controller.applyCanvasWheel({clientX:501,clientY:399,deltaX:0,deltaY,ctrlKey:false,metaKey:false});
    h.frame();
    assert.equal(h.commits.length, 0);
    assert.equal(h.reads(), 0);
    assert.equal(h.timers.size, 0);
    assert.equal(h.pending(), 0, "no zoom-gesture state change");
  });
}

test("zoom still moves normally and keeps the centre anchored below a limit", async t => {
  const h = await fixture(t, 0.92);
  const before = h.cameraRef.current;
  h.controller.zoomBy(1.22);
  assert.equal(h.commits.length, 1);
  const after = h.cameraRef.current;
  assert.equal(after.zoom, before.zoom*1.22);
  assert.ok(Math.abs((500-before.x)/before.zoom-(500-after.x)/after.zoom)<1e-9);
  assert.ok(Math.abs((400-before.y)/before.zoom-(400-after.y)/after.zoom)<1e-9);
});

for (const [name, zoom, deltaY] of [["minimum",0.2,100],["maximum",1.35,-100]]) {
  test(`reversing the ordinary wheel at the ${name} responds in the same frame after 40 redundant ticks`, async t => {
    const h = await fixture(t, zoom);
    const before = h.cameraRef.current;
    for (let i=0;i<40;i++) wheel(h, deltaY);
    wheel(h, -deltaY);
    assert.equal(h.commits.length, 0, "nothing is painted before the frame");
    h.frame();
    const after = h.cameraRef.current;
    assert.equal(h.commits.length, 1);
    assert.ok(Math.abs(after.zoom - zoom*Math.exp(deltaY*0.0012))<1e-12);
    assert.ok(Math.abs((501-before.x)/before.zoom-(501-after.x)/after.zoom)<1e-9);
    assert.ok(Math.abs((399-before.y)/before.zoom-(399-after.y)/after.zoom)<1e-9);
    assert.equal(h.reads(), 1);
  });
}

test("ordinary wheel events with moving anchors produce the same camera batched or painted separately", async t => {
  const h = await fixture(t, 0.9);
  const before = h.cameraRef.current;
  const events = [[70,200,300],[20,700,200],[-30,350,600]];
  for (const event of events) { wheel(h, ...event); h.frame(); }
  const expected = h.cameraRef.current;
  h.cameraRef.current = before;
  h.commits.length = 0;
  const reads = h.reads();
  for (const event of events) wheel(h, ...event);
  assert.equal(h.commits.length, 0);
  h.frame();
  assert.equal(h.commits.length, 1);
  for (const key of ["x","y","zoom"]) assert.ok(Math.abs(h.cameraRef.current[key]-expected[key])<1e-9, key);
  assert.equal(h.reads()-reads, 1, "the whole burst measures the viewport only once");
});

test("a zoom button flushes preceding ordinary wheel input before applying its own step", async t => {
  const h = await fixture(t, 0.8);
  wheel(h, 100);
  h.controller.zoomBy(1.22);
  assert.ok(Math.abs(h.cameraRef.current.zoom-0.8*Math.exp(-0.12)*1.22)<1e-12);
  assert.equal(h.commits.length, 2);
  h.frame();
  assert.equal(h.commits.length, 2, "the flushed wheel cannot overwrite the button later");
});

test("switching to wheel panning commits preceding zoom input in order", async t => {
  const h = await fixture(t, 0.8);
  wheel(h, 100);
  h.settings.useScrollWheelToZoom = false;
  h.controller.applyCanvasWheel({clientX:501,clientY:399,deltaX:15,deltaY:20,ctrlKey:false,metaKey:false});
  assert.equal(h.commits.length, 1);
  const zoomed = h.cameraRef.current;
  h.frame();
  assert.deepEqual(h.cameraRef.current, {...zoomed,x:zoomed.x-15,y:zoomed.y-20});
});

test("a pending wheel frame cannot overwrite a newer direct camera navigation", async t => {
  const h = await fixture(t, 0.8);
  wheel(h, 100);
  const direct = {x:900,y:-600,zoom:1};
  h.cameraRef.current = direct;
  h.frame();
  assert.equal(h.cameraRef.current, direct);
  assert.equal(h.commits.length, 0);
});
