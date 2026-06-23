# Retouch Leads Launch-Ready Design

## Purpose

Bring the retouch lead bot from a local MVP/pilot to a working product that can be launched for paid retoucher access.

The target is not a public website or a broad scraping experiment. The target is a closed Telegram-first product that sends fresh, qualified retouch/photo-editing leads from Russian and higher-paying foreign sources, while keeping cheap or noisy marketplaces out of the premium autopost feed.

## Current Evidence

The current codebase already has a usable product shape:

- Fastify API in `apps/api`.
- Telegram bot in `apps/bot`.
- React/Vite admin web app in `apps/web`.
- Source connectors, scoring, dedupe, autoposting, feedback, source diagnostics, and runtime readiness scripts.
- Docker, Render, Docker Compose, systemd, and production runner artifacts.

Recent local checks showed:

- `npm run typecheck` passes.
- `npm test` passes.
- Source list audit and portable runtime artifact checks pass.
- Local runtime was not live: API was down and the bot stack process was not running.
- `pilot:readiness` was not ready because API/bot were down.
- `production:readiness` was not ready because independent runtime was not confirmed, API was down, feedback evidence was too low, and live sources/autopost diagnostics could not be inspected.
- The local lead store contained thousands of historical leads, but no fresh premium sendable leads from the last 72 hours at the time of the audit.
- The configured "fat" expansion sources were all waiting for access or feed configuration: Upwork, Fiverr, custom feeds, Brave, Firecrawl, Threads, Adzuna, Jooble, and SuperJob.

## Definition Of Ready

The bot is launch-ready only when these gates are true in the current environment:

1. `npm run pilot:readiness -- --strict` passes.
2. API health is reachable at the configured `API_URL`.
3. The Telegram bot is running with `BOT_DRY_RUN=false`.
4. The delivery destination is configured through allowed users or a target chat.
5. Autoposting is enabled and runtime diagnostics can be inspected.
6. There are fresh premium sendable leads from the last 72 hours.
7. Low-quality or low-paying sources are excluded from premium autopost.
8. Feedback evidence reaches at least the configured production floor, currently 20 judged delivered leads across at least 3 sources with good rate at or above `PRODUCTION_MIN_FEEDBACK_GOOD_RATE`.
9. A real production runtime is confirmed: VPS, container, Render-style managed container, or explicitly installed server Mac LaunchAgent.
10. `npm run production:readiness -- --strict` passes. If it still reports external source or feedback gaps, the product remains pre-launch until those gaps are closed or the launch scope is explicitly reduced.

Tests alone do not prove launch readiness. A green typecheck and green unit test suite only prove that the code is internally consistent. Launch readiness requires live runtime, fresh leads, Telegram delivery, feedback, and source quality evidence.

## Product Scope

### In Scope

- Keep Telegram bot as the primary retoucher interface.
- Keep the web app as an admin/operator surface.
- Keep the current API/source/scoring architecture.
- Restore a live local or server runtime and make readiness scripts green.
- Audit live source freshness and current source errors.
- Ensure premium autopost excludes cheap or noisy marketplaces.
- Enable at least one practical expansion path for stronger leads:
  - `custom-retouch-feeds`,
  - webhook/email ingest,
  - Brave Search,
  - Firecrawl Search,
  - Threads keyword search,
  - SuperJob/Adzuna/Jooble where keys are available,
  - Upwork/Fiverr feed bridges where compliant account/feed access exists.
- Collect and use feedback evidence before selling this as a high-value subscription.

### Out Of Scope For This Launch Design

- Rewriting storage from JSON files to a database.
- Building a public marketing website.
- Scraping private accounts, browser profiles, cookies, or closed services without explicit access.
- Treating cheap global marketplaces as premium lead supply just because they produce many items.
- Claiming complete coverage of every Russian and foreign source without live validation.

## Architecture

The existing architecture stays in place:

```text
Source -> Connector/Ingest -> RawLead -> Normalization -> Dedupe -> Scoring -> Lead Store -> Bot/Web
```

### API

`apps/api` remains responsible for:

- source registry and collection,
- webhook/email ingest,
- lead normalization,
- deduplication,
- scoring,
- lead storage,
- source run status,
- feedback metrics,
- readiness diagnostics.

### Bot

`apps/bot` remains responsible for:

- user-facing Telegram commands,
- whitelist/access checks,
- `/latest`,
- scheduled autoposting,
- admin diagnostics,
- source setup guidance,
- feedback queue,
- inline actions such as open, claim, reject, and hide.

### Web

`apps/web` remains an admin/operator surface for viewing and filtering leads. It is not the launch-critical retoucher UX.

### Runtime

For a pilot, local `npm run bot:start` is acceptable.

For paid launch, the runtime must be independent of a normal laptop session:

- VPS/systemd,
- VPS/container,
- Render or comparable always-on container hosting,
- or a Mac intentionally configured as a server with installed LaunchAgent and sleep handled outside this project.

The runtime must preserve `data/` on a persistent disk or volume while JSON storage remains in use.

## Source Strategy

The source strategy is quality-first:

- Russian sources are important for practical local demand and Telegram/job-board coverage.
- Foreign sources are useful only when they can produce higher-paying work or serious job-board style opportunities.
- Cheap, noisy, or country-restricted marketplaces can stay available for research, but should not auto-post to paid subscribers.

### Premium Autopost Rule

Premium autopost must include only leads that:

- have a direct retouch/photo-editing signal,
- are fresh enough for action,
- pass the configured minimum score,
- are not already announced,
- are not from excluded low-quality source IDs,
- are not off-topic roles such as photographer, video editor, designer, SMM, product card designer, seller account helper, or AI image manipulation without real retouch context.

### Waiting Sources

Sources that require keys, feed URLs, or external bridges must remain `waiting` until configured. They count as implemented code paths, but not as launch coverage.

Examples:

- Brave requires `BRAVE_SEARCH_API_KEY`.
- Firecrawl requires `FIRECRAWL_API_KEY`.
- Threads requires `THREADS_ACCESS_TOKEN`.
- Upwork requires `UPWORK_FEED_URLS`.
- Fiverr requires `FIVERR_BRIEFS_FEED_URLS`.
- Custom feeds require `CUSTOM_RETOUCH_FEED_URLS`.
- Adzuna requires `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`.
- Jooble requires `JOOBLE_API_KEY`.
- SuperJob requires `SUPERJOB_API_APP_ID`.

## Data Flow

1. The runtime collects from fast, market, and expansion sources on configured intervals.
2. Each connector returns `RawLead` records or a clear waiting/error state.
3. API normalizes and deduplicates leads.
4. Scoring identifies likely retouch/photo-editing work and rejects off-topic work.
5. Bot autopost selects only fresh, unannounced, premium-eligible leads.
6. Retouchers receive Telegram cards with direct action buttons.
7. Admin feedback marks delivered leads as good or rejected for concrete reasons.
8. Readiness scripts use runtime, source, lead, and feedback state to decide whether the system is launch-ready.

## Error Handling

Readiness checks must stay strict:

- API down blocks pilot and production readiness.
- Dead bot process blocks pilot and production readiness.
- Stale runtime manifest blocks trust in current code.
- Missing Telegram destination blocks delivery readiness.
- No fresh sendable leads blocks launch readiness.
- Too little feedback blocks expensive subscription readiness.
- Waiting sources are warnings unless the launch plan depends on them.
- Source errors must be visible in `/sources`, `/source_admin`, CLI readiness, and logs.

## Implementation Stages

### Stage 1: Restore Live Pilot

Goal: prove the bot works now, locally or on the selected runtime.

Actions:

- Start or restart the bot stack.
- Confirm API health.
- Confirm Telegram destination and `BOT_DRY_RUN=false`.
- Run strict pilot readiness.
- Inspect autopost diagnostics and current source status.

Exit criteria:

- `npm run pilot:readiness -- --strict` passes.
- `npm run bot:status` shows running stack, reachable API, and valid runtime manifest.

### Stage 2: Fresh Lead Supply

Goal: prove there are actionable leads today, not only historical database entries.

Actions:

- Run source collection and preview.
- Identify sources that produce fresh qualified leads.
- Identify sources that error or produce only stale/noisy leads.
- Keep waiting sources separate from broken sources.

Exit criteria:

- Fresh premium sendable leads exist within the configured age window.
- `pilot:preview -- --details` shows useful leads without sending to retouchers.

### Stage 3: Premium Quality Filter

Goal: make the paid feed useful, not just busy.

Actions:

- Verify `BOT_AUTO_POST_EXCLUDE_SOURCE_IDS` covers cheap/noisy sources.
- Check off-topic filters against current source output.
- Keep high-volume low-value sources out of subscriber autopost.
- Use feedback categories to tune exclusions.

Exit criteria:

- Premium candidates come from sources and tasks that fit paid retoucher value.
- Known cheap/noisy sources are not sent automatically.

### Stage 4: Expansion Source Setup

Goal: add stronger lead channels without unsafe scraping.

Actions:

- Prefer `custom-retouch-feeds` or webhook/email ingest when external automation can provide clean leads.
- Add Brave or Firecrawl if API keys are available and costs are acceptable.
- Add Threads if token permissions are available.
- Add job API sources only when their keys are available.
- Keep Upwork/Fiverr as feed bridges, not unauthorized account scraping.

Exit criteria:

- At least one expansion path is `ready`, collectable, and represented in diagnostics, or the first paid launch explicitly starts with currently working no-key sources plus manual/import bridges.

### Stage 5: Feedback Evidence

Goal: prove quality with actual delivered leads.

Actions:

- Use `/feedback_queue 20` or `npm run feedback:summary -- --production --review-limit 20`.
- Mark delivered leads as good or concrete negative reasons.
- Use low-quality feedback to adjust source exclusions.

Exit criteria:

- Feedback count reaches the configured production floor.
- Feedback spans enough sources to avoid overfitting to one feed.

### Stage 6: Production Runtime

Goal: make the bot independent from a normal Mac session.

Actions:

- Choose container/Render/VPS/systemd/server Mac runtime.
- Ensure `data/` persistence.
- Start production runner.
- Set `PRODUCTION_RUNTIME_MODE` only after the runtime is actually running in that mode.
- Re-run production readiness from that runtime.

Exit criteria:

- Runtime manifest confirms expected mode.
- `npm run production:readiness -- --strict` passes. Any remaining readiness blockers keep the product in pre-launch status.

## Verification Commands

Use these commands as the main evidence set:

```bash
npm run typecheck
npm test
npm run sources:audit
npm run sources:configure:test
npm run sources:fat-check -- --config-only
npm run runtime:portable-check
npm run bot:launch-agent:check
npm run pilot:readiness -- --strict
npm run production:readiness -- --strict
```

For live review:

```bash
npm run bot:status
npm run pilot:preview -- --details
npm run feedback:summary -- --production --review-limit 20
```

For source setup:

```bash
npm run sources:setup
npm run sources:connect-search -- --dry-run
npm run sources:fat-check
```

## Launch Decision

The current product should be described as:

- codebase: mostly assembled,
- tests: passing,
- local runtime at audit time: not running,
- pilot readiness at audit time: not ready,
- production readiness at audit time: not ready,
- next required work: restore runtime, validate fresh leads, configure at least one strong expansion path or manual/import bridge, gather feedback, and deploy to an independent runtime.

The launch decision becomes "ready" only when the current state proves the readiness gates above, not when the implementation merely contains the right modules.
