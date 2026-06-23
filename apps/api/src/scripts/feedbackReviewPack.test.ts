import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "vitest";

const root = resolve(import.meta.dirname, "../../../..");

test("feedback review pack prints command-ready cards for unreviewed delivered leads", () => {
  const tempDir = resolve(tmpdir(), `retouch-feedback-review-pack-${process.pid}`);
  const feedbackFile = resolve(tempDir, "feedback.jsonl");
  const leadsFile = resolve(tempDir, "leads.json");

  mkdirSync(tempDir, { recursive: true });
  writeFileSync(feedbackFile, `${JSON.stringify({ leadId: "lead_reviewed", action: "good" })}\n`);
  writeFileSync(
    leadsFile,
    `${JSON.stringify({
      leads: [
        {
          id: "lead_ready",
          sourceId: "hh-vacancies",
          externalId: "ready",
          title: "Retoucher for ecommerce catalog",
          body: "Photo retouching, background cleanup and color correction for a product catalog.",
          url: "https://example.test/ready",
          postedAt: "2026-06-23T09:00:00.000Z",
          dedupeKey: "hh-vacancies:ready",
          normalizedText: "retoucher ecommerce catalog photo retouching background cleanup color correction",
          language: "en",
          status: "new",
          score: 84,
          scoreReasons: ["retouch", "catalog"],
          tags: ["retouch"],
          announcedAt: "2026-06-23T10:30:00.000Z",
          createdAt: "2026-06-23T09:10:00.000Z",
          updatedAt: "2026-06-23T09:10:00.000Z"
        },
        {
          id: "lead_reviewed",
          sourceId: "remote-job-vacancies",
          externalId: "reviewed",
          title: "Already reviewed retoucher",
          body: "Photo retouching.",
          url: "https://example.test/reviewed",
          postedAt: "2026-06-23T09:00:00.000Z",
          dedupeKey: "remote-job-vacancies:reviewed",
          normalizedText: "photo retouching",
          language: "en",
          status: "new",
          score: 80,
          scoreReasons: ["retouch"],
          tags: ["retouch"],
          announcedAt: "2026-06-23T10:20:00.000Z",
          createdAt: "2026-06-23T09:10:00.000Z",
          updatedAt: "2026-06-23T09:10:00.000Z"
        }
      ]
    })}\n`
  );

  const result = spawnSync(
    process.execPath,
    [
      resolve(root, "node_modules/tsx/dist/cli.mjs"),
      "src/scripts/feedbackReviewPack.ts",
      "--limit",
      "5",
      "--review-now",
      "2026-06-23T11:00:00.000Z"
    ],
    {
      cwd: resolve(root, "apps/api"),
      env: {
        ...process.env,
        INIT_CWD: root,
        LEAD_FEEDBACK_FILE: feedbackFile,
        LEAD_STORE_FILE: leadsFile
      },
      encoding: "utf8"
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /feedbackReviewPack pending=1 showing=1/);
  assert.match(result.stdout, /batchGood: npm run feedback:record -- --lead-id lead_ready --action good/);
  assert.match(result.stdout, /1\. lead_ready source=hh-vacancies score=84 announcedAt=2026-06-23T10:30:00\.000Z/);
  assert.match(result.stdout, /Retoucher for ecommerce catalog/);
  assert.match(result.stdout, /https:\/\/example\.test\/ready/);
  assert.match(result.stdout, /body: Photo retouching, background cleanup and color correction for a product catalog\./);
  assert.match(result.stdout, /good: npm run feedback:record -- --lead-id lead_ready --action good/);
  assert.match(result.stdout, /spam: npm run feedback:record -- --lead-id lead_ready --action spam/);
  assert.doesNotMatch(result.stdout, /lead_reviewed/);
});
