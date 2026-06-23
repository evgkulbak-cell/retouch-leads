import assert from "node:assert/strict";
import { canRunWithoutTelegramToken, isPollingEnabled } from "./runtimeMode.js";

assert.equal(isPollingEnabled({}), true);
assert.equal(isPollingEnabled({ BOT_POLLING_ENABLED: "false" }), false);
assert.equal(canRunWithoutTelegramToken({ BOT_DRY_RUN: "true", BOT_POLLING_ENABLED: "false" }), true);
assert.equal(canRunWithoutTelegramToken({ BOT_DRY_RUN: "false", BOT_POLLING_ENABLED: "false" }), false);
assert.equal(canRunWithoutTelegramToken({ BOT_DRY_RUN: "true" }), false);

console.log("bot runtime mode tests ok");
