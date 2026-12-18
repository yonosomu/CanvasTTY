/** A local CLI card accepts named choices only. Commands and environment stay in the main process. */
export const LOCAL_TOOL_NAMES = { freehand: "FreeHand", deepseek: "DeepSeek Harness" } as const;
export type LocalToolId = keyof typeof LOCAL_TOOL_NAMES;
export const FREEHAND_EFFORTS = ["default", "none", "low", "medium", "high", "xhigh", "max"] as const;
export const DEEPSEEK_ACCESS = ["default", "read-only", "workspace-write"] as const;
export const DEEPSEEK_CARD_SIZE = { width: 980, height: 620 } as const;
export const DEEPSEEK_SESSION_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
export type FreeHandEffort = typeof FREEHAND_EFFORTS[number];
export type DeepSeekAccess = typeof DEEPSEEK_ACCESS[number];

export type LocalToolLaunch<Resume = boolean> =
  | { id: "freehand"; effort: FreeHandEffort; resume: boolean }
  | { id: "deepseek"; access: DeepSeekAccess; resume: Resume };

/** Only the main process resolves "continue" into an exact, project-scoped DSH session ID. */
export type LocalToolSession = LocalToolLaunch<false | string>;

export function isLocalToolLaunch(value: unknown): value is LocalToolLaunch {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 3) return false;
  const tool = value as Partial<LocalToolLaunch>;
  if (typeof tool.resume !== "boolean") return false;
  if (tool.id === "freehand") return FREEHAND_EFFORTS.some(level => level === tool.effort);
  return tool.id === "deepseek" && DEEPSEEK_ACCESS.some(mode => mode === tool.access);
}

export function isLocalToolSession(value: unknown): value is LocalToolSession {
  if (isLocalToolLaunch(value)) return value.id === "freehand" || !value.resume;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const tool = value as Partial<LocalToolSession>;
  return tool.id === "deepseek" && typeof tool.resume === "string"
    && DEEPSEEK_SESSION_ID.test(tool.resume)
    && isLocalToolLaunch({ ...tool, resume: true });
}
