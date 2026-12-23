// Local macOS build. Keep releases, the original app, and its profile independent.
const fs = require("node:fs");
const path = require("node:path");
const yaml = require("yaml");
const base = yaml.parse(fs.readFileSync(path.join(__dirname, "electron-builder.yml"), "utf8"));
const productName = "CanvasTTY by yonosomu";

module.exports = {
  ...base,
  appId: "io.github.yonosomu.canvastty.personal",
  productName,
  extraMetadata: { name: "canvastty-personal", productName },
  directories: { ...base.directories, output: "release/personal" },
  afterPack: null,
  publish: null,
  // npm ci runs the patched node-pty source rebuild for this host's Electron.
  npmRebuild: false,
  mac: { ...base.mac, extraFiles: [], target: ["dir"] }
};
