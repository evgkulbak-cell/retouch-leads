import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { SourceRunSummary } from "../types.js";

export class SourceRunStore {
  private readonly runs = new Map<string, SourceRunSummary>();

  constructor(private readonly filePath?: string) {
    this.load();
  }

  getAll(): Map<string, SourceRunSummary> {
    return new Map(this.runs);
  }

  set(sourceId: string, run: SourceRunSummary): void {
    this.runs.set(sourceId, run);
    this.save();
  }

  private load() {
    if (!this.filePath || !existsSync(this.filePath)) {
      return;
    }

    const parsed = JSON.parse(readFileSync(this.filePath, "utf8")) as {
      runs?: Record<string, SourceRunSummary>;
    };

    for (const [sourceId, run] of Object.entries(parsed.runs ?? {})) {
      if (run?.status) {
        this.runs.set(sourceId, run);
      }
    }
  }

  private save() {
    if (!this.filePath) {
      return;
    }

    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    writeFileSync(tmpPath, JSON.stringify({ version: 1, runs: Object.fromEntries(this.runs) }, null, 2));
    renameSync(tmpPath, this.filePath);
  }
}
