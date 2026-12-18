import assert from "node:assert/strict";
import test from "node:test";
import { stickyNoteWheelAttributes } from "../src/renderer/src/features/notes/stickyNoteWheelAttributes.ts";
import { routeCanvasWheelEvent } from "../src/renderer/src/features/workspace/canvasWheelRouting.ts";
import { createGestureSettle } from "../src/renderer/src/features/workspace/gestureSettle.ts";

class TestElement {
  constructor(attributes = {}, parent = null) {
    this.attributes = attributes;
    this.parent = parent;
    this.dataset = Object.fromEntries(Object.entries(attributes)
      .filter(([name]) => name.startsWith("data-"))
      .map(([name, value]) => [name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), value]));
  }

  closest(selector) {
    const match = selector.match(/^\[([^=\]]+)(?:="([^"]+)")?\]$/);
    if (!match) throw new Error(`Unsupported test selector: ${selector}`);
    const [, name, expected] = match;
    for (let element = this; element; element = element.parent) {
      if (name in element.attributes && (expected === undefined || element.attributes[name] === expected)) {
        return element;
      }
    }
    return null;
  }
}

function dispatchWheel(target, applyCanvasWheel, deltas = {}, routing = {}) {
  let defaultPrevented = false;
  let propagationStopped = false;
  const event = {
    target,
    clientX: 40,
    clientY: 60,
    deltaX: 0,
    deltaY: 24,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    ...deltas,
    preventDefault() { defaultPrevented = true; },
    stopPropagation() { propagationStopped = true; }
  };
  const canvasClaimed = routeCanvasWheelEvent(event, {
    focusedWidgetId: null,
    captureMode: "off",
    wheelOverrideActive: false,
    navigationOverrideActive: false,
    canvasPanActive: false,
    getBounds: () => ({ width: 800, height: 600 }),
    ...routing,
    applyCanvasWheel
  });
  return { canvasClaimed, defaultPrevented, propagationStopped };
}

function installTestElement(t) {
  const prior = globalThis.Element;
  globalThis.Element = TestElement;
  t.after(() => {
    if (prior === undefined) delete globalThis.Element;
    else globalThis.Element = prior;
  });
}

function homeList(id, contents, height) {
  const slot = new TestElement({
    "data-canvas-widget-id": id,
    "data-canvas-widget-focusable": String(id === "home:core.sessions")
  });
  const list = new TestElement({
    "data-canvas-wheel-priority": "local",
    "data-canvas-wheel-list": contents
  }, slot);
  Object.assign(list, { clientHeight: 180, scrollHeight: height });
  return new TestElement({}, list);
}

test("empty or fitting Home lists pan the canvas even after widget focus", t => {
  installTestElement(t);
  for (const id of ["home:core.sessions", "home:core.limits"]) {
    for (const row of [homeList(id, "empty", 200), homeList(id, "vertical", 180)]) {
      const events = [];
      assert.deepEqual(dispatchWheel(row, event => events.push(event), {}, { focusedWidgetId: id }), {
        canvasClaimed: true, defaultPrevented: true, propagationStopped: true
      });
      assert.equal(events.length, 1);
    }
  }
});

test("overflowing Home lists keep vertical scroll, including at the boundary, and respect capture", t => {
  installTestElement(t);
  const events = [];
  const row = homeList("home:core.sessions", "vertical", 640);
  const wheel = (deltas, routing) => dispatchWheel(row, event => events.push(event), deltas, routing);
  row.parent.scrollTop = 460;
  for (const routing of [{}, { captureMode: "key" }, { focusedWidgetId: "home:core.sessions" }]) {
    assert.deepEqual(wheel({ deltaX: 2, deltaY: 28 }, routing), {
      canvasClaimed: false, defaultPrevented: false, propagationStopped: false
    });
  }
  assert.equal(events.length, 0);
  for (const routing of [{ captureMode: "always" }, { captureMode: "key", wheelOverrideActive: true }, { navigationOverrideActive: true }]) {
    assert.equal(wheel({}, routing).canvasClaimed, true);
  }
  assert.equal(wheel({ ctrlKey: true }).canvasClaimed, true);
  assert.equal(events.at(-1).ctrlKey, true);
  assert.equal(wheel({ metaKey: true }).canvasClaimed, true);
  assert.equal(events.at(-1).metaKey, true);
});

test("a horizontal pan continues vertically across Home lists until the gesture settles", t => {
  installTestElement(t);
  let settle;
  const pan = createGestureSettle(() => {}, 160, {
    set(callback) { settle = callback; return 1; },
    clear() { settle = undefined; }
  });
  const wheel = (target, deltas, focusedWidgetId = null) =>
    dispatchWheel(target, pan.mark, deltas, { canvasPanActive: pan.active, focusedWidgetId }).canvasClaimed;
  const sessions = homeList("home:core.sessions", "vertical", 480);
  const limits = homeList("home:core.limits", "vertical", 360);
  assert.equal(wheel(sessions, { deltaX: -36, deltaY: 1 }), true);
  assert.equal(wheel(limits, { deltaY: 17 }), true);
  assert.equal(wheel(sessions, { deltaY: -10 }, "home:core.sessions"), true);
  settle();
  assert.equal(wheel(limits, { deltaY: 20 }), false);
  assert.equal(wheel(new TestElement(), { deltaY: -20 }), true);
  assert.equal(wheel(sessions, { deltaY: -20 }), true);
  for (const id of ["terminal:1", "plugin-canvas:2", "home:plugin:3"]) {
    const widget = new TestElement({ "data-canvas-widget-id": id, "data-canvas-widget-focusable": "true" });
    assert.equal(wheel(widget, {}, id), false);
  }
  assert.equal(wheel(new TestElement({ "data-canvas-wheel-priority": "local" }, limits), {}), false);
  pan.end();
  assert.equal(wheel(sessions, { deltaY: -20 }), false);
});

test("sticky-note editor keeps its wheel while header and canvas background navigate", () => {
  const priorElement = globalThis.Element;
  globalThis.Element = TestElement;
  try {
    const attributes = stickyNoteWheelAttributes("note-1");
    const card = new TestElement(attributes.card);
    const editor = new TestElement(attributes.editor, card);
    const header = new TestElement({}, card);
    const background = new TestElement();
    const canvasEvents = [];
    const applyCanvasWheel = (input) => canvasEvents.push(input);

    assert.equal(card.dataset.canvasWidgetId, "note:note-1");
    assert.equal(card.dataset.canvasWidgetFocusable, undefined);
    assert.deepEqual(dispatchWheel(editor, applyCanvasWheel), {
      canvasClaimed: false,
      defaultPrevented: false,
      propagationStopped: false
    });
    assert.deepEqual(dispatchWheel(header, applyCanvasWheel), {
      canvasClaimed: true,
      defaultPrevented: true,
      propagationStopped: true
    });
    assert.deepEqual(dispatchWheel(background, applyCanvasWheel), {
      canvasClaimed: true,
      defaultPrevented: true,
      propagationStopped: true
    });
    assert.equal(canvasEvents.length, 2);
    assert.deepEqual(canvasEvents[0], {
      clientX: 40,
      clientY: 60,
      deltaX: 0,
      deltaY: 24,
      ctrlKey: false,
      metaKey: false
    });
  } finally {
    if (priorElement === undefined) delete globalThis.Element;
    else globalThis.Element = priorElement;
  }
});
