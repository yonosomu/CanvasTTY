import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { localToolCommand } from "../src/main/services/localTools.ts";
import { isLocalToolLaunch, isLocalToolSession, FREEHAND_EFFORTS, DEEPSEEK_ACCESS, DEEPSEEK_CARD_SIZE } from "../src/shared/localTools.ts";
import { TerminalManager } from "../src/main/services/TerminalManager.ts";
import { availableRegistry, fakeSpawner } from "./helpers/terminal.mjs";
import { normalizePersistedTerminalSessions, persistedTerminalSession } from "../src/main/services/TerminalSessionStore.ts";

const freehand = { id: "freehand", resume: false, effort: "default" };
const deepseek = { id: "deepseek", resume: false, access: "read-only" };

test("only fixed terminal tools and supported CLI choices are accepted", () => {
  for (const effort of FREEHAND_EFFORTS) assert.equal(isLocalToolLaunch({ ...freehand, effort }), true);
  for (const access of DEEPSEEK_ACCESS) assert.equal(isLocalToolLaunch({ ...deepseek, access }), true);
  for (const tool of [freehand, deepseek]) {
    for (const id of ["learnharness", "/bin/sh", "deepseek/../", "file:///tmp", "__proto__", null, ["freehand"]]) {
      assert.equal(isLocalToolLaunch({ ...tool, id }), false);
    }
  }
  assert.equal(isLocalToolLaunch({ ...deepseek, effort: "xhigh" }), false);
  assert.equal(isLocalToolLaunch({ ...freehand, effort: "off" }), false);
  assert.deepEqual(localToolCommand({ ...freehand, effort: "high", resume: true }, tmpdir()).args, ["--effort", "high", "--continue"]);
  assert.equal(isLocalToolLaunch({ ...deepseek, access: "danger-full-access" }), false);
  assert.equal(isLocalToolSession({ ...deepseek, resume: "foo" }), false);
  assert.equal(isLocalToolSession({ ...deepseek, resume: true }), false);
});

function harness() {
  const calls = [];
  const spawn = fakeSpawner(calls, { onWrite: () => assert.fail("no shell input") });
  const terminals = new TerminalManager(() => {}, availableRegistry(), undefined, undefined, true, spawn);
  return { calls, terminals };
}

const request = { provider: "terminal", profile: "normal", cwd: tmpdir(), position: { x: 0, y: 0 } };

test("FreeHand launches directly in the chosen folder, survives restart and defaults to no automatic restore", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "freehand $() ' "));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { calls, terminals } = harness();
  const card = terminals.create({ ...request, cwd }, { terminalTool: freehand });
  assert.equal(card.title, `FreeHand · ${basename(cwd)}`);
  assert.equal(card.provider, "terminal");
  const saved = persistedTerminalSession(card);
  assert.equal(saved.restore, false);
  const normalized = normalizePersistedTerminalSessions({ version: 2, sessions: [saved] });
  assert.deepEqual(normalized.sessions[0].terminalTool, freehand);
  const legacy = normalizePersistedTerminalSessions({ version: 2, sessions: [{ ...saved, terminalTool: "freehand" }] });
  assert.deepEqual(legacy.sessions[0].terminalTool, freehand);
  for (const invalid of [{ provider: "codex" }, { terminalTool: "sh" }, { ownerPluginId: "plugin" }]) {
    assert.deepEqual(normalizePersistedTerminalSessions({ version: 2, sessions: [{ ...saved, ...invalid }] }).sessions, []);
  }
  calls[0].process.emitExit(0);
  terminals.restart(card.id);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.command, join(homedir(), ".local", "bin", "freehand"));
    assert.deepEqual(call.args, []);
    assert.equal(call.options.cwd, cwd);
  }
  calls[1].process.emitExit(0);
  terminals.dispose(card.id);
});

test("DeepSeek launches the dsh-TUI profile in the PTY, records the project and keeps options on restart", async t => {
  const cwd = await realpath(await mkdtemp(join(tmpdir(), "dsh папка $() ' ")));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const { calls, terminals } = harness();
  const projects = [];
  terminals.configureProjectLaunch(path => projects.push(path));
  const card = terminals.create({ ...request, cwd }, { terminalTool: deepseek });
  assert.deepEqual(projects, [cwd]);
  assert.equal(card.title, `DeepSeek Harness · ${basename(cwd)}`);
  assert.equal(card.provider, "terminal");
  const saved = persistedTerminalSession(card);
  assert.equal(saved.restore, false);
  assert.deepEqual(normalizePersistedTerminalSessions({ version: 2, sessions: [saved] }).sessions[0].terminalTool, deepseek);
  calls[0].process.emitExit(0);
  terminals.restart(card.id);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.command, "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh");
    assert.deepEqual(call.args, ["--profile", "dsh-tui"]);
    assert.equal(call.options.cwd, cwd);
    assert.equal(call.options.env.DSH_TUI_BACKEND, "dsh");
    assert.equal(call.options.env.DSH_TUI_WORKSPACE_TARGET, cwd);
    assert.equal(call.options.env.DSH_PERMISSION_MODE, "read-only");
    assert.equal(call.options.env.DSH_TUI_RESUME_SESSION, undefined);
    assert.equal(call.options.env.ELECTRON_RUN_AS_NODE, undefined);
    assert.deepEqual(card.size, DEEPSEEK_CARD_SIZE);
    assert.equal(call.options.env.CANVASTTY_RUNTIME_CAPABILITY, undefined);
  }
  calls[1].process.emitExit(0);
  terminals.dispose(card.id);
});

test("a terminal request cannot inject a tool or choose an executable", () => {
  const { calls, terminals } = harness();
  for (const control of [{ origin: "plugin" }, { origin: "control" }, { terminalTool: "/bin/sh" }]) {
    assert.throws(() => terminals.create(request, { terminalTool: freehand, ...control }), /user-launched/);
  }
  assert.equal(calls.length, 0);
  const shell = terminals.create({ ...request, terminalTool: "freehand" });
  assert.equal(shell.terminalTool, undefined);
  assert.notEqual(basename(calls[0].command), "freehand");
  calls[0].process.emitExit(0);
  terminals.dispose(shell.id);
});
