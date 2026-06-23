import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { LeadStore } from "../storage/leadStore.js";

type FeedbackAction = "good" | "not_retouch" | "shooting" | "design" | "old" | "spam";

type FeedbackEvent = {
  leadId?: string;
  action?: string;
};

const projectRoot = process.env.INIT_CWD ?? process.cwd();
const inheritedEnv = { ...process.env };

for (const envFile of [resolve(projectRoot, ".env"), resolve(projectRoot, ".env.local")]) {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

Object.assign(process.env, inheritedEnv);

const feedbackFile = resolve(projectRoot, process.env.LEAD_FEEDBACK_FILE ?? "data/lead-feedback.jsonl");
const leadStoreFile = resolve(projectRoot, process.env.LEAD_STORE_FILE ?? "data/leads.json");
const validActions = new Set<FeedbackAction>(["good", "not_retouch", "shooting", "design", "old", "spam"]);
const rejectActions = new Set<FeedbackAction>(["not_retouch", "shooting", "design", "old", "spam"]);

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));

  if (direct) {
    return direct.slice(prefix.length).trim() || undefined;
  }

  const index = process.argv.indexOf(`--${name}`);
  const next = index >= 0 ? process.argv[index + 1] : undefined;
  return next && !next.startsWith("--") ? next.trim() || undefined : undefined;
}

function argValues(name: string): string[] {
  const values: string[] = [];
  const prefix = `--${name}=`;

  for (let index = 0; index < process.argv.length; index += 1) {
    const arg = process.argv[index];

    if (arg.startsWith(prefix)) {
      values.push(arg.slice(prefix.length));
      continue;
    }

    if (arg === `--${name}`) {
      const next = process.argv[index + 1];

      if (next && !next.startsWith("--")) {
        values.push(next);
      }
    }
  }

  return values
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
}

function feedbackActionLabel(action: FeedbackAction): string {
  const labels: Record<FeedbackAction, string> = {
    good: "подходит",
    not_retouch: "не ретушь",
    shooting: "съемка",
    design: "дизайн",
    old: "старое",
    spam: "спам"
  };

  return labels[action];
}

function readFeedbackEvents(): FeedbackEvent[] {
  if (!existsSync(feedbackFile)) {
    return [];
  }

  return readFileSync(feedbackFile, "utf8")
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as FeedbackEvent];
      } catch {
        return [];
      }
    })
    .filter((event) => event.leadId && event.action);
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function main() {
  const leadIds = [...new Set(argValues("lead-id"))];
  const actionValue = argValue("action");
  const reviewer = argValue("reviewer") ?? "manual-admin";
  const createdAt = argValue("now") ?? new Date().toISOString();

  if (leadIds.length === 0) {
    fail("missing required argument: --lead-id");
  }

  if (!actionValue || !validActions.has(actionValue as FeedbackAction)) {
    fail("invalid --action; use one of: good, not_retouch, shooting, design, old, spam");
  }

  const action = actionValue as FeedbackAction;
  const existingFeedback = readFeedbackEvents();
  const store = new LeadStore(leadStoreFile, { saveChangedOnLoad: false });
  const leads = leadIds.map((leadId) => ({ leadId, lead: store.get(leadId) }));

  for (const leadId of leadIds) {
    if (existingFeedback.some((event) => event.leadId === leadId)) {
      fail(`feedback already exists for lead ${leadId}`);
    }
  }

  for (const { leadId, lead } of leads) {
    if (!lead) {
      fail(`lead not found: ${leadId}`);
    }
  }

  const nextStatus = rejectActions.has(action) ? "rejected" : "unchanged";

  for (const { leadId, lead } of leads) {
    if (!lead) {
      fail(`lead not found: ${leadId}`);
    }

    if (rejectActions.has(action) && lead.status !== "rejected") {
      const updated = store.updateStatus(leadId, "rejected");

      if (!updated) {
        fail(`failed to update lead status: ${leadId}`);
      }
    }
  }

  mkdirSync(dirname(feedbackFile), { recursive: true });
  appendFileSync(
    feedbackFile,
    leadIds
      .map((leadId) =>
        JSON.stringify({
          leadId,
          action,
          label: feedbackActionLabel(action),
          reviewer,
          source: "cli",
          createdAt
        })
      )
      .join("\n") + "\n"
  );

  if (leadIds.length === 1) {
    console.log(`recorded feedback lead=${leadIds[0]} action=${action} status=${rejectActions.has(action) ? "rejected" : leads[0]?.lead?.status}`);
    return;
  }

  console.log(`recorded feedback count=${leadIds.length} action=${action} status=${nextStatus}`);

  for (const leadId of leadIds) {
    console.log(`  lead=${leadId}`);
  }
}

main();
