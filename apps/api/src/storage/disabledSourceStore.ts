import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

type DisabledSourcesPayload = {
  version?: number;
  disabledSourceIds?: string[];
};

function projectRoot(): string {
  return process.env.INIT_CWD ?? process.cwd();
}

export function disabledSourceStoreFile(): string {
  return resolve(projectRoot(), process.env.DISABLED_SOURCE_STORE_FILE ?? "data/disabled-sources.json");
}

function normalizeSourceIds(sourceIds: Iterable<string>): string[] {
  return [...new Set([...sourceIds].map((sourceId) => sourceId.trim()).filter(Boolean))].sort();
}

export function readRuntimeDisabledSourceIds(): Set<string> {
  const file = disabledSourceStoreFile();

  if (!existsSync(file)) {
    return new Set();
  }

  try {
    const payload = JSON.parse(readFileSync(file, "utf8")) as DisabledSourcesPayload;
    return new Set(normalizeSourceIds(payload.disabledSourceIds ?? []));
  } catch {
    return new Set();
  }
}

export function writeRuntimeDisabledSourceIds(sourceIds: Iterable<string>): string[] {
  const file = disabledSourceStoreFile();
  const normalized = normalizeSourceIds(sourceIds);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ version: 1, disabledSourceIds: normalized }, null, 2)}\n`);
  return normalized;
}

export function setRuntimeSourceDisabled(sourceId: string, disabled: boolean): string[] {
  const sourceIds = readRuntimeDisabledSourceIds();

  if (disabled) {
    sourceIds.add(sourceId);
  } else {
    sourceIds.delete(sourceId);
  }

  return writeRuntimeDisabledSourceIds(sourceIds);
}
