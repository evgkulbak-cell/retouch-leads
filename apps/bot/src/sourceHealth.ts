import type { SourceRunSummary } from "./types.js";

type SourceRunStatus = SourceRunSummary["status"];

export interface SourceHealthState {
  status: SourceRunStatus;
  consecutiveErrors: number;
  errorAlertSent: boolean;
}

export interface SourceHealthPolicyOptions {
  errorThreshold: number;
}

export function evaluateSourceHealthTransition(
  previous: SourceHealthState | undefined,
  status: SourceRunStatus,
  options: SourceHealthPolicyOptions
): { state: SourceHealthState; type?: "error" | "recovered" } {
  const threshold = Math.max(Math.floor(options.errorThreshold), 1);
  const state: SourceHealthState = {
    status,
    consecutiveErrors: status === "error" ? (previous?.consecutiveErrors ?? 0) + 1 : 0,
    errorAlertSent: previous?.errorAlertSent ?? false
  };

  if (status === "error") {
    if (!state.errorAlertSent && state.consecutiveErrors >= threshold) {
      return { state: { ...state, errorAlertSent: true }, type: "error" };
    }

    return { state };
  }

  if (status === "ok" && previous?.errorAlertSent) {
    return { state: { ...state, errorAlertSent: false }, type: "recovered" };
  }

  return { state: { ...state, errorAlertSent: false } };
}
