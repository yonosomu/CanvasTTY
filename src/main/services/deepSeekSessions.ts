import childProcess from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { createInterface } from "node:readline";
import { DEEPSEEK_SESSION_ID } from "../../shared/localTools.ts";
import { deepSeekExecutable } from "./localTools.ts";

const MAX_BYTES = 2 * 1024 * 1024;
const UNAVAILABLE = "Не удалось получить историю DeepSeek. Попробуй ещё раз или выбери «Новая сессия».";

/** Bare dsh-tui --resume is global. Query only the chosen project, without opening a conversation. */
export async function latestDeepSeekSession(cwd: string): Promise<string> {
  let latest: string | undefined;
  let newest = -Infinity;
  try {
    if (!isAbsolute(cwd) || !(await stat(cwd)).isDirectory()) throw new Error();
    const project = await realpath(cwd);
    const rows = await listSessions(project);
    const folders = new Map<string, string | undefined>([[project, project]]);
    for (const row of rows) {
      if (typeof row?.sessionId !== "string" || !DEEPSEEK_SESSION_ID.test(row.sessionId)
        || typeof row.cwd !== "string" || !isAbsolute(row.cwd)) continue;
      if (!folders.has(row.cwd)) folders.set(row.cwd, await realpath(row.cwd).catch(() => undefined));
      if (folders.get(row.cwd) !== project) continue;
      // ACP timestamps are optional. Keep DSH's newest-first order for missing values and ties.
      const time = typeof row.updatedAt === "string" ? Date.parse(row.updatedAt) : NaN;
      const stamp = Number.isFinite(time) ? time : -Infinity;
      if (latest === undefined || stamp > newest) {
        latest = row.sessionId;
        newest = stamp;
      }
    }
  } catch {
    throw new Error(UNAVAILABLE);
  }
  if (!latest) throw new Error("В этой папке пока нет сессий DeepSeek. Выбери «Новая сессия».");
  return latest;
}

interface SessionInfo { sessionId?: unknown; cwd?: unknown; updatedAt?: unknown }

async function listSessions(cwd: string): Promise<SessionInfo[]> {
  const { HOME, DSH_HOME, PATH, TMPDIR, LANG } = process.env;
  const child = childProcess.spawn(deepSeekExecutable, ["acp"], {
    cwd, env: { HOME, DSH_HOME, PATH, TMPDIR, LANG, PWD: cwd },
    stdio: ["pipe", "pipe", "ignore"], timeout: 8000, killSignal: "SIGKILL"
  });
  const closed = new Promise<boolean>(resolve => {
    child.once("error", () => resolve(false));
    child.once("close", code => resolve(code === 0));
  });
  const abort = (): void => { child.kill("SIGKILL"); };
  child.stdin.once("error", abort);
  let bytes = 0;
  child.stdout.on("data", (chunk: Buffer) => {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) abort();
  });
  const lines = createInterface({ input: child.stdout });
  const sessions: SessionInfo[] = [];
  let id = 0;
  const send = (method: string, params: object): void => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) + "\n");
  };
  try {
    send("initialize", { protocolVersion: 1, clientCapabilities: {} });
    for await (const line of lines) {
      if (bytes > MAX_BYTES) throw new Error();
      const reply = JSON.parse(line);
      if (reply?.jsonrpc !== "2.0" || reply.id !== id || !reply.result || reply.error) throw new Error();
      if (id === 1) {
        if (reply.result.protocolVersion !== 1 || !reply.result.agentCapabilities?.sessionCapabilities?.list) throw new Error();
        send("session/list", { cwd });
        continue;
      }
      const { sessions: page, nextCursor } = reply.result;
      if (!Array.isArray(page)) throw new Error();
      for (const row of page) sessions.push(row);
      if (!nextCursor) {
        child.stdin.end();
        if (!await closed || bytes > MAX_BYTES) throw new Error();
        return sessions;
      }
      if (typeof nextCursor !== "string" || id > 32) throw new Error();
      send("session/list", { cwd, cursor: nextCursor });
    }
    throw new Error();
  } finally {
    lines.close();
    if (child.exitCode === null && child.signalCode === null) abort();
    await closed;
  }
}
