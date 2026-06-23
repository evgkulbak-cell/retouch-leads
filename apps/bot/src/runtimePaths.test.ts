import assert from "node:assert/strict";
import { resolveRuntimePaths } from "./runtimePaths.js";

const paths = resolveRuntimePaths("/project", {
  BOT_RUNTIME_FILE: "data/verification/bot-runtime.json",
  BOT_RUNTIME_LOCK_FILE: "data/verification/bot-runtime.lock"
});

assert.equal(paths.runtimeFile, "/project/data/verification/bot-runtime.json");
assert.equal(paths.lockFile, "/project/data/verification/bot-runtime.lock");
assert.equal(paths.feedbackFile, "/project/data/lead-feedback.jsonl");

const defaultPaths = resolveRuntimePaths("/project", {});

assert.equal(defaultPaths.runtimeFile, "/project/data/bot-runtime.json");
assert.equal(defaultPaths.lockFile, "/project/data/bot-runtime.lock");
assert.equal(defaultPaths.feedbackFile, "/project/data/lead-feedback.jsonl");

console.log("bot runtime path tests ok");
