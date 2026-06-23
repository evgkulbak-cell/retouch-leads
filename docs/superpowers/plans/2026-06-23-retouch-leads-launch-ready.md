# Retouch Leads Launch-Ready Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing retouch lead bot into a verified launch-ready product with live Telegram delivery, fresh premium leads, source quality controls, feedback evidence, and a production runtime path.

**Architecture:** Keep the current Fastify API, Telegram bot, and React admin app. Use existing readiness scripts as gates, existing source connectors as supply, and existing feedback/source diagnostics as launch evidence. Add code only where current gates reveal a concrete gap; do not rewrite the product shape.

**Tech Stack:** Node.js 20+, TypeScript, Fastify, React/Vite, Telegram Bot API, JSON file storage in `data/`, Docker/Render/systemd production runtime artifacts, npm workspace scripts.

---

## File Structure

No broad restructure is planned.

- `docs/superpowers/specs/2026-06-23-retouch-leads-launch-ready-design.md` documents the launch-ready definition.
- `docs/superpowers/plans/2026-06-23-retouch-leads-launch-ready.md` tracks this implementation plan.
- `scripts/bot-stack-control.mjs` is the existing local runtime control surface.
- `scripts/pilot-readiness.mjs` is the pilot gate.
- `scripts/production-readiness.mjs` is the paid-launch gate.
- `scripts/pilot-preview.mjs` previews fresh premium candidates without Telegram sends.
- `scripts/configure-sources.mjs` safely writes source keys/feed URLs without printing secrets.
- `scripts/connect-search-sources.mjs` connects Brave/Firecrawl when keys are available.
- `apps/api/src/server.ts` provides `/admin/collect/all`, `/sources`, `/admin/autopost/diagnostics`, `/admin/autopost/preview`, and ingest endpoints.
- `apps/api/src/core/autopost.ts` owns premium autopost qualification.
- `apps/api/src/connectors/registry.ts` owns active, event, waiting, and planned source visibility.
- `.env` and `.env.local` may be read by existing scripts, but secret values must not be printed.
- `data/leads.json`, `data/source-runs.json`, `data/disabled-sources.json`, and `data/lead-feedback.jsonl` are runtime state files and must not be manually edited while the bot is running.

## Task 1: Preserve Baseline And Git State

**Files:**
- Read: `package.json`
- Read: `docs/superpowers/specs/2026-06-23-retouch-leads-launch-ready-design.md`
- Read: `scripts/pilot-readiness.mjs`
- Read: `scripts/production-readiness.mjs`
- No code changes.

- [ ] **Step 1: Check current worktree status**

Run:

```bash
git status --short
```

Expected: many untracked project files may appear because this repository has no commits yet. Do not delete or reset them.

- [ ] **Step 2: Verify static gates still pass before runtime work**

Run:

```bash
npm run typecheck
npm test
npm run sources:audit
npm run sources:configure:test
npm run runtime:portable-check
npm run sources:fat-check -- --config-only
```

Expected:

- `typecheck` exits `0`.
- `npm test` exits `0`.
- `sources:audit` says market source audit ok.
- `sources:configure:test` says configure sources tests ok.
- `runtime:portable-check` reports `Blockers: 0`.
- `sources:fat-check -- --config-only` may report missing fat source credentials; missing keys are not a code failure.

- [ ] **Step 3: Record commit limitation if `.git` remains read-only**

Run:

```bash
git add docs/superpowers/specs/2026-06-23-retouch-leads-launch-ready-design.md docs/superpowers/plans/2026-06-23-retouch-leads-launch-ready.md
git commit -m "Add retouch leads launch readiness plan"
```

Expected if git is writable: commit succeeds.

Expected in the current sandbox if git remains restricted: `fatal: Unable to create .../.git/index.lock: Operation not permitted`. If this happens, keep working and note that commits are blocked by sandbox permissions, not by the worktree content.

## Task 2: Restore Live Pilot Runtime

**Files:**
- Read: `.env`
- Read: `.env.local`
- Runtime writes: `data/bot-stack.pid`
- Runtime writes: `data/bot-runtime.json`
- Runtime writes: `logs/bot-stack.log`
- No manual edits to runtime state files.

- [ ] **Step 1: Start the project bot stack**

Run:

```bash
npm run bot:start
```

Expected: either `bot stack started pid=...` or `bot stack already running pid=...`.

- [ ] **Step 2: Wait for boot**

Run:

```bash
sleep 20
```

Expected: no output.

- [ ] **Step 3: Inspect runtime without printing secrets**

Run:

```bash
npm run bot:status
```

Expected:

- `running=true`.
- `API OK http://localhost:4310`.
- `botRuntime status=ok`.
- `telegramDelivery` shows `token=set`.
- `dryRun=false`.
- `autoPostCandidates` and `sourceStatus` are not `unknown`.

- [ ] **Step 4: Run strict pilot readiness**

Run:

```bash
npm run pilot:readiness -- --strict
```

Expected: `Pilot status: runnable`.

If this fails because API is down, inspect the log tail printed by `npm run bot:status`, fix the concrete error, and repeat Steps 1-4. Do not claim pilot readiness until the strict command exits `0`.

## Task 3: Verify Fresh Premium Supply

**Files:**
- Runtime reads/writes through API: `data/leads.json`
- Runtime reads/writes through API: `data/source-runs.json`
- Read: `scripts/pilot-preview.mjs`
- No manual edits to `data/*.json`.

- [ ] **Step 1: Trigger a full collect through the existing API**

Run:

```bash
curl -sS -X POST http://localhost:4310/admin/collect/all \
  -H 'content-type: application/json' \
  --data '{"excludeSourceIds":[]}' \
  | node -e "let s='';process.stdin.on('data',c=>s+=c);process.stdin.on('end',()=>{const p=JSON.parse(s); console.log(JSON.stringify({collected:p.collected,imported:p.imported,updated:p.updated,errors:p.errors?.length??0}, null, 2));})"
```

Expected: JSON summary with numeric `collected`, `imported`, `updated`, and `errors`. `errors` can be non-zero for optional sources, but required RU/expansion source errors must be handled before launch.

- [ ] **Step 2: Preview premium candidates without sending to Telegram**

Run:

```bash
npm run pilot:preview -- --details --limit 50
```

Expected: `Fresh qualified` is greater than `0` and items look like real retouch/photo-editing work. If it prints `No leads matched current filters`, the product is not ready to launch.

- [ ] **Step 3: Inspect source freshness**

Run:

```bash
npm run bot:status
```

Expected:

- `sourceFreshness freshLeadSources<=72h` is greater than `0`.
- `sourceQualifiedFreshness freshQualifiedLeadSources<=72h` is greater than `0`.
- `sourceErrors` are either optional or have a clear remediation.

- [ ] **Step 4: Inspect production fresh lead floors**

Run:

```bash
npm run production:readiness
```

Expected at this stage: production may still be blocked by runtime mode and feedback, but it must no longer be blocked by API down, missing source inspection, or zero fresh qualified leads. If it reports `fresh qualified leads below production floor`, fix source supply before continuing.

## Task 4: Tighten Premium Source Quality

**Files:**
- Read: `docs/FILTERS.md`
- Read: `apps/api/src/core/autopost.ts`
- Read: `.env`
- Possible safe config change through existing scripts or manual local env edit: `BOT_AUTO_POST_EXCLUDE_SOURCE_IDS`

- [ ] **Step 1: Verify excluded low-end source IDs**

Run:

```bash
npm run production:readiness
```

Expected: no blocker like `premium exclusion list misses low-end/RF-problem sources`.

- [ ] **Step 2: If the exclusion blocker appears, restore the default premium exclusions**

Set `BOT_AUTO_POST_EXCLUDE_SOURCE_IDS` in the project env to exactly:

```dotenv
BOT_AUTO_POST_EXCLUDE_SOURCE_IDS=upwork-photo-jobs,fiverr-photo-briefs,freelancer-projects,guru-photo-retouch-jobs,truelancer-photo-editing,peopleperhour-image-editing,workana-photo-editing,designcrowd-photoshop-jobs,onlinejobsph-photo-jobs
```

Do not print any other `.env` values.

- [ ] **Step 3: Restart the bot after runtime env changes**

Run:

```bash
npm run bot:restart
sleep 20
npm run bot:status
```

Expected:

- `running=true`.
- `API OK`.
- `autoPostPremiumExcludedSources` may appear in diagnostics, proving low-end sources are being filtered from premium send candidates.

- [ ] **Step 4: Confirm premium preview still has quality leads**

Run:

```bash
npm run pilot:preview -- --details --limit 50
```

Expected: preview is not dominated by low-price global marketplace noise, generic design, video, photography gigs, or seller-account tasks.

## Task 5: Configure One Strong Expansion Path

**Files:**
- Read: `docs/SOURCES.md`
- Read: `docs/FEED_BRIDGES.md`
- Read: `docs/THREADS.md`
- Write through safe helper only: `.env`
- Runtime reads: `/sources`

- [ ] **Step 1: Show current expansion setup without secrets**

Run:

```bash
npm run sources:setup
npm run sources:configure -- --source all --dry-run
npm run sources:fat-check -- --config-only
```

Expected: missing sources are listed by required env variable names only. Secret values are not printed.

- [ ] **Step 2: Prefer a custom feed bridge if no paid API keys are available**

If there is a compliant RSS/Atom/JSON feed or automation-generated project file, configure it with:

```bash
npm run sources:configure -- --source custom
```

Expected: the helper prompts for `CUSTOM_RETOUCH_FEED_URLS` and writes it without printing unrelated env values.

- [ ] **Step 3: Prefer Brave as the first paid search API if a key is available**

If `BRAVE_SEARCH_API_KEY` is available in the shell, run:

```bash
npm run sources:configure -- --source brave --set BRAVE_SEARCH_API_KEY
npm run search:validate -- --source brave
npm run sources:fat-check -- --source brave
```

Expected: Brave moves from `MISSING` or `waiting` to ready/collectable and returns either relevant leads or a clear zero-result status.

- [ ] **Step 4: Add Firecrawl only if the budget accepts credit usage**

If `FIRECRAWL_API_KEY` is available in the shell, run:

```bash
npm run sources:configure -- --source firecrawl --set FIRECRAWL_API_KEY
npm run search:validate -- --source firecrawl
npm run sources:fat-check -- --source firecrawl
```

Expected: Firecrawl moves to ready/collectable and does not become a high-error source.

- [ ] **Step 5: Re-check source readiness**

Run:

```bash
npm run sources:fat-check
npm run bot:status
npm run production:readiness
```

Expected: production readiness shows at least one ready expansion source or a deliberate event/custom feed path. If all expansion sources remain waiting, the product is not ready for the paid launch defined by the spec.

## Task 6: Validate Feedback Evidence

**Files:**
- Runtime reads/writes: `data/lead-feedback.jsonl`
- Runtime reads: `data/leads.json`
- Read: `apps/api/src/scripts/feedbackSummary.ts`
- No manual edits to feedback JSONL.

- [ ] **Step 1: Inspect current feedback state**

Run:

```bash
npm run feedback:summary -- --production --review-limit 20
```

Expected: report shows events, source coverage, good/negative mix, and pending delivered leads for review.

- [ ] **Step 2: Review delivered leads in Telegram**

In the admin Telegram chat, run:

```text
/feedback_queue 20
```

Expected: bot sends up to 20 delivered leads with feedback buttons: `Ок`, `Не ретушь`, `Съемка`, `Дизайн`, `Старое`, `Спам`.

- [ ] **Step 3: Mark feedback honestly**

For each delivered lead, press the matching feedback button. Use `Ок` only for leads a retoucher could realistically act on. Use negative reasons for old, off-topic, low-quality, or wrong-category leads.

Expected: feedback events are written to `data/lead-feedback.jsonl` by the running API.

- [ ] **Step 4: Re-run feedback summary**

Run:

```bash
npm run feedback:summary -- --production --review-limit 20
```

Expected:

- `events` reaches at least `20`.
- source coverage reaches at least `3`.
- good rate is at or above the configured production floor.

If good rate is below the floor, disable or exclude the noisy sources surfaced by the feedback summary and repeat Task 3 and Task 4.

## Task 7: Verify Production Runtime Path

**Files:**
- Read: `Dockerfile`
- Read: `render.yaml`
- Read: `deploy/docker-compose.prod.yml`
- Read: `deploy/systemd/retouch-leads.service`
- Read: `deploy/env.production.example`
- Runtime writes: `data/bot-runtime.json`

- [ ] **Step 1: Choose the first production runtime**

Use one of these options:

```text
Option A: Render Blueprint / managed always-on container
Option B: VPS Docker Compose using deploy/docker-compose.prod.yml
Option C: VPS systemd using deploy/systemd/retouch-leads.service
Option D: server Mac with installed LaunchAgent and sleep handled outside the project
```

Expected: choose one real always-on runtime. A normal laptop session does not satisfy production readiness.

- [ ] **Step 2: Run container preflight for container/Render/VPS Docker**

Run:

```bash
npm run deploy:preflight:container
```

Expected: exits `0`, or prints concrete missing Docker/container prerequisites.

- [ ] **Step 3: Run VPS preflight for systemd**

Run this only for a systemd VPS target:

```bash
npm run deploy:preflight:vps
```

Expected: exits `0`, or prints concrete missing server prerequisites.

- [ ] **Step 4: Deploy with persistent data**

For Docker Compose on a server, run from the project root on that server:

```bash
cp deploy/env.production.example .env
mkdir -p data
docker compose -f deploy/docker-compose.prod.yml up -d --build
docker compose -f deploy/docker-compose.prod.yml exec retouch-leads npm run bot:status
docker compose -f deploy/docker-compose.prod.yml exec retouch-leads npm run production:readiness -- --strict
```

Expected:

- container starts,
- `/health` is reachable,
- bot runtime manifest says `mode=container container=yes`,
- production readiness exits `0` after source and feedback gates are satisfied.

## Task 8: Final Launch Gate

**Files:**
- Read all launch evidence from commands.
- No code changes unless a command identifies a concrete code defect.

- [ ] **Step 1: Run full pilot check**

Run:

```bash
npm run pilot:check
```

Expected: exits `0`. If it fails, fix the first failing command and rerun `npm run pilot:check`.

- [ ] **Step 2: Run strict production readiness**

Run:

```bash
npm run production:readiness -- --strict
```

Expected: exits `0` and prints `Production status: ready to sell cautiously`.

- [ ] **Step 3: Confirm live preview quality**

Run:

```bash
npm run pilot:preview -- --details --limit 20
```

Expected: fresh preview contains actionable retouch/photo-editing leads, not just historical items or low-value noise.

- [ ] **Step 4: Commit launch docs and any code/config-script changes if git becomes writable**

Run:

```bash
git status --short
git add docs/superpowers/specs/2026-06-23-retouch-leads-launch-ready-design.md docs/superpowers/plans/2026-06-23-retouch-leads-launch-ready.md
git commit -m "Add retouch leads launch readiness docs"
```

Expected if git is writable: commit succeeds. If `.git/index.lock` remains blocked by sandbox permissions, record that the working files are saved but not committed.

## Self-Review Notes

Spec coverage:

- Launch-ready definition maps to Task 2, Task 3, Task 6, Task 7, and Task 8.
- Source quality maps to Task 4 and Task 5.
- Runtime independence maps to Task 7.
- Feedback evidence maps to Task 6.
- Verification commands map to Task 1 and Task 8.

No planned step depends on private browser profiles, cookies, Keychain, global package installs, `sudo`, or files outside the current project.
