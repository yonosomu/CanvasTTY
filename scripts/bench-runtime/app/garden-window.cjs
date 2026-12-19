// Opt-in visible benchmark. Verify the harness-created profile before importing
// the app, which consumes CANVASTTY_USER_DATA_DIR and can migrate settings.
const { readFileSync, realpathSync } = require("node:fs");
const { basename, isAbsolute, join } = require("node:path");

function assertVisibleGarden(env) {
  if (env.BENCH_VISIBLE !== "1" || !["on", "off"].includes(env.BENCH_GARDEN)
      || !["0", "1"].includes(env.BENCH_GARDEN_DOM) || !["0", "1"].includes(env.BENCH_CHECK_WIND)
      || (env.BENCH_GARDEN === "off" && (env.BENCH_GARDEN_DOM === "1" || env.BENCH_CHECK_WIND === "1"))
      || !/^(?:[1-9]|[1-4]\d|50)$/.test(env.BENCH_TERMINALS) || !/^(?:[1-9]|10)$/.test(env.BENCH_CYCLES)
      || env.BENCH_PAN_ONLY !== "0" || env.BENCH_CHECK_PARKED !== "0"
      || env.CANVASTTY_USER_DATA_DIR !== env.BENCH_USERDATA || !isAbsolute(env.TMPDIR)) {
    throw Error("visible window requires an isolated garden trial");
  }
  const tmp = realpathSync(env.TMPDIR);
  for (const [dir, prefix] of [[env.HOME, "home"], [env.BENCH_USERDATA, "u"], [env.BENCH_WORK, "w"]]) {
    if (!isAbsolute(dir) || !new RegExp("^ctb-" + prefix + "-[a-zA-Z0-9]{6}$").test(basename(dir))
        || realpathSync(dir) !== join(tmp, basename(dir))) {
      throw Error("visible window requires three temporary benchmark directories");
    }
  }
  const settings = JSON.parse(readFileSync(join(env.BENCH_USERDATA, "settings.json"), "utf8"));
  if (settings.sessionRestoreMode !== "off" || settings.lastDirectory !== env.BENCH_WORK
      || settings.appSkin !== "red-garden" || settings.redGardenFlowers !== (env.BENCH_GARDEN === "on")
      || settings.redGardenRenderer !== (env.BENCH_GARDEN_DOM === "1" ? "dom" : "auto")) {
    throw Error("visible garden profile does not match the trial");
  }
}

// The app's show, showInactive and focus methods remain no-ops. Only expose
// the verified main window and stop if it receives real input.
function showGarden(win, profile, report) {
  if (!globalThis.__benchHiddenShim || !globalThis.__benchVisibleGarden || profile !== process.env.BENCH_USERDATA
      || win.isVisible() || win.isFocused() || win.isFocusable() || !win.webContents.getBackgroundThrottling()) {
    throw Error("cannot show an unverified garden window");
  }
  const { screen, BrowserWindow } = require("electron");
  const area = screen.getPrimaryDisplay().workArea;
  win.setContentSize(980, 680);
  const [width, height] = win.getSize();
  const margin = Math.min(12, area.width - width, area.height - height);
  if (margin < 0) throw Error("not enough desktop space for the visible garden trial");
  win.setPosition(area.x + area.width - width - margin, area.y + margin);
  // The active macOS Space may belong to a full-screen application. A
  // floating window on the desktop Space is then completely occluded. The
  // harness has already hidden its Dock icon, so avoid another type change.
  if (process.platform === "darwin") {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  }
  // showInactive alone may leave the trial under the active app. On macOS
  // full occlusion hides the page and the canvas drops its pending wheel step.
  // Only this non-focusable test window floats, below the menu bar and Dock.
  win.setAlwaysOnTop(true, "floating");
  // Never send a physical click to a different application underneath.
  // The programmed clicks and wheel dispatches occur entirely inside the page.
  win.setIgnoreMouseEvents(false);
  let interrupt;
  const interrupted = new Promise((_, reject) => { interrupt = reject; });
  const start = Date.now();
  report.windowEvents = [];
  let stopped = false;
  const record = event => {
    if (report.done || stopped) return;
    report.windowEvents.push({ event, elapsedMs: Date.now() - start, visible: !win.isDestroyed() && win.isVisible() });
    if (event === "show") return;
    stopped = true;
    interrupt(Error("visible window received " + event));
    if (!win.isDestroyed() && win.isVisible()) win.hide();
  };
  win.webContents.on("before-mouse-event", (event, mouse) => {
    event.preventDefault();
    if (mouse.type === "mouseDown" || mouse.type === "mouseWheel") record(mouse.type);
  });
  for (const event of ["show", "focus", "minimize", "hide", "close", "closed"]) {
    win.on(event, () => record(event));
  }
  BrowserWindow.prototype.showInactive.call(win);
  const [w, h] = win.getContentSize();
  if (!win.isVisible() || win.isFocused() || win.isFocusable() || !win.isAlwaysOnTop() || w !== 980 || h !== 680) {
    interrupt(Error("expected a visible unfocused floating 980 × 680 garden window"));
  }
  return interrupted;
}

// macOS also signals full occlusion here. A resumed page must not turn a
// suspended sample back into a valid run. Losing keyboard focus is expected.
function watchVisibility() {
  const initial = [innerWidth, innerHeight, devicePixelRatio];
  window.__benchVisible = !document.hidden;
  for (const type of ["dragenter", "dragover", "drop"]) {
    window.addEventListener(type, event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
      window.__benchVisible = false;
    }, true);
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) window.__benchVisible = false; });
  window.addEventListener("resize", () => {
    if (initial[0] !== innerWidth || initial[1] !== innerHeight || initial[2] !== devicePixelRatio) window.__benchVisible = false;
  });
  return window.__benchVisible;
}

module.exports = { assertVisibleGarden, showGarden, watchVisibility };
