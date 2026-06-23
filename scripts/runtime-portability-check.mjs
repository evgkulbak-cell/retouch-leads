#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const checks = [
  {
    label: "Dockerfile container runtime",
    path: "Dockerfile",
    requiredSnippets: [
      "PRODUCTION_RUNTIME_MODE=container",
      "CONTAINER=true",
      "VOLUME [\"/app/data\"]",
      "HEALTHCHECK",
      "CMD [\"npm\", \"run\", \"bot:stack:prod\"]"
    ]
  },
  {
    label: "Render Blueprint",
    path: "render.yaml",
    requiredSnippets: [
      "runtime: docker",
      "plan: starter",
      "healthCheckPath: /health",
      "mountPath: /app/data",
      "PRODUCTION_RUNTIME_MODE"
    ]
  },
  {
    label: "Docker Compose production service",
    path: "deploy/docker-compose.prod.yml",
    requiredSnippets: [
      "PRODUCTION_RUNTIME_MODE: container",
      "CONTAINER: \"true\"",
      "BOT_AUTO_POST_ENABLED: \"true\"",
      "BOT_AUTO_POST_COLLECT: \"true\"",
      "../data:/app/data",
      "healthcheck:"
    ]
  },
  {
    label: "systemd production service",
    path: "deploy/systemd/retouch-leads.service",
    requiredSnippets: [
      "WorkingDirectory=/opt/retouch-leads",
      "Environment=PRODUCTION_RUNTIME_MODE=vps",
      "ExecStart=/usr/bin/npm run bot:stack:prod",
      "Restart=always"
    ]
  },
  {
    label: "production bot stack runner",
    path: "scripts/run-bot-stack-prod.mjs",
    requiredSnippets: [
      "NODE_ENV: \"production\"",
      "BOT_AUTO_POST_ENABLED",
      "BOT_AUTO_POST_SEND_INTERVAL_SECONDS",
      "spawnProcess(\"api\"",
      "spawnProcess(\"bot\""
    ]
  }
];

const forbiddenRuntimeSnippets = ["launchctl", "LaunchAgent", "~/Library", "/Users/"];
const blockers = [];
const lines = ["Runtime portability check"];

for (const check of checks) {
  const absolutePath = resolve(root, check.path);

  if (!existsSync(absolutePath)) {
    blockers.push(`${check.label}: missing ${check.path}`);
    lines.push(`${check.label}: missing`);
    continue;
  }

  const content = readFileSync(absolutePath, "utf8");
  const missing = check.requiredSnippets.filter((snippet) => !content.includes(snippet));
  const forbidden = forbiddenRuntimeSnippets.filter((snippet) => content.includes(snippet));

  if (missing.length > 0) {
    blockers.push(`${check.label}: missing ${missing.join(", ")}`);
  }

  if (forbidden.length > 0) {
    blockers.push(`${check.label}: contains Mac/user-specific runtime snippets ${forbidden.join(", ")}`);
  }

  lines.push(`${check.label}: ${missing.length === 0 && forbidden.length === 0 ? "ok" : "needs review"}`);
}

lines.push("");
lines.push(`Blockers: ${blockers.length}`);
for (const blocker of blockers) {
  lines.push(`  - ${blocker}`);
}
lines.push(blockers.length === 0 ? "Portable runtime artifacts: ok" : "Portable runtime artifacts: not ready");

console.log(lines.join("\n"));

if (blockers.length > 0) {
  process.exit(2);
}
