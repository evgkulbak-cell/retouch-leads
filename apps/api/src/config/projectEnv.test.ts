import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createProjectEnvReader, projectEnv, projectEnvList } from "./projectEnv.js";

describe("projectEnv", () => {
  it("falls back to process env for values not present in project env files", () => {
    process.env.PROJECT_ENV_TEST_VALUE = "from-process";

    expect(projectEnv("PROJECT_ENV_TEST_VALUE")).toBe("from-process");

    delete process.env.PROJECT_ENV_TEST_VALUE;
  });

  it("parses comma and newline separated lists", () => {
    process.env.PROJECT_ENV_TEST_LIST = "one, two\nthree";

    expect(projectEnvList("PROJECT_ENV_TEST_LIST")).toEqual(["one", "two", "three"]);

    delete process.env.PROJECT_ENV_TEST_LIST;
  });

  it("reloads file values when an env file changes", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "retouch-project-env-"));
    const envFile = join(tempDir, "sources.env");

    try {
      writeFileSync(envFile, "PROJECT_ENV_RELOAD_TEST=first\nPROJECT_ENV_RELOAD_LIST=one,two\n");
      const reader = createProjectEnvReader([envFile]);

      expect(reader.get("PROJECT_ENV_RELOAD_TEST")).toBe("first");
      expect(reader.list("PROJECT_ENV_RELOAD_LIST")).toEqual(["one", "two"]);

      writeFileSync(envFile, "PROJECT_ENV_RELOAD_TEST=second-value\nPROJECT_ENV_RELOAD_LIST=three,four\n");

      expect(reader.get("PROJECT_ENV_RELOAD_TEST")).toBe("second-value");
      expect(reader.list("PROJECT_ENV_RELOAD_LIST")).toEqual(["three", "four"]);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
