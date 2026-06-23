import { resolve } from "node:path";

export type RuntimePathEnv = {
  BOT_RUNTIME_FILE?: string;
  BOT_RUNTIME_LOCK_FILE?: string;
  LEAD_FEEDBACK_FILE?: string;
};

export function resolveRuntimePaths(projectRoot: string, env: RuntimePathEnv = process.env) {
  return {
    lockFile: resolve(projectRoot, env.BOT_RUNTIME_LOCK_FILE ?? "data/bot-runtime.lock"),
    runtimeFile: resolve(projectRoot, env.BOT_RUNTIME_FILE ?? "data/bot-runtime.json"),
    feedbackFile: resolve(projectRoot, env.LEAD_FEEDBACK_FILE ?? "data/lead-feedback.jsonl")
  };
}
