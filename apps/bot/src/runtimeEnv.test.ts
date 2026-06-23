import assert from "node:assert/strict";
import { mergeProjectRuntimeEnv } from "./runtimeEnv.js";

const env = mergeProjectRuntimeEnv(
  {
    API_PORT: "4310",
    BOT_DRY_RUN: "false"
  },
  {
    BOT_DRY_RUN: "false",
    BOT_AUTO_POST_ENABLED: "true"
  },
  {
    BOT_DRY_RUN: "true",
    API_PORT: "4311"
  }
);

assert.equal(env.API_PORT, "4311");
assert.equal(env.BOT_DRY_RUN, "true");
assert.equal(env.BOT_AUTO_POST_ENABLED, "true");

console.log("bot runtime env tests ok");
