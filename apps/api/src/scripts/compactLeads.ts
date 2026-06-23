import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LeadStore } from "../storage/leadStore.js";

const projectRoot = resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const apply = process.argv.includes("--apply");
const force = process.argv.includes("--force");

for (const envFile of [".env", ".env.local"]) {
  const path = resolve(projectRoot, envFile);

  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}

const leadStoreFile = resolve(projectRoot, process.env.LEAD_STORE_FILE ?? "data/leads.json");
const pidFile = resolve(projectRoot, "data/bot-stack.pid");

function parsedLeadCount(filePath: string): number {
  const payload = JSON.parse(readFileSync(filePath, "utf8")) as { leads?: unknown[] };
  return Array.isArray(payload.leads) ? payload.leads.length : 0;
}

function isBotRunning(): boolean {
  if (!existsSync(pidFile)) {
    return false;
  }

  const pid = Number(readFileSync(pidFile, "utf8").trim());

  if (!Number.isFinite(pid) || pid <= 0) {
    return false;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

if (!existsSync(leadStoreFile)) {
  console.error(`Lead store not found: ${leadStoreFile}`);
  process.exit(1);
}

if (apply && isBotRunning() && !force) {
  console.error("Bot stack appears to be running. Stop it before compacting leads, or rerun with --force.");
  process.exit(1);
}

const before = parsedLeadCount(leadStoreFile);
let targetFile = leadStoreFile;
let tempDir: string | undefined;

if (!apply) {
  tempDir = mkdtempSync(join(tmpdir(), "retouch-leads-compact-"));
  targetFile = join(tempDir, "leads.json");
  copyFileSync(leadStoreFile, targetFile);
}

const store = new LeadStore(targetFile);
const after = store.count();

console.log(
  JSON.stringify(
    {
      mode: apply ? "apply" : "dry-run",
      file: apply ? leadStoreFile : dirname(targetFile),
      before,
      after,
      removed: before - after
    },
    null,
    2
  )
);

if (!apply && tempDir) {
  rmSync(tempDir, { recursive: true, force: true });
}
