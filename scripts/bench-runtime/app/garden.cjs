// PF-02–PF-09. Runs only in the isolated benchmark app. The programmed
// gesture exercises the renderer wheel path, not physical trackpad hardware.
const { ipcMain } = require("electron");
const { gardenState, stationaryFrames, checkGarden } = require("./garden-probe.cjs");
const quantile = (values, fraction) => values.slice().sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
const round = value => Math.round(value * 100) / 100;
function frameStats(intervals) {
  if (!intervals.length) throw Error("no frame intervals");
  return {
    frames: intervals.length, intervalP95Ms: round(quantile(intervals, .95)),
    over25Ms: intervals.filter(dt => dt > 25).length, maxMs: round(Math.max(...intervals))
  };
}

// These functions execute in the renderer. The launcher exercises the real
// placement, PTY, settings and camera path (direct IPC creation bypasses it).
async function launch(count) {
  const button = document.querySelector(".launcher-button--terminal");
  const scene = document.querySelector(".workspace__scene");
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const times = [];
  const known = new Set();
  if (!button || !scene || document.querySelector(".terminal-card")) throw Error("expected an empty canvas with a terminal launcher");
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    button.click();
    for (;;) {
      await frame();
      if (performance.now() - start > 10000) throw Error("terminal did not appear at camera focus");
      const cards = document.querySelectorAll(".terminal-card");
      if (cards.length !== i + 1) continue;
      const card = Array.from(cards).find(el => !known.has(el.dataset.sessionId));
      if (!card) throw Error("missing new session");
      const rect = card.getBoundingClientRect();
      const dx = (rect.left + rect.right - innerWidth) / 2;
      const dy = (rect.top + rect.bottom - innerHeight) / 2;
      if (!rect.width || !rect.height || Math.abs(dx) > 80 || Math.abs(dy) > 80) continue;
      known.add(card.dataset.sessionId);
      times.push(performance.now() - start);
      break;
    }
  }
  return times;
}

async function wheel(frames) {
  const viewport = document.querySelector(".workspace");
  const scene = document.querySelector(".workspace__scene");
  const intervals = [], costs = [];
  const turns = [];
  let previous;
  const commits = window.__benchRenderCounts.commits;
  for (let i = 0; i <= frames; i++) {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const at = performance.now();
    if (previous !== undefined) intervals.push(at - previous);
    previous = at;
    if (i % 30 === 0) turns.push(new DOMMatrixReadOnly(getComputedStyle(scene).transform));
    if (i === frames) break;
    const direction = Math.floor(i / 30) % 2 ? -1 : 1;
    const input = new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 16, clientY: 72,
      deltaX: direction * 11, deltaY: direction * 4, deltaMode: 0 });
    const dispatch = performance.now();
    viewport.dispatchEvent(input);
    costs.push(performance.now() - dispatch);
    if (!input.defaultPrevented) throw Error("wheel was not claimed by the canvas");
  }
  for (let i = 1; i < turns.length; i++) {
    const dx = turns[i].e - turns[0].e, dy = turns[i].f - turns[0].f;
    if (turns[i].a !== turns[0].a || Math.abs(dx + 330 * (i % 2)) > 1 || Math.abs(dy + 120 * (i % 2)) > 1) {
      throw Error("wheel camera failed to follow a change of direction at step " + i * 30 +
        ": dx=" + dx + " dy=" + dy + " zoom=" + turns[i].a + " initial=" + turns[0].a +
        " visibility=" + document.visibilityState + " continuouslyVisible=" + window.__benchVisible);
    }
  }
  return { intervals, costs, commits: window.__benchRenderCounts.commits - commits };
}

module.exports = async function garden({ js, report, sample, wait, terminals, times, resources }) {
  const on = process.env.BENCH_GARDEN === "on";
  const dom = process.env.BENCH_GARDEN_DOM === "1";
  const run = (fn, value) => js("(" + fn.toString() + ")(" + JSON.stringify(value) + ")");
  let ownerMessages = 0;
  const count = () => { ownerMessages++; };
  ipcMain.on("canvas-navigation:owner-wheel", count);
  const measure = async () => {
    ownerMessages = 0;
    const before = await times();
    let result;
    const load = await sample(0, async () => { result = await run(wheel, 120); });
    const after = await times();
    const { intervals, costs, commits } = result;
    return {
      ...frameStats(intervals),
      dispatchP95Ms: round(quantile(costs, .95)), ownerMessages, commits,
      taskMsPerFrame: round((after.task - before.task) / intervals.length),
      cpu: load.cpu, rssMb: load.rssMb
    };
  };
  await wait(2000);
  if (!await js('!!document.querySelector(".app[data-app-skin=red-garden] .garden-compass")')) throw Error("Red Garden not mounted");
  report.viewport = await js("({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches})");
  if (on && report.viewport.reduced) throw Error("growth trial requires motion enabled");
  report.cycles = [];
  const home = await sample(5);
  const repeated = Number(process.env.BENCH_CYCLES) > 1;
  if (repeated) home.resources = await resources();
  let rest;
  if (process.env.BENCH_CHECK_WIND === "1") {
    const wind = () => js('document.querySelector(".garden-petals i")?.getAnimations()[0]?.playState');
    if (await wind() !== "running") throw Error("Home wind did not start");
    await wait(16000);
    if (await wind() !== "paused") throw Error("Home wind did not settle");
    rest = await sample(10);
    await js('window.dispatchEvent(new PointerEvent("pointermove", {clientX: 120, clientY: 40}))');
    await wait(750);
    if (await wind() !== "running") throw Error("Home wind did not resume");
  }
  try {
    for (let cycle = 0; cycle < Number(process.env.BENCH_CYCLES); cycle++) {
      const ms = await run(launch, terminals);
      const scenes = { home, rest, launch: { cards: ms.length, firstMs: round(ms[0]), medianMs: round(quantile(ms, .5)),
        p95Ms: round(quantile(ms, .95)), maxMs: round(Math.max(...ms)) } };
      // IntersectionObserver runs after the first focused frame. Keep the
      // two-frame grace period outside the measured launch time on both builds.
      await js("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
      Object.assign(scenes.launch, await run(gardenState, "launch"));
      // The WebGL layer may still be loading sprites. Keep both builds on
      // the same two-frame deadline, then verify the actual settled layer.
      if (!on && scenes.launch.renderer !== "off") throw Error("flowers enabled in control");
      scenes.growing = await measure();
      await wait(350);
      const before = await run(gardenState, "growth");
      let intervals;
      const growth = await sample(3, async () => { intervals = await run(stationaryFrames, 3000); });
      const after = await run(gardenState, "growth");
      scenes.growthAtRest = { ...growth, ...frameStats(intervals), before, after, paints: after.paints - before.paints };
      await wait(4650);
      const mature = await run(gardenState, "mature");
      checkGarden({ on, dom, before, after, mature });
      scenes.mature = await measure();
      await wait(350);
      Object.assign(scenes.mature, await run(gardenState, "mature"));
      checkGarden({ on, dom, before, after, mature: scenes.mature });
      if (scenes.mature.paints < mature.paints) throw Error("garden paint counter reset during movement");
      scenes.idle = await sample(5);
      const settled = await run(gardenState, "mature");
      if (settled.renderer !== mature.renderer || settled.backend !== mature.backend || settled.paints !== scenes.mature.paints || settled.growing) {
        throw Error("garden renderer changed or painted while idle");
      }
      const first = report.cycles[0]?.mature;
      if (first && (first.renderer !== settled.renderer || first.backend !== settled.backend)) throw Error("renderer changed between cycles");
      if (repeated) scenes.idle.resources = await resources();
      const closed = await js("(async () => { const api = window.canvasTTY.terminal; const sessions = await api.list(); await Promise.all(sessions.map(s => api.dispose(s.id))); return sessions.length; })()");
      if (closed !== terminals) throw Error("unexpected session count before closing");
      await wait(1800);
      scenes.closed = await sample(1);
      if (repeated) scenes.closed.resources = await resources();
      const remaining = await js('window.canvasTTY.terminal.list().then(rows => rows.length + document.querySelectorAll(".terminal-card,.garden-sprout,.garden-vine,canvas.garden-canvas").length)');
      if (remaining !== 0) throw Error("sessions or garden nodes retained after closing");
      report.cycles.push(scenes);
      report.scenarios = scenes;
    }
  } finally {
    ipcMain.off("canvas-navigation:owner-wheel", count);
  }
};
