#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

const result = spawnSync(process.execPath, ["scripts/runtime-clean-verify.mjs", "--print-plan", "--port", "4399"], {
  cwd: root,
  encoding: "utf8"
});

assert.equal(result.status, 0, result.stderr || result.stdout);
assert.equal(result.stderr, "");

const output = result.stdout;

assert.match(output, /Clean runtime verification/);
assert.match(output, /API_URL=http:\/\/localhost:4399/);
assert.match(output, /BOT_DRY_RUN=true/);
assert.match(output, /BOT_POLLING_ENABLED=false/);
assert.match(output, /BOT_AUTO_POST_ENABLED=false/);
assert.match(output, /BOT_RUNTIME_FILE=<temp>\/bot-runtime\.json/);
assert.match(output, /BOT_RUNTIME_LOCK_FILE=<temp>\/bot-runtime\.lock/);
assert.match(output, /LEAD_STORE_FILE=<temp>\/leads\.json/);
assert.match(output, /SOURCE_RUN_STORE_FILE=<temp>\/source-runs\.json/);
assert.match(output, /LEAD_FEEDBACK_FILE=<temp>\/lead-feedback\.jsonl/);
assert.match(output, /does not use Telegram polling/i);
assert.match(output, /cleans temporary files/i);

console.log("runtime clean verify tests ok");
