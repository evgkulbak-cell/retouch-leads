import assert from "node:assert/strict";
import { evaluateSourceHealthTransition, type SourceHealthState } from "./sourceHealth.js";
import type { SourceRunSummary } from "./types.js";

type SourceRunStatus = SourceRunSummary["status"];

function step(
  state: SourceHealthState | undefined,
  status: SourceRunStatus,
  threshold = 2
): { state: SourceHealthState; type?: "error" | "recovered" } {
  return evaluateSourceHealthTransition(state, status, { errorThreshold: threshold });
}

let reed: SourceHealthState | undefined;

({ state: reed } = step(reed, "ok"));
assert.deepEqual(reed, {
  status: "ok",
  consecutiveErrors: 0,
  errorAlertSent: false
});

const firstError = step(reed, "error");
reed = firstError.state;
assert.equal(firstError.type, undefined, "first error check should not alert");
assert.equal(reed.consecutiveErrors, 1);
assert.equal(reed.errorAlertSent, false);

const quickRecovery = step(reed, "ok");
reed = quickRecovery.state;
assert.equal(quickRecovery.type, undefined, "recovery after one failed check should not alert");
assert.equal(reed.status, "ok");
assert.equal(reed.consecutiveErrors, 0);
assert.equal(reed.errorAlertSent, false);

const persistentErrorStart = step(reed, "error");
reed = persistentErrorStart.state;
assert.equal(persistentErrorStart.type, undefined);

const persistentErrorConfirmed = step(reed, "error");
reed = persistentErrorConfirmed.state;
assert.equal(persistentErrorConfirmed.type, "error", "second consecutive error should alert");
assert.equal(reed.consecutiveErrors, 2);
assert.equal(reed.errorAlertSent, true);

const repeatedError = step(reed, "error");
reed = repeatedError.state;
assert.equal(repeatedError.type, undefined, "already alerted errors should not repeat every check");
assert.equal(reed.consecutiveErrors, 3);

const confirmedRecovery = step(reed, "ok");
reed = confirmedRecovery.state;
assert.equal(confirmedRecovery.type, "recovered", "recovery should alert only after an error alert was sent");
assert.equal(reed.status, "ok");
assert.equal(reed.consecutiveErrors, 0);
assert.equal(reed.errorAlertSent, false);

console.log("source health policy tests ok");
