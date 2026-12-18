import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { TerminalManager } from "../src/main/services/TerminalManager.ts";
import { deepSeekExecutable } from "../src/main/services/localTools.ts";
import { persistedTerminalSession, normalizePersistedTerminalSessions } from "../src/main/services/TerminalSessionStore.ts";
import { availableRegistry, fakeSpawner } from "./helpers/terminal.mjs";

const sessionId = "00000000-0000-4000-8000-000000000002";
const request = { provider: "terminal", profile: "normal", cwd: tmpdir(), position: { x: 0, y: 0 } };

for (const resume of [false, sessionId]) {
  test(`DeepSeek ${resume ? "resume" : "new session"} always opens TUI and ignores stale parent settings`, t => {
    const inherited = {
      DSH_TUI_BACKEND: "codex", DSH_TUI_BACKEND_HANDOFF: "claude",
      DSH_TUI_RESUME_SESSION: "different-folder", DSH_TUI_RESUME_BACKEND: "claude",
      DSH_TUI_RESUME_RETRY: "1", DSH_TUI_WORKSPACE_TARGET: "/elsewhere", DSH_PERMISSION_MODE: "danger-full-access"
    };
    for (const [key, value] of Object.entries(inherited)) {
      const previous = process.env[key];
      t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
      process.env[key] = value;
    }
    const calls = [];
    const terminals = new TerminalManager(() => {}, availableRegistry(), undefined, undefined, true,
      fakeSpawner(calls, { onWrite: () => assert.fail("no text injected") }));
    const terminalTool = { id: "deepseek", resume, access: resume ? "workspace-write" : "default" };
    const card = terminals.create(request, { terminalTool });
    const saved = persistedTerminalSession(card);
    assert.deepEqual(normalizePersistedTerminalSessions({ version: 2, sessions: [saved] }).sessions[0].terminalTool, terminalTool);
    calls[0].process.emitExit(0);
    terminals.restart(card.id);
    assert.equal(calls.length, 2);
    for (const call of calls) {
      assert.equal(call.command, deepSeekExecutable);
      assert.deepEqual(call.args, ["--profile", "dsh-tui"]);
      const env = call.options.env;
      assert.equal(env.DSH_TUI_BACKEND, "dsh");
      assert.equal(env.DSH_TUI_WORKSPACE_TARGET, request.cwd);
      assert.equal(env.DSH_TUI_RESUME_SESSION, resume || undefined);
      assert.equal(env.DSH_PERMISSION_MODE, resume ? "workspace-write" : undefined);
      for (const key of ["DSH_TUI_RESUME_BACKEND", "DSH_TUI_BACKEND_HANDOFF", "DSH_TUI_RESUME_RETRY"]) assert.equal(env[key], undefined);
    }
    calls[1].process.emitExit(0);
    terminals.dispose(card.id);
  });
}
