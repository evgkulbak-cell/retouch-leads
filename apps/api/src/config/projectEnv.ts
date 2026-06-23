import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const envFiles = [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")];

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  const quote = trimmed[0];

  if ((quote === "'" || quote === '"') && trimmed.endsWith(quote)) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function parseEnvFile(filePath: string): Record<string, string> {
  const values: Record<string, string> = {};

  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);

    if (!match) {
      continue;
    }

    values[match[1]] = stripQuotes(match[2]);
  }

  return values;
}

function envSignature(files: string[]): string {
  return files
    .map((filePath) => {
      if (!existsSync(filePath)) {
        return `${filePath}:missing`;
      }

      const stat = statSync(filePath);
      return `${filePath}:${stat.mtimeMs}:${stat.size}`;
    })
    .join("|");
}

export function createProjectEnvReader(files: string[]) {
  let cachedSignature = "";
  let cachedValues: Record<string, string> = {};

  function projectEnvValues(): Record<string, string> {
    const signature = envSignature(files);

    if (signature === cachedSignature) {
      return cachedValues;
    }

    cachedSignature = signature;
    cachedValues = {};

    for (const filePath of files) {
      if (existsSync(filePath)) {
        cachedValues = { ...cachedValues, ...parseEnvFile(filePath) };
      }
    }

    return cachedValues;
  }

  function get(name: string): string | undefined {
    return projectEnvValues()[name]?.trim() || undefined;
  }

  return {
    get,
    list(name: string, fallback: string[] = []): string[] {
      const raw = get(name);

      if (!raw) {
        return fallback;
      }

      return raw
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean);
    }
  };
}

let projectEnvReader = createProjectEnvReader(envFiles);

export function setProjectEnvFilesForTest(files: string[]): () => void {
  const previousReader = projectEnvReader;
  projectEnvReader = createProjectEnvReader(files);

  return () => {
    projectEnvReader = previousReader;
  };
}

export function projectEnv(name: string): string | undefined {
  const fileValue = projectEnvReader.get(name);
  const processValue = process.env[name]?.trim();
  return fileValue || processValue || undefined;
}

export function projectEnvList(name: string, fallback: string[] = []): string[] {
  const raw = projectEnv(name);

  if (!raw) {
    return fallback;
  }

  return raw
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}
