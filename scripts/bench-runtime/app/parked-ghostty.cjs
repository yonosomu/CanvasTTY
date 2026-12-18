// PF-06 only. Call after garden.cjs has closed every benchmark card.
// Run in the isolated benchmark process, never in the installed app.
const { app, ipcMain } = require("electron");
const { randomBytes } = require("node:crypto");
const { basename } = require("node:path");
const { realpathSync } = require("node:fs");

async function launch() {
  const api = window.canvasTTY.terminal;
  const launcher = document.querySelector(".launcher-button--terminal");
  if (document.hidden || !launcher || document.querySelector(".terminal-card") || (await api.list()).length) {
    throw Error("PF-06 needs an empty canvas and a paintable renderer in the hidden harness");
  }
  launcher.click();
  const end = performance.now() + 10000;
  while (performance.now() < end) {
    const rows = await api.list();
    if (rows.length === 1 && rows[0].provider === "terminal" && rows[0].exitCode === null) {
      const { id, cwd, startedAt } = rows[0];
      return { id, cwd, startedAt };
    }
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw Error("PF-06 test shell did not start");
}

// Two calls allow the main process to verify Ghostty's real parser acknowledgement
// BEFORE sending the return gesture. No synthetic acknowledgement or visibility change.
async function probe({ id, nonce, before }) {
  const api = window.canvasTTY.terminal;
  const viewport = document.querySelector(".workspace");
  const until = async (label, check) => {
    const end = performance.now() + 8000;
    while (performance.now() < end) {
      const result = await check();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw Error("PF-06 timed out waiting for " + label);
  };
  const card = await until("session card", () => document.querySelector('.terminal-card[data-session-id="' + CSS.escape(id) + '"]'));
  const canvas = await until("Ghostty canvas", () => card.querySelector(".ghostty-terminal__canvas"));
  const surface = card.querySelector(".terminal-card__surface");
  const renderer = () => canvas.parentElement?.dataset.renderer;
  const painted = () => {
    const rect = canvas.getBoundingClientRect();
    return !document.hidden && canvas.isConnected && /^ghostty-(webgpu|webgl2)$/.test(renderer())
      && surface.dataset.suspended === "false" && canvas.width > 100 && canvas.height > 100
      && rect.width > 100 && rect.height > 100 && rect.right > 0 && rect.left < innerWidth
      && rect.bottom > 0 && rect.top < innerHeight;
  };
  const parked = () => !document.hidden && canvas.isConnected && card.getBoundingClientRect().right < 0
    && surface.dataset.suspended === "true" && canvas.width === 0 && canvas.height === 0;
  const pan = deltaX => {
    const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 16, clientY: 72, deltaX });
    viewport.dispatchEvent(event);
    if (!event.defaultPrevented) throw Error("PF-06 wheel did not reach canvas navigation");
  };
  const emit = async phase => {
    // Split the literal: the shell's echoed command cannot contain the complete marker.
    const marker = nonce + phase;
    api.input(id, "printf '%s%s:%s\\n' '" + nonce + "' '" + phase + "' \"$$\"\r");
    return until("shell output " + phase, async () => {
      const { buffer, outputOffset } = await api.readBuffer(id);
      const match = new RegExp(marker + ":(\\d+)\\r?\\n").exec(buffer);
      if (match) return { pid: match[1], end: outputOffset - buffer.length + match.index + match[0].length };
    });
  };
  if (!before) {
    await document.fonts.ready;
    await until("initial backing store", painted);
    const start = await emit("start");
    const width = canvas.width, height = canvas.height, backend = renderer();
    const distance = Math.ceil(2 * innerWidth + card.getBoundingClientRect().width);
    canvas.dataset.pf06 = nonce;
    const at = performance.now();
    pan(distance);
    await until("off-screen backing store release", parked);
    const releaseMs = Math.round(performance.now() - at);
    // Exercise a TUI switching to the alternate screen while the backing store is gone.
    api.input(id, "printf '\\033[?1049h\\033[2J\\033[H'\r");
    const hidden = await emit("parked");
    if (!parked() || hidden.pid !== start.pid || hidden.end <= start.end) throw Error("PF-06 shell or parking changed during output");
    return { width, height, backend, distance, releaseMs, pid: start.pid, offset: hidden.end };
  }
  if (!parked() || canvas.dataset.pf06 !== nonce) throw Error("PF-06 canvas changed before return");
  const at = performance.now();
  pan(-before.distance);
  await until("same canvas with restored dimensions", () => painted() && canvas.width === before.width && canvas.height === before.height);
  const returnMs = Math.round(performance.now() - at);
  const after = await emit("return");
  if (after.pid !== before.pid || after.end <= before.offset) throw Error("PF-06 shell did not survive return");

  // Query the live Ghostty parser through the card search UI, not the main-process raw buffer.
  const search = async phase => {
    card.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "f", code: "KeyF", ctrlKey: true, shiftKey: true }));
    const input = await until("terminal search", () => card.querySelector(".terminal-card__search input"));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, nonce + phase);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await until("exactly one " + phase + " marker in Ghostty", () => card.querySelector(".terminal-card__search-count")?.textContent.endsWith("/1"));
    input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape", code: "Escape" }));
    await until("search closed", () => !card.querySelector(".terminal-card__search"));
  };
  await search("parked");
  api.input(id, "printf '\\033[?1049l'\r");
  if ((await emit("primary")).pid !== before.pid) throw Error("PF-06 shell changed on primary screen return");
  await search("start");
  card.querySelector(".terminal-card__action--fullscreen").click();
  await until("fullscreen terminal", () => card.classList.contains("terminal-card--fullscreen") && painted() && canvas.width > before.width);
  if ((await emit("full")).pid !== before.pid) throw Error("PF-06 shell changed in fullscreen");
  card.querySelector(".terminal-card__action--fullscreen").click();
  await until("fullscreen exit", () => !card.classList.contains("terminal-card--fullscreen") && painted()
    && canvas.width === before.width && canvas.height === before.height);
  if (!painted() || canvas.dataset.pf06 !== nonce || renderer() !== before.backend) throw Error("PF-06 surface did not survive");
  delete canvas.dataset.pf06;
  return { backend: renderer(), initial: [before.width, before.height], parked: [0, 0],
    restored: [canvas.width, canvas.height], releaseMs: before.releaseMs, returnMs,
    sameCanvas: true, sameShellPid: true, parsedWhileParked: true, ghosttySearchMatches: 1,
    alternateAndPrimary: true, cardFullscreen: true };
}

module.exports = async function qa({ win, js, report, wait }) {
  const env = process.env;
  const guard = () => {
    if (!globalThis.__benchHiddenShim || !env.BENCH_GARDEN || win.isVisible() || win.isFocused()
        || app.getPath("userData") !== env.BENCH_USERDATA || !basename(env.BENCH_USERDATA).startsWith("ctb-u-")
        || !basename(env.HOME).startsWith("ctb-home-") || !basename(env.BENCH_WORK).startsWith("ctb-w-")) {
      throw Error("PF-06 requires the original hidden, isolated garden benchmark");
    }
  };
  guard();
  const run = (fn, data) => js("(" + fn.toString() + ")(" + JSON.stringify(data) + ")");
  const { id, cwd, startedAt } = await run(launch, {});
  const nonce = "pf06" + randomBytes(6).toString("hex");
  let ack = -1;
  const parsed = (event, target, offset) => {
    if (event.sender === win.webContents && target === id && Number.isSafeInteger(offset)) ack = Math.max(ack, offset);
  };
  ipcMain.on("terminal:output-parsed", parsed);
  try {
    if (realpathSync(cwd) !== realpathSync(env.BENCH_WORK)) throw Error("PF-06 unexpected terminal working directory");
    const before = await run(probe, { id, nonce });
    const deadline = Date.now() + 5000;
    while (ack < before.offset && Date.now() < deadline) await wait(20);
    if (ack < before.offset) throw Error("PF-06 parked output was not acknowledged by the renderer");
    guard();
    const result = await run(probe, { id, nonce, before });
    const stillRunning = await js("window.canvasTTY.terminal.list().then(rows => rows.length === 1 && rows[0].id === " +
      JSON.stringify(id) + " && rows[0].startedAt === " + JSON.stringify(startedAt) + " && rows[0].exitCode === null)");
    if (!stillRunning) throw Error("PF-06 session changed");
    guard();
    report.pf06 = { ...result, sameSession: true };
  } finally {
    ipcMain.off("terminal:output-parsed", parsed);
    await js("window.canvasTTY.terminal.dispose(" + JSON.stringify(id) + ")");
  }
};
