// Optional offline compilation of the original Red Garden SVGs. Run with
// the workspace dev tools installed. The app ships the cached bitmaps.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { chromium } from "playwright";

const file = name => fileURLToPath(new URL("../src/renderer/src/assets/red-garden/" + name, import.meta.url));
const read = name => readFile(file(name + ".svg"), "utf8");
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ offline: true });
  // Use Chromium's layout of individually positioned ASCII glyphs. Some
  // SVG loaders ignore the coordinate arrays on <text> and lose the stems.
  async function bake(name, svg, width, height) {
    const url = "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
    await page.setViewportSize({ width, height });
    await page.setContent('<style>body{margin:0}img{display:block;width:100%;height:100%}</style><img src="' + url + '">');
    await page.locator("img").evaluate(image => image.decode());
    const png = await page.screenshot({ omitBackground: true });
    await sharp(png).webp({ lossless: true }).toFile(file(name + ".webp"));
  }

  await bake("garden", await read("garden"), 3080, 892);
  const heads = {};
  for (const [name, count] of [["petal", 19], ["bloom", 17]]) {
    const sprite = await read(name + "-stages");
    heads[name] = sprite.match(/<svg x="[^"]+"[^>]*>[\s\S]*?<\/svg>/gu);
    if (heads[name]?.length !== count) throw Error("Unexpected number of frames in " + name);
    await bake(name + "-stages", sprite, count * 264, 252);
  }

  // Match the coordinates used by the articulated plants in redGarden.css.
  // Compile all four rows and the last frame into one bitmap per adult plant.
  const css = await readFile(new URL("../src/renderer/src/styles/redGarden.css", import.meta.url), "utf8");
  for (const name of ["rose", "cup", "bud", "bloom"]) {
    const source = await read(name);
    const props = css.split('[data-rose="' + name + '"] {')[1].split("}")[0];
    const value = (key, fallback) => parseFloat(props.split("--" + key + ":")[1] ?? fallback);
    const [width, height] = [336, 600];
    const rows = source.match(/<svg x="0"[^>]*>[\s\S]*?<\/svg>/gu);
    if (rows?.length !== 4) throw Error("Unexpected number of joints in " + name);
    await bake(name, source, width, 4 * height);
    const original = source.match(/viewBox="0 0 (\d+) (\d+)"/u);
    const stem = '<g transform="scale(' + width / original[1] + " " + 4 * height / original[2] + ')">' +
      rows.map(row => row.replace(/ y="\d+"/u, ' y="0"')).join("") + "</g>";
    const w = width * value("width") / 100, h = height * value("height") / 100;
    const x = width * value("tip-x") / 100, y = height * value("tip-y") / 100;
    const head = heads[name === "bloom" ? "bloom" : "petal"][value("steps", "18")];
    const crown = '<g transform="translate(' + x + " " + y + ") rotate(" + value("tilt") +
      ") scale(" + (name === "cup" ? -1 : 1) + ' 1)">' +
      head.replace(/<svg x="[^"]+" width="264" height="252"/u, '<svg preserveAspectRatio="none" x="' +
        -w / 2 + '" y="' + -.744 * h + '" width="' + w + '" height="' + h + '"') + "</g>";
    const assembled = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-84 -120 504 720">' +
      source.match(/<defs>[\s\S]*?<\/defs>/u)[0] + stem + crown + "</svg>";
    await bake(name + "-grown", assembled, 504, 720);
  }
} finally {
  await browser.close();
}
await import("./build-garden-atlas.mjs");
