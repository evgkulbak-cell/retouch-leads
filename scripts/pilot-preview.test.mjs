#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const tempRoot = resolve(root, ".tmp-pilot-preview-test");
const leadStoreFile = resolve(tempRoot, "leads.json");

function run(args) {
  return spawnSync(process.execPath, ["scripts/pilot-preview.mjs", ...args], {
    cwd: root,
    encoding: "utf8"
  });
}

function output(result) {
  return [result.stdout, result.stderr].filter(Boolean).join("\n");
}

try {
  rmSync(tempRoot, { recursive: true, force: true });
  mkdirSync(tempRoot, { recursive: true });
  writeFileSync(
    leadStoreFile,
    JSON.stringify(
      {
        leads: [
          {
            id: "lead_retouch",
            sourceId: "external-webhook-ingest",
            externalId: "lead_retouch",
            title: "Product photo retouching for ecommerce catalog",
            body: "Need Photoshop cleanup, color correction, and background removal for product photos.",
            normalizedText: "product photo retouching ecommerce catalog photoshop cleanup color correction background removal",
            url: "https://example.com/retouch",
            postedAt: "2026-06-23T09:00:00.000Z",
            score: 100,
            scoreReasons: ["photo retouching"],
            tags: ["retouch"],
            status: "new",
            metadata: { postedAtKnown: true }
          },
          {
            id: "lead_photojournalist",
            sourceId: "trudvsem-retouch-jobs",
            externalId: "lead_photojournalist",
            title: "Фотокорреспондент",
            body: "Фиксация изображения фотографической аппаратурой, простая цифровая ретушь и цветокоррекция материалов после съемки.",
            normalizedText: "фотокорреспондент фиксация изображения простая цифровая ретушь цветокоррекция материалов после съемки",
            url: "https://example.com/photojournalist",
            postedAt: "2026-06-23T09:00:00.000Z",
            score: 74,
            scoreReasons: ["ретушь", "цветокоррекция"],
            tags: ["retouch"],
            status: "new",
            metadata: { postedAtKnown: true }
          }
        ]
      },
      null,
      2
    )
  );

  const result = run([
    "--local",
    "--lead-store-file",
    leadStoreFile,
    "--now",
    "2026-06-23T12:00:00.000Z",
    "--details",
    "--limit",
    "10"
  ]);

  assert.equal(result.status, 0, output(result));
  assert.match(result.stdout, /Mode: local data file/);
  assert.match(result.stdout, /Fresh qualified: 1; showing: 1/);
  assert.match(result.stdout, /Product photo retouching for ecommerce catalog/);
  assert.doesNotMatch(result.stdout, /Фотокорреспондент/);
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}

console.log("pilot preview tests ok");
