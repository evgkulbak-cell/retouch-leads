export function isPollingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.BOT_POLLING_ENABLED !== "false";
}

export function canRunWithoutTelegramToken(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.BOT_DRY_RUN !== "false" && !isPollingEnabled(env);
}
