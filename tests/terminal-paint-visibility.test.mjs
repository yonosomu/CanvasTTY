import assert from "node:assert/strict";
import test from "node:test";
import { importWithFakeReact } from "./helpers/fake-react.mjs";
import { createTerminalDeliveryGate } from "../src/renderer/src/features/terminal/terminalOutput.ts";
import { OFFSCREEN_SUSPEND_DELAY_MS } from "../src/renderer/src/features/workspace/surfaceLifecycle.ts";

const { useTerminalVisibility, __render, __flush, __unmount } = await importWithFakeReact(
  "src/renderer/src/features/terminal/terminalVisibility.ts", "useTerminalVisibility"
);

function fixture(t) {
  const timers = new Map(), observers = [], delivery = [];
  const workspace = {};
  const card = { current: { closest: selector => selector === ".workspace" ? workspace : null } };
  const gate = createTerminalDeliveryGate({ setVisible: (_, live) => delivery.push(live) }, "test");
  let next = 0;
  globalThis.window = {
    setTimeout(callback, delay) {
      assert.equal(delay, OFFSCREEN_SUSPEND_DELAY_MS);
      timers.set(++next, callback);
      return next;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  globalThis.document = { visibilityState: "visible" };
  globalThis.IntersectionObserver = class {
    constructor(callback, options) {
      assert.equal(options.root, workspace);
      assert.equal(options.rootMargin, "25%");
      this.report = (...values) => callback(values.map(isIntersecting => ({ isIntersecting })));
      observers.push(this);
    }
    observe(element) { assert.equal(element, card.current); }
    disconnect() { this.closed = true; }
  };
  t.after(() => {
    __unmount();
    gate.dispose();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IntersectionObserver;
  });
  const render = (overrides = {}) => {
    __flush();
    const result = __render(props => useTerminalVisibility(card, props),
      { summary: false, hidden: false, focused: true, fullscreen: false, ...overrides });
    gate.set(result.delivery);
    return result;
  };
  const settle = () => {
    for (const [id, callback] of [...timers]) if (timers.delete(id)) callback();
  };
  return { render, delivery, observers, timers, settle };
}

test("a brief pan never parks a terminal, a long one stops only paint and returning wakes it immediately", t => {
  const { render, timers, observers, delivery, settle } = fixture(t);
  assert.deepEqual(render(), { delivery: "active", paint: "active", parked: false });
  const [observer] = observers;
  observer.report(false);
  assert.equal(timers.size, 1);
  observer.report(false, true);
  assert.equal(timers.size, 0);
  settle();
  assert.equal(render().parked, false);
  observer.report(true, false);
  settle();
  assert.deepEqual(render(), { delivery: "active", paint: "suspended", parked: true });
  assert.equal(render({ focused: false }).delivery, "visible");
  observer.report(true);
  assert.equal(render().paint, "active");
  assert.deepEqual(delivery, [true]);
  assert.equal(observers.length, 1);
  observer.report(false);
  __unmount();
  assert.equal(observer.closed, true);
  observer.report(false);
  assert.equal(timers.size, 0);
});

test("fullscreen ignores stale canvas intersections and minimizing does not toggle the output stream", t => {
  const { render, observers, delivery, settle, timers } = fixture(t);
  render();
  observers[0].report(false);
  settle();
  assert.equal(render().paint, "suspended");
  assert.equal(render({ fullscreen: true }).paint, "active");
  assert.equal(observers[0].closed, true);
  observers[0].report(false);
  assert.equal(timers.size, 0);
  document.visibilityState = "hidden";
  assert.equal(render({ fullscreen: true }).paint, "suspended");
  document.visibilityState = "visible";
  assert.equal(render().paint, "active");
  assert.equal(observers.length, 2);
  assert.deepEqual(delivery, [true]);
  observers[1].report(false);
  settle();
  assert.equal(render({ summary: true }).delivery, "suspended");
  assert.equal(render({ hidden: true }).delivery, "suspended");
  assert.equal(render().paint, "suspended");
  assert.deepEqual(delivery, [true, false, true], "leaving HOME editing resumes parsing before the card is on screen");
});
