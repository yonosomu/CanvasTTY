import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { deepSeekExecutable } from "../src/main/services/localTools.ts";
import { latestDeepSeekSession } from "../src/main/services/deepSeekSessions.ts";

const first = "11111111-2222-4333-8444-555555555555";
const second = "22222222-2222-4333-8444-555555555555";

// Use a real pair of pipes. The mock accepts only initialize and session/list and exits on EOF.
async function fixture(t, pages) {
  const cwd = await realpath(await mkdtemp(join(tmpdir(), "dsh папка $() ' ")));
  const alias = join(cwd, "alias");
  await symlink(cwd, alias, "dir");
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const spawn = childProcess.spawn;
  t.mock.method(childProcess, "spawn", (command, args, options) => {
    assert.equal(command, deepSeekExecutable);
    assert.deepEqual(args, ["acp"]);
    assert.equal(options.cwd, cwd);
    assert.equal(options.shell, undefined);
    assert.equal(options.env.ELECTRON_RUN_AS_NODE, undefined);
    assert.ok(options.timeout > 0 && options.timeout <= 10000);
    return spawn(process.execPath, ["--input-type=module", "-e", `
      import { createInterface } from "node:readline";
      import assert from "node:assert/strict";
      const pages = ${JSON.stringify(pages(cwd, alias))};
      let n = 0;
      for await (const line of createInterface({ input: process.stdin })) {
        const { method, id, params } = JSON.parse(line);
        assert.equal(method, n ? "session/list" : "initialize");
        if (n) assert.deepEqual(params, { cwd: process.cwd(), ...(n > 1 ? { cursor: String(n) } : {}) });
        const result = !n ? { protocolVersion: 1, agentCapabilities: { sessionCapabilities: { list: {} } } }
          : { sessions: pages[n - 1], ...(n < pages.length ? { nextCursor: String(n + 1) } : {}) };
        console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
        n++;
      }
      assert.equal(n, pages.length + 1);
    `], options);
  });
  return alias;
}

test("DeepSeek resumes the most recently updated valid session of the selected real folder across pages", async t => {
  const cwd = await fixture(t, (project, alias) => [[
    { cwd: "/", sessionId: first, updatedAt: "2030-01-02T00:00:00Z" },
    { cwd: project, sessionId: first, updatedAt: "2026-03-04T11:00:00+03:00" },
    { cwd: project, sessionId: first + " --bad", updatedAt: "2031-01-01T00:00:00Z" }
  ], [{ cwd: alias, sessionId: second, updatedAt: "2026-03-04T09:00:00Z" }]]);
  assert.equal(await latestDeepSeekSession(cwd), second);
});

test("DeepSeek keeps the ACP order when updatedAt is omitted", async t => {
  const cwd = await fixture(t, cwd => [[{ cwd, sessionId: second }, { cwd, sessionId: first }]]);
  assert.equal(await latestDeepSeekSession(cwd), second);
});

test("DS-04: a malformed list is a history error, not an empty project or a global resume", async t => {
  const cwd = await fixture(t, () => [null]);
  await assert.rejects(latestDeepSeekSession(cwd), /Не удалось получить историю DeepSeek.*Новая сессия/u);
});

for (const empty of [true, false]) {
  test(`DeepSeek rejects ${empty ? "empty history" : "other folders and malformed IDs"}`, async t => {
    const cwd = await fixture(t, cwd => [empty ? [] : [
      null, { cwd: "/", sessionId: first }, { cwd, sessionId: "--continue" },
      { cwd, sessionId: first + "\n" }, { cwd, sessionId: 42 }, { sessionId: second }
    ]]);
    await assert.rejects(latestDeepSeekSession(cwd), /нет сессий DeepSeek.*Новая сессия/u);
  });
}
