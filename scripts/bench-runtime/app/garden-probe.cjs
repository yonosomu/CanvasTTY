// These two functions run in the page. Read growth markers only at the
// boundaries of each phase. Never read back a disposable WebGL framebuffer.
function gardenState(phase) {
  const stems = [...document.querySelectorAll(".garden-sprout i")];
  const links = [...document.querySelectorAll(".garden-vine svg")];
  const vines = links.length;
  const surfaces = document.querySelectorAll("canvas.garden-canvas");
  const canvas = surfaces[0];
  if (surfaces.length > 1) throw Error("multiple garden canvases");
  const visible = el => {
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0
      && r.top < innerHeight && style.visibility === "visible" && Number(style.opacity) > 0;
  };
  if (canvas && canvas.dataset.paints !== undefined) {
    if (stems.length || vines) throw Error("simultaneous canvas and DOM garden renderers");
    const count = key => {
      const value = canvas.dataset[key];
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw Error("bad garden counter " + key);
      return Number(value);
    };
    // The device or its worker publishes a category on the owning canvas.
    // Do not open a second context or forward arbitrary DOM strings.
    const category = canvas.dataset.backend?.toLowerCase();
    const backend = ["metal", "swiftshader", "other"].includes(category) ? category : "unknown";
    const state = { renderer: "webgl2", backend, stems: count("stems"), growing: count("growing"),
      vines: count("vines"), paints: count("paints"), leaves: 0 };
    if (state.growing > state.stems + state.vines) throw Error("inconsistent growth counters");
    if (!canvas.width || !canvas.height || !visible(canvas) || !state.paints || !state.stems) {
      throw Error("garden canvas has no visible rendered stems");
    }
    return state;
  }
  if (!stems.length) {
    if (vines) throw Error("garden vines without stems");
    return { renderer: canvas ? "pending" : "off", stems: 0, growing: 0, vines: 0, paints: 0, leaves: 0 };
  }
  // B has no renderer setting or WebGL markers. At launch the stems can
  // still be delayed. Later count actual running animations, including buds.
  // Both renderers count each growing stem or inter-window vine once.
  const active = el => phase === "launch" ? !el.dataset.grown
    : el.getAnimations({ subtree: true }).some(a => a.playState === "running");
  const growing = stems.filter(active).length + links.filter(svg => active(svg.closest(".garden-vine"))).length;
  if (phase === "mature" && !stems.some(visible)) throw Error("no mature rose in viewport");
  return { renderer: "dom", stems: stems.length, growing, vines, paints: 0,
    leaves: document.querySelectorAll(".garden-sprout i b").length };
}

function stationaryFrames(ms) {
  return new Promise(resolve => {
    const intervals = [];
    let previous, id;
    const tick = () => {
      const at = performance.now();
      if (previous !== undefined) intervals.push(at - previous);
      previous = at;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    setTimeout(() => { cancelAnimationFrame(id); resolve(intervals); }, ms);
  });
}

function checkGarden({ on, dom, before, after, mature }) {
  const renderer = on ? dom ? "dom" : before.renderer : "off";
  if (on && !["webgl2", "dom"].includes(renderer)) throw Error("no active garden renderer");
  if ([before, after, mature].some(s => s.renderer !== renderer)) throw Error("garden renderer changed or does not match the trial");
  if (mature.growing) throw Error("garden failed to settle");
  if (before.backend !== after.backend || after.backend !== mature.backend) throw Error("garden backend changed during trial");
  if (on && !before.growing) throw Error("no active flowers at the start of the growth sample");
  if (renderer === "webgl2" && (after.paints <= before.paints || mature.paints < after.paints)) {
    throw Error("no evidence of WebGL painting during growth");
  }
}

// Electron 43 can report only a shared WebGL feature. This describes
// Chromium's feature policy, never the active garden's graphics backend.
function gardenFeatureStatus(features) {
  for (const key of ["webgl2", "webgl"]) {
    const status = features?.[key];
    if (typeof status === "string" && /^(?:enabled|disabled|unavailable)(?:_(?:on|off|ok|software|readback|force))*$/.test(status)) {
      return { webgl2Status: status, webgl2StatusSource: key };
    }
  }
  return { webgl2Status: "unknown", webgl2StatusSource: "unknown" };
}

module.exports = { gardenState, stationaryFrames, checkGarden, gardenFeatureStatus };
