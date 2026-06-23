#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const defaultOutput = "artifacts/retouch-leads-launch-report.md";

const checks = [
  {
    label: "Pilot check",
    command: "npm",
    args: ["run", "pilot:check"],
    passLabel: "Pilot"
  },
  {
    label: "Production readiness",
    command: "npm",
    args: ["run", "production:readiness", "--", "--strict"],
    passLabel: "Production"
  },
  {
    label: "Feedback evidence",
    command: "npm",
    args: ["run", "feedback:summary", "--", "--production", "--review-limit", "20"],
    passLabel: "Feedback"
  },
  {
    label: "Source policy",
    command: "npm",
    args: ["run", "sources:policy-audit"],
    passLabel: "Source policy"
  },
  {
    label: "Fat source config",
    command: "npm",
    args: ["run", "sources:fat-check", "--", "--config-only"],
    passLabel: "Fat source config"
  },
  {
    label: "Post-deploy acceptance plan",
    command: "npm",
    args: ["run", "deploy:verify", "--", "--print-plan", "--mode", "container"],
    passLabel: "Deploy verify plan"
  }
];

function printable(check) {
  return [check.command, ...check.args].join(" ");
}

function parseArgs(argv) {
  const result = {
    output: defaultOutput,
    printPlan: false,
    fixture: undefined
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--print-plan") {
      result.printPlan = true;
      continue;
    }

    if (arg === "--output") {
      const value = argv[index + 1];
      if (!value) {
        throw new Error("--output requires a path");
      }
      result.output = value;
      index += 1;
      continue;
    }

    if (arg.startsWith("--output=")) {
      result.output = arg.slice("--output=".length);
      continue;
    }

    if (arg === "--fixture") {
      const value = argv[index + 1];
      if (!value) {
        throw new Error("--fixture requires a JSON path");
      }
      result.fixture = value;
      index += 1;
      continue;
    }

    if (arg.startsWith("--fixture=")) {
      result.fixture = arg.slice("--fixture=".length);
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      result.help = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return result;
}

function toRelativePath(path) {
  return path.split(sep).join("/");
}

function ensureInsideProject(path, label) {
  const absolutePath = isAbsolute(path) ? resolve(path) : resolve(root, path);
  const projectRelativePath = relative(root, absolutePath);

  if (
    projectRelativePath === "" ||
    projectRelativePath === ".." ||
    projectRelativePath.startsWith(`..${sep}`) ||
    isAbsolute(projectRelativePath)
  ) {
    throw new Error(`${label} must be inside the project directory`);
  }

  return {
    absolutePath,
    relativePath: toRelativePath(projectRelativePath)
  };
}

function printPlan() {
  const lines = [
    "Production launch report plan",
    "",
    "This command does not deploy, restart, write env files, or change runtime data.",
    "",
    ...checks.map((check, index) => `${index + 1}. ${printable(check)}`),
    "",
    `Default output: ${defaultOutput}`
  ];

  console.log(lines.join("\n"));
}

function printHelp() {
  console.log(
    [
      "Usage: node scripts/production-report.mjs [--output <path>] [--print-plan]",
      "",
      "Generates a markdown launch report from read-only readiness commands."
    ].join("\n")
  );
}

function loadFixture(path) {
  if (!path) {
    return undefined;
  }

  return JSON.parse(readFileSync(resolve(path), "utf8"));
}

function runCheck(check, fixture) {
  const command = printable(check);
  const fixtureResult = fixture?.[command];

  if (fixtureResult) {
    return {
      ...check,
      command,
      status: Number(fixtureResult.status ?? 0),
      stdout: String(fixtureResult.stdout ?? ""),
      stderr: String(fixtureResult.stderr ?? "")
    };
  }

  const result = spawnSync(check.command, check.args, {
    cwd: root,
    encoding: "utf8",
    shell: false
  });

  return {
    ...check,
    command,
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? ""
  };
}

function redact(value) {
  return value
    .replace(/\b([A-Z0-9_]*(?:TOKEN|SECRET|KEY|PASSWORD)[A-Z0-9_]*)=([^\s]+)/g, "$1=[redacted]")
    .replace(/\b(sk-[A-Za-z0-9_-]{8,})\b/g, "[redacted-api-key]");
}

function statusWord(result) {
  return result.status === 0 ? "PASS" : "BLOCKED";
}

function extractBlockers(stdout) {
  const lines = stdout.split(/\r?\n/);
  const blockers = [];
  let inBlockers = false;

  for (const line of lines) {
    if (/^Blockers:\s*\d+/i.test(line)) {
      inBlockers = true;
      continue;
    }

    if (inBlockers && /^(Warnings|Next actions|Production status|Pilot status):/i.test(line)) {
      inBlockers = false;
    }

    if (inBlockers) {
      const match = line.match(/^\s*-\s+(.+)/);
      if (match) {
        blockers.push(match[1].trim());
      }
    }
  }

  return blockers;
}

function artifactLine(path) {
  const absolutePath = resolve(root, path);
  if (!existsSync(absolutePath)) {
    return `- ${path}: missing`;
  }

  const size = statSync(absolutePath).size;
  return `- ${path}: present (${size} bytes)`;
}

function summarize(results) {
  const byCommand = new Map(results.map((result) => [result.command, result]));
  const pilot = byCommand.get("npm run pilot:check");
  const production = byCommand.get("npm run production:readiness -- --strict");
  const feedback = byCommand.get("npm run feedback:summary -- --production --review-limit 20");
  const sourcePolicy = byCommand.get("npm run sources:policy-audit");

  return {
    pilot: pilot?.status === 0 ? "PASS" : "BLOCKED",
    production: production?.status === 0 ? "PASS" : "BLOCKED",
    feedback: feedback?.status === 0 ? "PASS" : "BLOCKED",
    sourcePolicy: sourcePolicy?.status === 0 ? "PASS" : "BLOCKED",
    productionBlockers: production ? extractBlockers(production.stdout) : []
  };
}

function buildReport(results) {
  const summary = summarize(results);
  const generatedAt = new Date().toISOString();
  const lines = [
    "# Retouch Leads Launch Report",
    "",
    `Generated: ${generatedAt}`,
    "",
    "## Verdict",
    "",
    `- Pilot: ${summary.pilot}`,
    `- Production: ${summary.production}`,
    `- Feedback: ${summary.feedback}`,
    `- Source policy: ${summary.sourcePolicy}`,
    "",
    "## Remaining Production Blockers",
    "",
    ...(summary.productionBlockers.length > 0
      ? summary.productionBlockers.map((blocker) => `- ${blocker}`)
      : ["- none"]),
    "",
    "## Transfer Artifacts",
    "",
    artifactLine("artifacts/retouch-leads-deploy-bundle.tar.gz"),
    artifactLine("artifacts/retouch-leads-data-snapshot.tar.gz"),
    "",
    "## Command Evidence",
    ""
  ];

  for (const result of results) {
    lines.push(`### ${result.label}`);
    lines.push("");
    lines.push(`Command: \`${result.command}\``);
    lines.push(`Status: ${statusWord(result)} (${result.status})`);
    lines.push("");
    lines.push("```text");
    lines.push(redact([result.stdout, result.stderr].filter(Boolean).join("\n")).trim() || "(no output)");
    lines.push("```");
    lines.push("");
  }

  return `${lines.join("\n")}\n`;
}

try {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (args.printPlan) {
    printPlan();
    process.exit(0);
  }

  const output = ensureInsideProject(args.output, "output");
  const fixture = loadFixture(args.fixture);
  const results = checks.map((check) => runCheck(check, fixture));
  const report = buildReport(results);

  mkdirSync(dirname(output.absolutePath), { recursive: true });
  writeFileSync(output.absolutePath, report);

  console.log(`Production launch report written: ${output.relativePath}`);
  console.log(`Production: ${summarize(results).production}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
