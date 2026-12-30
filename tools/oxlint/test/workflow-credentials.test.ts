// @effect-diagnostics nodeBuiltinImport:off -- This test reads the repository's GitHub workflow files from disk.
import { globSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { Predicate, Schema } from "effect";
import { describe, expect, it } from "vitest";

import { fenceMessage } from "./fixtures/fence-message.ts";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const YamlModule = Schema.Struct({
  parse: Schema.declare((value): value is (text: string) => Schema.Json =>
    Predicate.isFunction(value),
  ),
});

const { parse } = Schema.decodeUnknownSync(YamlModule)(
  createRequire(path.join(repoRoot, "package.json"))("yaml"),
);

const pullRequestSecrets = new Set<string>();

const pullRequestEvents = new Set(["pull_request", "pull_request_target", "merge_group"]);

const mainPushTerms = ["github.event_name == 'push'", "github.ref == 'refs/heads/master'"];

const mainOnlyPush = JSON.stringify({ branches: ["master"] });

const JsonRecord = Schema.Record(Schema.String, Schema.Json);

const JsonList = Schema.Array(Schema.Json);

const Condition = Schema.optional(Schema.Union([Schema.String, Schema.Boolean]));

const Step = Schema.Struct({
  env: Schema.optional(JsonRecord),
  uses: Schema.optional(Schema.String),
});

const Job = Schema.Struct({
  env: Schema.optional(JsonRecord),
  if: Condition,
  permissions: Schema.optional(Schema.Json),
  secrets: Schema.optional(Schema.Json),
  steps: Schema.optional(Schema.Array(Step)),
  uses: Schema.optional(Schema.String),
  with: Schema.optional(JsonRecord),
});

const Workflow = Schema.Struct({
  env: Schema.optional(JsonRecord),
  jobs: JsonRecord,
  on: Schema.Json,
  permissions: Schema.optional(Schema.Json),
});

type Json = Schema.Json;

type JobCondition = (typeof Job.Type)["if"];

const decodeWorkflow = Schema.decodeUnknownSync(Workflow);

const decodeJob = Schema.decodeUnknownSync(Job);

const isString = Schema.is(Schema.String);

const isList = Schema.is(JsonList);

const isRecord = Schema.is(JsonRecord);

const pinned = /^(?:\.\/|docker:\/\/[^@]+@sha256:[0-9a-f]{64}$|[\w.-]+\/[\w./-]+@[0-9a-f]{40}$)/u;

const openExpression = `\${{`;

const closeExpression = "}}";

const secretsContext = /(?<![\w.])secrets\b/giu;

const namedSecret =
  /^\s*(?:\.\s*(?<dotted>[a-z_][a-z0-9_-]*)|\[\s*['"](?<quoted>[a-z_][a-z0-9_-]*)['"]\s*\])/iu;

const remoteWrite = /remote:\s*r?w/iu;

interface Expression {
  readonly closed: boolean;
  readonly text: string;
}

const closingIndex = (text: string, start: number) => {
  let quoted = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (char === "'" && quoted && text[index + 1] === "'") {
      index += 1;
    } else if (char === "'") {
      quoted = !quoted;
    } else if (!quoted && text.startsWith(closeExpression, index)) {
      return index;
    }
  }

  return -1;
};

const scanExpressions = (text: string): readonly Expression[] => {
  const found: Expression[] = [];
  let open = text.indexOf(openExpression);

  while (open !== -1) {
    const start = open + openExpression.length;
    const end = closingIndex(text, start);

    if (end === -1) {
      return [...found, { closed: false, text: text.slice(start) }];
    }

    found.push({ closed: true, text: text.slice(start, end) });
    open = text.indexOf(openExpression, end + closeExpression.length);
  }

  return found;
};

const expressionsIn = (value: Json, key = ""): readonly Expression[] => {
  if (isString(value)) {
    const bodies = scanExpressions(value);

    return key === "if" ? [{ closed: true, text: value }, ...bodies] : bodies;
  }

  if (isList(value)) {
    return value.flatMap((item) => expressionsIn(item));
  }

  if (isRecord(value)) {
    return Object.entries(value).flatMap(([name, item]) => expressionsIn(item, name));
  }

  return key === "if" ? [{ closed: true, text: String(value) }] : [];
};

interface SecretUse {
  readonly dynamic: boolean;
  readonly names: readonly string[];
  readonly unterminated: boolean;
}

const secretUse = (value: Json): SecretUse => {
  const names: string[] = [];
  let dynamic = false;
  let unterminated = false;

  for (const { closed, text } of expressionsIn(value)) {
    unterminated ||= !closed;

    for (const match of text.matchAll(secretsContext)) {
      const rest = text.slice(match.index + match[0].length);
      const named = namedSecret.exec(rest)?.groups;
      const name = named?.dotted ?? named?.quoted;

      if (name === undefined) {
        dynamic = true;
      } else {
        names.push(name.toUpperCase());
      }
    }
  }

  return { dynamic, names, unterminated };
};

const touchesSecrets = (value: Json) => {
  const use = secretUse(value);

  return use.dynamic || use.unterminated || use.names.length > 0;
};

const outsidePullRequestAllowlist = (use: SecretUse) =>
  use.names.filter((name) => !pullRequestSecrets.has(name));

const eventsOf = (on: Json): readonly string[] => {
  if (isString(on)) {
    return [on];
  }

  if (isList(on)) {
    return on.filter(isString);
  }

  return isRecord(on) ? Object.keys(on) : [];
};

const pushFilter = (on: Json) => (isRecord(on) ? JSON.stringify(on.push ?? null) : "null");

const isMainPushGuard = (condition: JobCondition) => {
  const raw = String(condition ?? "").trim();

  const unwrapped =
    raw.startsWith(openExpression) && raw.endsWith(closeExpression)
      ? raw.slice(openExpression.length, -closeExpression.length)
      : raw;

  if (unwrapped.includes(openExpression) || unwrapped.includes(closeExpression)) {
    return false;
  }

  const text = unwrapped.replaceAll(/\s+/gu, " ").replaceAll('"', "'").toLowerCase();

  if (text.includes("||") || text.includes("!")) {
    return false;
  }

  const terms = text.split("&&").map((term) => term.trim());

  return (
    terms.length === mainPushTerms.length && mainPushTerms.every((term) => terms.includes(term))
  );
};

const readOnlyPermissions = (permissions: Json | undefined) =>
  permissions === undefined ||
  permissions === "read-all" ||
  (isRecord(permissions) &&
    Object.values(permissions).every((level) => level === "read" || level === "none"));

const envSecretFailures = (file: string, scope: string, env: typeof JsonRecord.Type | undefined) =>
  Object.entries(env ?? {}).flatMap(([name, value]) =>
    touchesSecrets(value)
      ? [
          `${file} gives \`${name}\` from secrets in ${scope} env. Every step of the job, including installed dependencies and pull request code, can read it. Fix: move \`${name}\` into the \`env\` of the one step that needs it.`,
        ]
      : [],
  );

const pullRequestJobFailures = (
  file: string,
  jobName: string,
  raw: Json,
  job: typeof Job.Type,
  workflowEnv: typeof JsonRecord.Type | undefined,
) => {
  const failures: string[] = [];
  const use = secretUse(raw);
  const where = `${file} job ${jobName}`;

  for (const name of new Set(outsidePullRequestAllowlist(use))) {
    failures.push(
      `${where} references \`secrets.${name}\` and can run on a pull request. GitHub sends every secret a job references to the runner when the job starts, before any step \`if:\` runs, so pull request code can read it. Fix: move the step into a job whose \`if:\` is \`github.event_name == 'push' && github.ref == 'refs/heads/master'\`.`,
    );
  }

  if (use.dynamic) {
    failures.push(
      `${where} reads the secrets context dynamically and can run on a pull request. An index such as \`toJSON(secrets)\` or \`secrets[expr]\` can reach any secret, and its target can't be checked. Fix: name each secret literally, as in \`secrets.GITHUB_TOKEN\`.`,
    );
  }

  if (use.unterminated) {
    failures.push(
      `${where} has an expression that opens with \`\${{\` and never closes, and can run on a pull request. Its secret references can't be read, so the check fails closed. Fix: close the expression with \`}}\`.`,
    );
  }

  if (job.secrets !== undefined) {
    failures.push(
      `${where} passes secrets to a called workflow and can run on a pull request. The called workflow runs with them on the same pull request code. Fix: remove \`secrets:\` from \`${jobName}\`, or guard the job with \`github.event_name == 'push' && github.ref == 'refs/heads/master'\`.`,
    );
  }

  if (job.uses !== undefined && job.with !== undefined) {
    failures.push(
      `${where} passes inputs to a called workflow and can run on a pull request. The inputs are outside this test's view of the called workflow. Fix: remove \`with:\` from \`${jobName}\`, or guard the job with \`github.event_name == 'push' && github.ref == 'refs/heads/master'\`.`,
    );
  }

  if (!readOnlyPermissions(job.permissions)) {
    failures.push(
      `${where} widens its token permissions to ${JSON.stringify(job.permissions)} and can run on a pull request. Pull request code would hold a token that writes to the repository. Fix: set \`permissions\` in \`${jobName}\` to \`read\` or \`none\` values only.`,
    );
  }

  const turboCache = [workflowEnv, job.env, ...(job.steps ?? []).map((step) => step.env)]
    .flatMap((env) => Object.entries(env ?? {}))
    .flatMap(([name, value]) =>
      name.toUpperCase() === "TURBO_CACHE" ? [JSON.stringify(value)] : [],
    );

  for (const value of turboCache.filter((cache) => remoteWrite.test(cache))) {
    failures.push(
      `${where} sets \`TURBO_CACHE\` to ${value} and can run on a pull request. Pull request runs read the remote cache; they never upload to it. Fix: set \`TURBO_CACHE: local:rw,remote:r\` in \`${jobName}\`.`,
    );
  }

  return failures;
};

const auditWorkflow = (file: string, source: string) => {
  const workflow = decodeWorkflow(parse(source));

  const events = eventsOf(workflow.on);

  const pullRequests = events.some((event) => pullRequestEvents.has(event));

  const pushOnlyMain = pushFilter(workflow.on) === mainOnlyPush;

  const failures: string[] = [];

  if (JSON.stringify(workflow.permissions) !== JSON.stringify({ contents: "read" })) {
    failures.push(
      `${file} sets top-level permissions to ${JSON.stringify(workflow.permissions ?? null)}. A wider default token lets every job write to the repository. Fix: set \`permissions: { contents: read }\` at the top of \`${file}\` and grant more inside the one job that needs it.`,
    );
  }

  failures.push(...envSecretFailures(file, "workflow-level", workflow.env));

  for (const [jobName, raw] of Object.entries(workflow.jobs)) {
    const job = decodeJob(raw);

    const uses = [
      ...(job.uses === undefined ? [] : [job.uses]),
      ...(job.steps ?? []).flatMap((step) => (step.uses === undefined ? [] : [step.uses])),
    ];

    for (const ref of uses.filter((value) => !pinned.test(value))) {
      failures.push(
        `${file} job ${jobName} uses \`${ref}\`, which is not pinned to a commit. Whoever controls that tag or branch can move it to new code that runs with this job's token. Fix: replace the ref with its full 40-character commit SHA and keep the tag in a trailing \`# vX\` comment.`,
      );
    }

    failures.push(...envSecretFailures(file, `job ${jobName}`, job.env));

    const guarded = isMainPushGuard(job.if);

    if (pullRequests && !guarded) {
      failures.push(...pullRequestJobFailures(file, jobName, raw, job, workflow.env));
    }

    const use = secretUse(raw);

    const privileged =
      outsidePullRequestAllowlist(use).length > 0 ||
      use.dynamic ||
      use.unterminated ||
      job.secrets !== undefined;

    if (privileged && events.includes("push") && !(pushOnlyMain && guarded)) {
      failures.push(
        `${file} job ${jobName} holds a secret outside the pull request allowlist on a push trigger that is not limited to \`master\` by both \`on.push\` and the job guard. Worker branches live in this repository, so a push to one would run unreviewed code with that secret. Fix: set \`on.push\` to \`branches: [master]\` and guard the job with \`if: github.event_name == 'push' && github.ref == 'refs/heads/master'\`.`,
      );
    }
  }

  return failures;
};

const workflowFiles = globSync(".github/workflows/*.{yml,yaml}", {
  cwd: repoRoot,
}).toSorted();

const sourceOf = (file: string) => readFileSync(path.join(repoRoot, file), "utf-8");

const expression = (body: string) => `\${{ ${body} }}`;

const checkout = "actions/checkout@11d5960a326750d5838078e36cf38b85af677262";

const pullRequestWorkflow = (job: string, top = "permissions:\n  contents: read\n") =>
  `on:\n  pull_request:\n${top}jobs:\n  check:\n    runs-on: ubuntu-latest\n${job}    steps:\n      - uses: ${checkout}\n`;

const expectFenceMessages = (failures: readonly string[]) => {
  for (const failure of failures) {
    expect(fenceMessage(failure), failure).toBeDefined();
  }
};

describe("GitHub workflow credentials", () => {
  it("finds the repository's workflows", () => {
    expect(workflowFiles).toContain(".github/workflows/ci.yml");
  });

  it.each(workflowFiles)(
    "%s keeps a read-only default token, pinned actions and no env secrets",
    (file) => {
      const failures = auditWorkflow(file, sourceOf(file));

      expectFenceMessages(failures);
      expect(failures).toStrictEqual([]);
    },
  );

  it("passes a read-only, pinned pull request workflow", () => {
    expect(auditWorkflow("ok.yml", pullRequestWorkflow(""))).toStrictEqual([]);
  });

  it.each([
    {
      name: "a write-all default token",
      source: pullRequestWorkflow("", "permissions: write-all\n"),
      fails: "sets top-level permissions",
    },
    {
      name: "a pull request job that widens its token",
      source: pullRequestWorkflow("    permissions:\n      contents: write\n"),
      fails: "widens its token permissions",
    },
    {
      name: "an action pinned to a tag",
      source: pullRequestWorkflow("").replace(checkout, "actions/checkout@v4"),
      fails: "`actions/checkout@v4`, which is not pinned",
    },
    {
      name: "a secret in job env",
      source: pullRequestWorkflow(`    env:\n      TOKEN: ${expression("secrets.NPM_TOKEN")}\n`),
      fails: "gives `TOKEN` from secrets in job check env",
    },
    {
      name: "a dynamic secrets read on a pull request",
      source: pullRequestWorkflow(
        `    steps:\n      - run: echo ${expression("toJSON(secrets)")}\n`,
      ).replace(`    steps:\n      - uses: ${checkout}\n`, ""),
      fails: "reads the secrets context dynamically",
    },
  ])("fails on $name", ({ fails, source }) => {
    const failures = auditWorkflow("plant.yml", source);

    expectFenceMessages(failures);
    expect(failures.join("\n")).toContain(fails);
  });
});
