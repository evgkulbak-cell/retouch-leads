import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "vitest";

const root = resolve(import.meta.dirname, "../../../..");
const tsxCli = resolve(root, "node_modules/tsx/dist/cli.mjs");

function writeLeadStore(filePath: string) {
  writeFileSync(
    filePath,
    `${JSON.stringify({
      version: 1,
      leads: [
        {
          id: "lead_good",
          sourceId: "hh-vacancies",
          externalId: "good",
          title: "Retoucher for ecommerce catalog",
          body: "Photo retouching and color correction for ecommerce catalog.",
          url: "https://example.test/good",
          postedAt: "2026-06-23T09:00:00.000Z",
          fetchedAt: "2026-06-23T09:10:00.000Z",
          dedupeKey: "hh-vacancies:good",
          normalizedText: "retoucher ecommerce catalog photo retouching color correction",
          language: "en",
          status: "new",
          score: 82,
          scoreReasons: ["retouch"],
          tags: ["retouch"],
          announcedAt: "2026-06-23T09:30:00.000Z",
          createdAt: "2026-06-23T09:10:00.000Z",
          updatedAt: "2026-06-23T09:10:00.000Z"
        },
        {
          id: "lead_bad",
          sourceId: "telegram-public-watchlist",
          externalId: "bad",
          title: "Need photographer for event",
          body: "Offline event shooting.",
          url: "https://example.test/bad",
          postedAt: "2026-06-23T09:00:00.000Z",
          fetchedAt: "2026-06-23T09:10:00.000Z",
          dedupeKey: "telegram-public-watchlist:bad",
          normalizedText: "need photographer event offline shooting",
          language: "en",
          status: "new",
          score: 62,
          scoreReasons: ["photo"],
          tags: ["photo"],
          announcedAt: "2026-06-23T09:30:00.000Z",
          createdAt: "2026-06-23T09:10:00.000Z",
          updatedAt: "2026-06-23T09:10:00.000Z"
        },
        {
          id: "lead_good_2",
          sourceId: "remote-job-vacancies",
          externalId: "good-2",
          title: "Photo retoucher for jewelry catalog",
          body: "Jewelry photo retouching and color cleanup.",
          url: "https://example.test/good-2",
          postedAt: "2026-06-23T09:00:00.000Z",
          fetchedAt: "2026-06-23T09:10:00.000Z",
          dedupeKey: "remote-job-vacancies:good-2",
          normalizedText: "photo retoucher jewelry catalog retouching color cleanup",
          language: "en",
          status: "new",
          score: 88,
          scoreReasons: ["retouch"],
          tags: ["retouch"],
          announcedAt: "2026-06-23T09:30:00.000Z",
          createdAt: "2026-06-23T09:10:00.000Z",
          updatedAt: "2026-06-23T09:10:00.000Z"
        }
      ]
    })}\n`
  );
}

function runRecordFeedback(args: string[], env: Record<string, string>) {
  return spawnSync(process.execPath, [tsxCli, "src/scripts/recordFeedback.ts", ...args], {
    cwd: resolve(root, "apps/api"),
    env: {
      ...process.env,
      ...env,
      INIT_CWD: root
    },
    encoding: "utf8"
  });
}

test("records one feedback event and rejects duplicate feedback for the same lead", () => {
  const tempDir = resolve(tmpdir(), `retouch-record-feedback-${process.pid}`);
  const feedbackFile = resolve(tempDir, "feedback.jsonl");
  const leadsFile = resolve(tempDir, "leads.json");
  const env = {
    LEAD_FEEDBACK_FILE: feedbackFile,
    LEAD_STORE_FILE: leadsFile
  };

  mkdirSync(tempDir, { recursive: true });
  writeLeadStore(leadsFile);

  const first = runRecordFeedback(
    ["--lead-id", "lead_bad", "--action", "shooting", "--reviewer", "manual-admin", "--now", "2026-06-23T10:00:00.000Z"],
    env
  );

  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.match(first.stdout, /recorded feedback lead=lead_bad action=shooting status=rejected/);

  const events = readFileSync(feedbackFile, "utf8")
    .trim()
    .split(/\n/)
    .map((line) => JSON.parse(line));

  assert.equal(events.length, 1);
  assert.deepEqual(events[0], {
    leadId: "lead_bad",
    action: "shooting",
    label: "съемка",
    reviewer: "manual-admin",
    source: "cli",
    createdAt: "2026-06-23T10:00:00.000Z"
  });

  const leadsAfterFirst = JSON.parse(readFileSync(leadsFile, "utf8")) as {
    leads: Array<{ id: string; status: string }>;
  };
  assert.equal(leadsAfterFirst.leads.find((lead) => lead.id === "lead_bad")?.status, "rejected");

  const duplicate = runRecordFeedback(["--lead-id", "lead_bad", "--action", "good"], env);

  assert.notEqual(duplicate.status, 0);
  assert.match(duplicate.stderr, /feedback already exists for lead lead_bad/);

  assert.equal(readFileSync(feedbackFile, "utf8").trim().split(/\n/).length, 1);
});

test("fails without mutating files when lead id is unknown", () => {
  const tempDir = resolve(tmpdir(), `retouch-record-feedback-unknown-${process.pid}`);
  const feedbackFile = resolve(tempDir, "feedback.jsonl");
  const leadsFile = resolve(tempDir, "leads.json");

  mkdirSync(tempDir, { recursive: true });
  writeLeadStore(leadsFile);

  const result = runRecordFeedback(["--lead-id", "missing", "--action", "good"], {
    LEAD_FEEDBACK_FILE: feedbackFile,
    LEAD_STORE_FILE: leadsFile
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /lead not found: missing/);
  assert.equal(existsSync(feedbackFile), false);
});

test("records feedback for multiple lead ids atomically", () => {
  const tempDir = resolve(tmpdir(), `retouch-record-feedback-bulk-${process.pid}`);
  const feedbackFile = resolve(tempDir, "feedback.jsonl");
  const leadsFile = resolve(tempDir, "leads.json");
  const env = {
    LEAD_FEEDBACK_FILE: feedbackFile,
    LEAD_STORE_FILE: leadsFile
  };

  mkdirSync(tempDir, { recursive: true });
  writeLeadStore(leadsFile);

  const result = runRecordFeedback(
    [
      "--lead-id",
      "lead_good,lead_good_2",
      "--action",
      "good",
      "--reviewer",
      "manual-admin",
      "--now",
      "2026-06-23T10:00:00.000Z"
    ],
    env
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /recorded feedback count=2 action=good status=unchanged/);
  assert.match(result.stdout, /lead=lead_good/);
  assert.match(result.stdout, /lead=lead_good_2/);

  const events = readFileSync(feedbackFile, "utf8")
    .trim()
    .split(/\n/)
    .map((line) => JSON.parse(line));

  assert.deepEqual(
    events.map((event) => ({ leadId: event.leadId, action: event.action, reviewer: event.reviewer, source: event.source })),
    [
      { leadId: "lead_good", action: "good", reviewer: "manual-admin", source: "cli" },
      { leadId: "lead_good_2", action: "good", reviewer: "manual-admin", source: "cli" }
    ]
  );
});

test("does not partially write a bulk feedback command when any lead was already reviewed", () => {
  const tempDir = resolve(tmpdir(), `retouch-record-feedback-bulk-duplicate-${process.pid}`);
  const feedbackFile = resolve(tempDir, "feedback.jsonl");
  const leadsFile = resolve(tempDir, "leads.json");

  mkdirSync(tempDir, { recursive: true });
  writeLeadStore(leadsFile);
  writeFileSync(feedbackFile, `${JSON.stringify({ leadId: "lead_good_2", action: "good" })}\n`);

  const result = runRecordFeedback(["--lead-id", "lead_good,lead_good_2", "--action", "good"], {
    LEAD_FEEDBACK_FILE: feedbackFile,
    LEAD_STORE_FILE: leadsFile
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /feedback already exists for lead lead_good_2/);
  assert.equal(readFileSync(feedbackFile, "utf8").trim().split(/\n/).length, 1);
});
