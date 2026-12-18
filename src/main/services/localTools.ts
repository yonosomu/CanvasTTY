import { access, constants, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { LocalTool } from "../../shared/contracts.ts";
import type { TerminalLaunch } from "./terminalLaunch.ts";
import { LOCAL_TOOL_NAMES, type LocalToolSession } from "../../shared/localTools.ts";

export const deepSeekExecutable = "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh";
const freeHandExecutable = join(homedir(), ".local", "bin", "freehand");

/** The PTY supplies the project as cwd. Keep the explicit target so TUI won't walk up to the git root. */
export function localToolCommand(tool: LocalToolSession, cwd: string): TerminalLaunch {
  if (tool.id === "freehand") {
    const args = tool.effort === "default" ? [] : ["--effort", tool.effort];
    if (tool.resume) args.push("--continue");
    return { command: freeHandExecutable, args, environment: {} };
  }
  const environment: Record<string, string> = { DSH_TUI_BACKEND: "dsh", DSH_TUI_WORKSPACE_TARGET: cwd };
  if (tool.resume) environment.DSH_TUI_RESUME_SESSION = tool.resume;
  if (tool.access !== "default") environment.DSH_PERMISSION_MODE = tool.access;
  return { command: deepSeekExecutable, args: ["--profile", "dsh-tui"], environment };
}

export async function installedLocalTools(): Promise<LocalTool[]> {
  const tools: LocalTool[] = [];
  if (process.platform !== "darwin") return tools;
  if (await executable(freeHandExecutable)) {
    tools.push({ id: "freehand", name: LOCAL_TOOL_NAMES.freehand });
  }
  if (await executable(deepSeekExecutable)) {
    tools.push({ id: "deepseek", name: LOCAL_TOOL_NAMES.deepseek });
  }
  return tools;
}

async function executable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}
