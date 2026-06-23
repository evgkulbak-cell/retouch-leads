#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const printPlan = args.includes("--print-plan");
const keepFiles = args.includes("--keep-files");
const port = Number(argValue("port") ?? process.env.CLEAN_RUNTIME_PORT ?? 4311);
const timeoutMs = Number(argValue("timeout-ms") ?? 45_000);

function argValue(name) {
  const equals = args.find((arg) => arg.startsWith(`--${name}=`));

  if (equals) {
    return equals.slice(name.length + 3);
  }

  const index = args.indexOf(`--${name}`);
  const next = index >= 0 ? args[index + 1] : undefined;
  return next && !next.startsWith("--") ? next : undefined;
}

function planLines(tempLabel) {
  return [
    "Clean runtime verification",
    `API_URL=http://localhost:${port}`,
    "BOT_DRY_RUN=true",
    "BOT_POLLING_ENABLED=false",
    "BOT_AUTO_POST_ENABLED=false",
    "BOT_AUTO_POST_COLLECT=false",
    "BOT_SOURCE_HEALTH_ALERTS_ENABLED=false",
    `BOT_RUNTIME_FILE=${tempLabel}/bot-runtime.json`,
    `BOT_RUNTIME_LOCK_FILE=${tempLabel}/bot-runtime.lock`,
    `LEAD_STORE_FILE=${tempLabel}/leads.json`,
    `SOURCE_RUN_STORE_FILE=${tempLabel}/source-runs.json`,
    `LEAD_FEEDBACK_FILE=${tempLabel}/lead-feedback.jsonl`,
    "This verifier does not use Telegram polling and does not send Telegram messages.",
    keepFiles ? "Temporary files are kept because --keep-files was passed." : "The verifier cleans temporary files after shutdown."
  ];
}

function buildEnv(tempDir) {
  return {
    ...process.env,
    API_PORT: String(port),
    API_URL: `http://localhost:${port}`,
    BOT_DRY_RUN: "true",
    BOT_POLLING_ENABLED: "false",
    TELEGRAM_BOT_TOKEN: "",
    TELEGRAM_TARGET_CHAT_ID: "",
    TELEGRAM_ALLOWED_USER_IDS: "",
    TELEGRAM_FEEDBACK_USER_IDS: "",
    TELEGRAM_FEEDBACK_DESTINATION_IDS: "",
    BOT_AUTO_POST_ENABLED: "false",
    BOT_AUTO_POST_COLLECT: "false",
    BOT_SOURCE_HEALTH_ALERTS_ENABLED: "false",
    BOT_RUNTIME_FILE: resolve(tempDir, "bot-runtime.json"),
    BOT_RUNTIME_LOCK_FILE: resolve(tempDir, "bot-runtime.lock"),
    LEAD_STORE_FILE: resolve(tempDir, "leads.json"),
    SOURCE_RUN_STORE_FILE: resolve(tempDir, "source-runs.json"),
    LEAD_FEEDBACK_FILE: resolve(tempDir, "lead-feedback.jsonl")
  };
}

function sleep(ms) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

async function waitFor(condition, label, logs) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const result = await condition();

    if (result) {
      return result;
    }

    await sleep(500);
  }

  throw new Error(`${label} timed out after ${timeoutMs}ms\n${logs()}`);
}

async function fetchJson(url) {
  try {
    const response = await fetch(url);

    if (!response.ok) {
      return undefined;
    }

    return response.json();
  } catch {
    return undefined;
  }
}

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  child.kill("SIGINT");

  await Promise.race([
    new Promise((resolveClose) => child.once("close", resolveClose)),
    sleep(5_000).then(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
      }
    })
  ]);
}

function tail(value, maxLines = 80) {
  return value.split(/\n/).slice(-maxLines).join("\n");
}

if (printPlan) {
  console.log(planLines("<temp>").join("\n"));
  process.exit(0);
}

if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
  console.error("invalid --port");
  process.exit(1);
}

const tempDir = mkdtempSync(resolve(tmpdir(), "retouch-clean-runtime-"));
const env = buildEnv(tempDir);
const logs = { stdout: "", stderr: "" };
const child = spawn("npm", ["run", "bot:stack"], {
  cwd: root,
  env,
  stdio: ["ignore", "pipe", "pipe"]
});

child.stdout.setEncoding("utf8");
child.stderr.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  logs.stdout += chunk;
});
child.stderr.on("data", (chunk) => {
  logs.stderr += chunk;
});

let childExited;
child.once("close", (status, signal) => {
  childExited = { status, signal };
});

try {
  console.log(planLines(tempDir).join("\n"));

  await waitFor(
    async () => {
      if (childExited) {
        throw new Error(`runtime stack exited early status=${childExited.status} signal=${childExited.signal}\n${tail(logs.stdout)}\n${tail(logs.stderr)}`);
      }

      return fetchJson(`http://localhost:${port}/health`);
    },
    "API health",
    () => `${tail(logs.stdout)}\n${tail(logs.stderr)}`
  );

  const runtime = await waitFor(
    async () => {
      if (!existsSync(env.BOT_RUNTIME_FILE)) {
        return undefined;
      }

      try {
        return JSON.parse(readFileSync(env.BOT_RUNTIME_FILE, "utf8"));
      } catch {
        return undefined;
      }
    },
    "bot runtime manifest",
    () => `${tail(logs.stdout)}\n${tail(logs.stderr)}`
  );

  const sources = await waitFor(
    () => fetchJson(`http://localhost:${port}/sources`),
    "sources endpoint",
    () => `${tail(logs.stdout)}\n${tail(logs.stderr)}`
  );
  const sourceItems = Array.isArray(sources.items) ? sources.items : [];
  const errorSources = sourceItems.filter((source) => source?.run?.status === "error");

  if (runtime.dryRun !== true || runtime.autoPostEnabled !== false) {
    throw new Error(`unexpected runtime mode: dryRun=${runtime.dryRun} autoPostEnabled=${runtime.autoPostEnabled}`);
  }

  if (errorSources.length > 0) {
    throw new Error(`source errors in clean runtime: ${errorSources.map((source) => source.id).join(", ")}`);
  }

  console.log("Clean runtime verification result");
  console.log(`API health: ok port=${port}`);
  console.log(`Bot runtime: ok pid=${runtime.pid} dryRun=${runtime.dryRun} autoPost=${runtime.autoPostEnabled}`);
  console.log(`Sources: active=${sourceItems.length} errors=0`);
  console.log("Clean runtime verification: ok");
} finally {
  await stopChild(child);

  if (!keepFiles) {
    rmSync(tempDir, { recursive: true, force: true });
  } else {
    console.log(`Temporary files kept: ${tempDir}`);
  }
}
