#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createServer } from "node:http";

const root = resolve(import.meta.dirname, "..");
const tempDir = mkdtempSync(resolve(tmpdir(), "retouch-production-readiness-"));
const runtimeFile = resolve(tempDir, "bot-runtime.json");
const apiRuntimeFile = resolve(tempDir, "bot-runtime-api-source.json");
const feedbackFile = resolve(tempDir, "lead-feedback.jsonl");
const leadsFile = resolve(tempDir, "leads.json");
const sourceDir = resolve(tempDir, "api-src");
const sourceFile = resolve(sourceDir, "server.ts");
const premiumExcludedDefaults = [
  "upwork-photo-jobs",
  "fiverr-photo-briefs",
  "freelancer-projects",
  "guru-photo-retouch-jobs",
  "truelancer-photo-editing",
  "peopleperhour-image-editing",
  "workana-photo-editing",
  "designcrowd-photoshop-jobs",
  "onlinejobsph-photo-jobs"
];
const requiredRuSourceIds = [
  "hh-vacancies",
  "zarplata-retoucher-jobs",
  "rabota-ru-retoucher-jobs",
  "careerist-retoucher-jobs",
  "avito-retoucher-jobs",
  "rabota1000-retoucher-jobs",
  "gorodrabot-retoucher-jobs",
  "trudvsem-retouch-jobs",
  "remote-job-vacancies",
  "kadrof-photo-retouch"
];

writeFileSync(
  runtimeFile,
  `${JSON.stringify({
    pid: 999,
    startedAt: "2000-01-01T00:00:00.000Z",
    productionRuntimeMode: "vps",
    containerDetected: false,
    dryRun: false,
    autoPostEnabled: true
  })}\n`
);
writeFileSync(
  apiRuntimeFile,
  `${JSON.stringify({
    pid: 1000,
    startedAt: "2030-01-01T00:00:00.000Z",
    productionRuntimeMode: "vps",
    containerDetected: false,
    dryRun: false,
    autoPostEnabled: true
  })}\n`
);
mkdirSync(sourceDir, { recursive: true });
writeFileSync(sourceFile, "export const changed = true;\n");
utimesSync(sourceFile, new Date("2031-01-01T00:00:00.000Z"), new Date("2031-01-01T00:00:00.000Z"));

const feedbackEvents = Array.from({ length: 20 }, (_, index) => ({
  leadId: `lead_${index + 1}`,
  action: "good"
}));
const leads = feedbackEvents.map((event, index) => ({
  id: event.leadId,
  sourceId: ["hh-vacancies", "remote-job-vacancies", "gorodrabot-retoucher-jobs"][index % 3],
  title: `Retouch lead ${index + 1}`,
  score: 80
}));

writeFileSync(feedbackFile, `${feedbackEvents.map((event) => JSON.stringify(event)).join("\n")}\n`);
writeFileSync(leadsFile, `${JSON.stringify({ leads })}\n`);

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");

  response.shouldKeepAlive = false;
  response.setHeader("content-type", "application/json");
  response.setHeader("connection", "close");

  if (url.pathname === "/health") {
    response.end(JSON.stringify({ ok: true }));
    return;
  }

  if (url.pathname === "/sources") {
    response.end(
      JSON.stringify({
        items: requiredRuSourceIds.map((id) => ({
          id,
          enabled: true,
          collectable: true,
          run: { status: "ok" }
        }))
      })
    );
    return;
  }

  if (url.pathname === "/admin/autopost/diagnostics") {
    response.end(
      JSON.stringify({
        inventory: {
          freshQualified: 24,
          freshQualifiedSources: 4,
          freshQualifiedSendable: 0,
          freshQualifiedBySource: {
            "hh-vacancies": 8,
            "remote-job-vacancies": 6,
            "gorodrabot-retoucher-jobs": 5,
            "rabota1000-retoucher-jobs": 5
          }
        }
      })
    );
    return;
  }

  if (url.pathname === "/admin/feedback/review-queue") {
    response.end(JSON.stringify({ total: 0 }));
    return;
  }

  response.statusCode = 404;
  response.end(JSON.stringify({ error: "not found" }));
});

await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));

function runProductionReadiness(env) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, ["scripts/production-readiness.mjs", "--strict"], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      rejectRun(new Error(`production readiness test timed out\n${stdout}\n${stderr}`));
    }, 10_000);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timeout);
      rejectRun(error);
    });
    child.on("close", (status, signal) => {
      clearTimeout(timeout);
      resolveRun({ status, signal, stdout, stderr });
    });
  });
}

try {
  const address = server.address();
  assert.equal(typeof address, "object");
  assert.ok(address);

  const result = await runProductionReadiness({
      ...process.env,
      API_URL: `http://127.0.0.1:${address.port}`,
      BOT_RUNTIME_FILE: runtimeFile,
      PRODUCTION_RUNTIME_MODE: "vps",
      TELEGRAM_BOT_TOKEN: "test-token",
      TELEGRAM_ALLOWED_USER_IDS: "1",
      BOT_DRY_RUN: "false",
      BOT_AUTO_POST_EXCLUDE_SOURCE_IDS: premiumExcludedDefaults.join(","),
      LEAD_FEEDBACK_FILE: feedbackFile,
      LEAD_STORE_FILE: leadsFile
  });

  assert.equal(result.signal, null, result.stderr || result.stdout || `terminated by ${result.signal}`);
  assert.equal(result.status, 2, result.stderr || result.stdout);
  assert.match(result.stdout, /pid=999/);
  assert.match(result.stdout, /Blockers: 1/);
  assert.match(result.stdout, /- bot runtime is not clean:/);
  assert.match(result.stdout, /Production status: not ready/);

  const apiSourceResult = await runProductionReadiness({
      ...process.env,
      API_URL: `http://127.0.0.1:${address.port}`,
      BOT_RUNTIME_FILE: apiRuntimeFile,
      BOT_RUNTIME_SOURCE_PATHS: sourceDir,
      PRODUCTION_RUNTIME_MODE: "vps",
      TELEGRAM_BOT_TOKEN: "test-token",
      TELEGRAM_ALLOWED_USER_IDS: "1",
      BOT_DRY_RUN: "false",
      BOT_AUTO_POST_EXCLUDE_SOURCE_IDS: premiumExcludedDefaults.join(","),
      LEAD_FEEDBACK_FILE: feedbackFile,
      LEAD_STORE_FILE: leadsFile
  });

  assert.equal(apiSourceResult.signal, null, apiSourceResult.stderr || apiSourceResult.stdout || `terminated by ${apiSourceResult.signal}`);
  assert.equal(apiSourceResult.status, 2, apiSourceResult.stderr || apiSourceResult.stdout);
  assert.match(apiSourceResult.stdout, /pid=1000/);
  assert.match(apiSourceResult.stdout, /Blockers: 1/);
  assert.match(apiSourceResult.stdout, /- bot runtime is not clean:/);
} finally {
  await new Promise((resolveClose) => server.close(resolveClose));
}

console.log("production readiness tests ok");
