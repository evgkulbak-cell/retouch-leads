import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "vitest";

const root = resolve(import.meta.dirname, "../../../..");

test("feedback summary prints disable recommendations for noisy sources", () => {
  const tempDir = resolve(tmpdir(), `retouch-feedback-summary-${process.pid}`);
  const feedbackFile = resolve(tempDir, "feedback.jsonl");
  const leadsFile = resolve(tempDir, "leads.json");

  mkdirSync(tempDir, { recursive: true });
  writeFileSync(
    feedbackFile,
    [
      { leadId: "lead_1", action: "not_retouch" },
      { leadId: "lead_2", action: "shooting" },
      { leadId: "lead_3", action: "good" },
      { leadId: "lead_4", action: "good" }
    ].map((event) => JSON.stringify(event)).join("\n")
  );
  writeFileSync(
    leadsFile,
    `${JSON.stringify({
      leads: [
        { id: "lead_1", sourceId: "telegram-public-watchlist", title: "Photo shoot", body: "Photo shoot", normalizedText: "photo shoot", score: 60, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: [] },
        { id: "lead_2", sourceId: "telegram-public-watchlist", title: "Photographer needed", body: "Photographer needed", normalizedText: "photographer needed", score: 50, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: [] },
        { id: "lead_3", sourceId: "telegram-public-watchlist", title: "Retoucher", body: "Retoucher", normalizedText: "retoucher", score: 80, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: ["retouch"], announcedAt: "2026-06-10T10:00:00.000Z" },
        { id: "lead_4", sourceId: "freelancer-projects", title: "Retouch", body: "Retouch", normalizedText: "retouch", score: 70, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: ["retouch"] },
        { id: "lead_5", sourceId: "hh-vacancies", title: "Retoucher for ecommerce catalog", body: "Photo retouching and color correction for ecommerce catalog.", normalizedText: "retoucher for ecommerce catalog photo retouching and color correction", score: 82, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: ["retouch"], announcedAt: "2026-06-11T10:00:00.000Z", url: "https://example.test/lead-5" },
        { id: "lead_6", sourceId: "hh-vacancies", title: "Collected but not sent", body: "Photo retouching", normalizedText: "photo retouching", score: 90, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: ["retouch"] }
      ]
    })}\n`
  );

  const result = spawnSync(process.execPath, [resolve(root, "node_modules/tsx/dist/cli.mjs"), "src/scripts/feedbackSummary.ts", "--limit", "10", "--production", "--min-events", "4", "--min-sources", "2", "--review-now", "2026-06-11T12:00:00.000Z"], {
    cwd: resolve(root, "apps/api"),
    env: {
      ...process.env,
      INIT_CWD: root,
      LEAD_FEEDBACK_FILE: feedbackFile,
      LEAD_STORE_FILE: leadsFile
    },
    encoding: "utf8"
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /disableRecommendations/);
  assert.match(result.stdout, /telegram-public-watchlist negative=2\/3 rate=67%/);
  assert.match(result.stdout, /command="\/disable_source telegram-public-watchlist"/);
  assert.match(result.stdout, /feedbackReviewQueue pending=1 showing=1 minScore=35/);
  assert.match(result.stdout, /lead_5 source=hh-vacancies score=82 announcedAt=2026-06-11T10:00:00.000Z Retoucher for ecommerce catalog https:\/\/example\.test\/lead-5/);
  assert.doesNotMatch(result.stdout, /lead_3 source=telegram-public-watchlist score=80 announcedAt/);
  assert.match(result.stdout, /productionFeedbackGate/);
  assert.match(result.stdout, /status=ready events=4\/4 sources=2\/2 positive=2 negative=2 judged=4 goodRate=50%/);
});

test("feedback summary production gate counts one event per reviewed lead", () => {
  const tempDir = resolve(tmpdir(), `retouch-feedback-summary-dedupe-${process.pid}`);
  const feedbackFile = resolve(tempDir, "feedback.jsonl");
  const leadsFile = resolve(tempDir, "leads.json");

  mkdirSync(tempDir, { recursive: true });
  writeFileSync(
    feedbackFile,
    [
      { leadId: "lead_1", action: "good" },
      { leadId: "lead_1", action: "spam" },
      { leadId: "lead_2", action: "good" }
    ].map((event) => JSON.stringify(event)).join("\n")
  );
  writeFileSync(
    leadsFile,
    `${JSON.stringify({
      leads: [
        { id: "lead_1", sourceId: "hh-vacancies", title: "Retoucher", body: "Retoucher", normalizedText: "retoucher", score: 80, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: ["retouch"], announcedAt: "2026-06-11T10:00:00.000Z" },
        { id: "lead_2", sourceId: "remote-job-vacancies", title: "Photo retouching", body: "Photo retouching", normalizedText: "photo retouching", score: 70, status: "new", postedAt: "2026-06-11T09:00:00.000Z", tags: ["retouch"], announcedAt: "2026-06-11T10:00:00.000Z" }
      ]
    })}\n`
  );

  const result = spawnSync(process.execPath, [resolve(root, "node_modules/tsx/dist/cli.mjs"), "src/scripts/feedbackSummary.ts", "--production", "--min-events", "3", "--min-sources", "2", "--review-now", "2026-06-11T12:00:00.000Z"], {
    cwd: resolve(root, "apps/api"),
    env: {
      ...process.env,
      INIT_CWD: root,
      LEAD_FEEDBACK_FILE: feedbackFile,
      LEAD_STORE_FILE: leadsFile
    },
    encoding: "utf8"
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /feedbackSummary events=2 matchedLeads=2 unknownLeads=0/);
  assert.match(result.stdout, /status=not_ready events=2\/3 sources=2\/2 positive=1 negative=1 judged=2 goodRate=50%/);
  assert.match(result.stdout, /blockers=feedback events 2\/3/);
});
