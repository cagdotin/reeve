import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect, FileSystem, Option, Path, Schema, pipe } from "effect";

import { migrationWritesPostings } from "../tools/oxlint/fence/postings-writes.ts";
import { mayHoldReact, reactIn } from "./react-stays-out.ts";
import { ChildProcessSpawner } from "effect/process";
import { runCommand } from "./run-command.ts";

class RuleCheckFailed extends Schema.TaggedError<RuleCheckFailed>()("RuleCheckFailed", {
  command: Schema.String,
  status: Schema.Finite,
  output: Schema.String,
}) {
  override get message(): string {
    return `\`${this.command}\` exited ${this.status}:\n${this.output}`;
  }
}

type FileFailure = Effect.Error<ReturnType<FileSystem.FileSystem["readDirectory"]>>;

interface CommandOutput {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

const Manifest = Schema.Record(Schema.String, Schema.Unknown).annotate({
  description: "A package.json, read for its dependency fields only.",
});

const DependencyMap = Schema.Record(Schema.String, Schema.String);

const decodeManifest = Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest));

const decodeDependencies = Schema.decodeUnknownOption(DependencyMap);

const GENERATED = [
  "packages/contract/src/routes.gen.ts",
  ".agents/skills/reeve/SKILL.md",
  "packages/engine/src/db/migrations.gen.ts",
];

const GENERATED_IN_SYNC = "generated files match their sources";

const MIGRATIONS = "packages/engine/drizzle";

const ACCOUNTS_TAB_DIALOGS = new Set([
  "apps/web/src/payees/components/DeleteDialog.ts",
  "apps/web/src/payees/components/MergeDialog.ts",
  "apps/web/src/payees/components/SuggestedMerges.ts",
  "apps/web/src/register/components/ImportDialog.ts",
  "apps/web/src/rules/components/AccountSuggestions.ts",
  "apps/web/src/rules/components/DeleteRules.ts",
  "apps/web/src/rules/components/rule-alerts.ts",
  "apps/web/src/schedules/components/DeleteSchedule.ts",
  "apps/web/src/schedules/components/found-dialog.ts",
]);

const PAGE_ALERT = "apps/web/src/shell/components/PageAlert.ts";

const isManifest = (file: string) => file.endsWith("/package.json");

const checks = Effect.gen(function* checks() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = path.resolve(import.meta.dirname, "..");
  const run = (program: string, args: readonly string[]) =>
    runCommand(program, args, { cwd: root }).pipe(
      Effect.map((output): CommandOutput => ({ ...output, stdout: output.stdout.trim() })),
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    );

  const runOrFail = (program: string, args: readonly string[]) =>
    run(program, args).pipe(
      Effect.flatMap((output) =>
        output.status === 0
          ? Effect.succeed(output.stdout)
          : Effect.fail(
              new RuleCheckFailed({
                command: [program, ...args].join(" "),
                status: output.status,
                output: `${output.stderr}\n${output.stdout}`,
              }),
            ),
      ),
    );
  const git = (...args: string[]) => runOrFail("git", args);
  const read = (file: string) => fs.readFileString(path.join(root, file));
  const exists = (file: string) => fs.exists(path.join(root, file));
  const walk = (
    dir: string,
    keep: (file: string) => boolean,
  ): Effect.Effect<string[], FileFailure> =>
    Effect.gen(function* walkDirectory() {
      const names = yield* fs.readDirectory(path.join(root, dir));
      const found: string[] = [];
      for (const name of names.toSorted()) {
        const file = path.join(dir, name);
        const info = yield* fs.stat(path.join(root, file));
        if (info.type === "Directory") {
          found.push(...(name === "node_modules" ? [] : yield* walk(file, keep)));
        } else if (keep(file)) {
          found.push(file);
        }
      }
      return found;
    });

  const snapshot = Effect.gen(function* snapshot() {
    const files = [...GENERATED, ...(yield* walk(MIGRATIONS, () => true))];
    const texts = yield* pipe(
      files,
      Effect.forEach((file) => read(file).pipe(Effect.map((text) => [file, text] as const))),
    );
    return new Map(texts);
  });

  const generatedInSync = Effect.gen(function* generatedInSync() {
    const before = yield* snapshot;
    yield* runOrFail("pnpm", ["--silent", "catalog:generate"]);
    yield* runOrFail("pnpm", ["--silent", "db:generate"]);
    const after = yield* snapshot;
    return [...new Set([...before.keys(), ...after.keys()])].flatMap((file) =>
      before.get(file) === after.get(file)
        ? []
        : [`${file} was stale; the generator rewrote it, so commit the result`],
    );
  });

  const changedMigrations = (range: readonly string[]) =>
    git("diff", "--name-only", "--diff-filter=MD", ...range, "--", MIGRATIONS).pipe(
      Effect.map((out) =>
        out.split("\n").filter((file) => file !== "" && !file.endsWith("meta/_journal.json")),
      ),
    );

  const committedMigrationsUnchanged = Effect.gen(function* committedMigrationsUnchanged() {
    const base = yield* run("git", ["merge-base", "HEAD", "origin/master"]);
    const sinceHead = yield* changedMigrations(["HEAD"]);
    const sinceBase = base.status === 0 ? yield* changedMigrations([`${base.stdout}...HEAD`]) : [];
    return [...new Set([...sinceHead, ...sinceBase])].map(
      (file) => `${file} is a committed migration: write a new one with pnpm db:generate instead`,
    );
  });

  const migrationsLeavePostings = Effect.gen(function* migrationsLeavePostings() {
    const files = yield* walk(MIGRATIONS, (file) => file.endsWith(".sql"));
    const found = yield* pipe(
      files,
      Effect.forEach((file) =>
        read(file).pipe(Effect.map((text) => migrationWritesPostings({ file, text }))),
      ),
    );
    return found.flat();
  });

  const effectPinnedExactly = Effect.gen(function* effectPinnedExactly() {
    const manifests = [
      "package.json",
      ...(yield* walk("packages", isManifest)),
      ...(yield* walk("apps", isManifest)),
    ];

    const problems = yield* pipe(
      manifests,
      Effect.forEach((file) =>
        read(file).pipe(
          Effect.flatMap(decodeManifest),
          Effect.map((manifest) =>
            ["dependencies", "devDependencies", "peerDependencies"].flatMap((field) =>
              Object.entries(
                Option.getOrElse(decodeDependencies(manifest[field]), () => ({})),
              ).flatMap(([name, version]) =>
                /^(?:effect|@effect\/)/u.test(name) && !/^\d/u.test(version)
                  ? [`${file}: ${name} is "${version}"; pin Effect to one version`]
                  : [],
              ),
            ),
          ),
        ),
      ),
    );
    return problems.flat();
  });

  const accountsTabsEditInThePane = Effect.gen(function* accountsTabsEditInThePane() {
    const files = yield* pipe(
      ["payees", "rules", "schedules", "register"],
      Effect.forEach((dir) =>
        walk(`apps/web/src/${dir}/components`, (file) => !file.endsWith(".test.ts")),
      ),
    );

    const dialogs = yield* pipe(
      files.flat(),
      Effect.filter((file) =>
        read(file).pipe(
          Effect.map(
            (text) => /(?<!\w)(?:Bar)?Dialog\(h,/u.test(text) && !ACCOUNTS_TAB_DIALOGS.has(file),
          ),
        ),
      ),
    );

    return dialogs.map(
      (file) =>
        `${file} opens a Dialog: details and create/edit forms on the Accounts tabs go in the pane; ` +
        "only a confirmation, merge, import or suggestion list is a dialog (allowlist in scripts/check-rules.ts)",
    );
  });

  const onePageAlert = Effect.gen(function* onePageAlert() {
    const files = yield* walk(
      "apps/web/src",
      (file) => file !== PAGE_ALERT && file.endsWith(".ts") && !file.endsWith(".test.ts"),
    );

    const alerts = yield* pipe(
      files,
      Effect.filter((file) =>
        read(file).pipe(Effect.map((text) => /\brole"?: "alert"|"role", "alert"/u.test(text))),
      ),
    );
    return alerts.map(
      (file) => `${file} sets role="alert": say it through PageAlert (${PAGE_ALERT})`,
    );
  });

  const reactStaysOut = Effect.gen(function* reactStaysOut() {
    const listed = yield* git("ls-files", "--cached", "--others", "--exclude-standard");
    const present = yield* pipe(listed.split("\n").filter(mayHoldReact), Effect.filter(exists));
    const found = yield* pipe(
      present,
      Effect.forEach((file) => read(file).pipe(Effect.map((text) => reactIn({ file, text })))),
    );
    return found.flat();
  });

  const docLinksResolve = Effect.gen(function* docLinksResolve() {
    const docs = [
      "AGENTS.md",
      "README.md",
      ...(yield* walk("docs", (file) => file.endsWith(".md"))),
      ...(yield* walk(".agents/skills/based", (file) => file.endsWith(".md"))),
    ];
    const present = yield* pipe(docs, Effect.filter(exists));
    const broken = yield* pipe(
      present,
      Effect.forEach((file) =>
        Effect.gen(function* brokenLinks() {
          const text = yield* read(file);
          const targets = [...text.matchAll(/\]\((?<target>[^)\s]+)\)/gu)].flatMap((match) => {
            const target = (match.groups?.target ?? "").split("#")[0] ?? "";
            return target === "" || /^[a-z]+:/u.test(target) ? [] : [target];
          });

          const missing = yield* pipe(
            targets,
            Effect.filter((target) =>
              fs
                .exists(path.resolve(root, path.dirname(file), target))
                .pipe(Effect.map((found) => !found)),
            ),
          );
          return missing.map((target) => `${file} links to ${target}, which does not exist`);
        }),
      ),
    );
    return broken.flat();
  });

  const noDecisionNumbers = run("git", [
    "grep",
    "--untracked",
    "-nE",
    String.raw`[Dd]ecisions? [0-9]{4}|decisions/[0-9]{4}`,
    "--",
    ".",
    ":!pnpm-lock.yaml",
  ]).pipe(
    Effect.map((output) =>
      (output.status === 0 ? output.stdout : "")
        .split("\n")
        .filter((line) => line !== "" && !line.startsWith("scripts/check-rules.ts"))
        .map((line) => `${line.slice(0, 140)}: name the rules file instead (RULES.md lists them)`),
    ),
  );

  const rulesIndexed = Effect.gen(function* rulesIndexed() {
    const index = yield* read("RULES.md");
    const files = yield* walk(
      "docs/rules",
      (file) => file.endsWith(".md") && !file.endsWith("README.md"),
    );
    return files
      .filter((file) => !index.includes(`](${path.relative("docs/rules", file)})`))
      .map((file) => `${file} has no row in RULES.md (docs/rules/README.md)`);
  });

  return new Map<
    string,
    Effect.Effect<string[], FileFailure | RuleCheckFailed | Schema.SchemaError>
  >([
    [GENERATED_IN_SYNC, generatedInSync],
    ["committed migrations never change", committedMigrationsUnchanged],
    ["migrations leave postings alone", migrationsLeavePostings],
    ["Effect is pinned to one version", effectPinnedExactly],
    ["Accounts tabs edit in the pane", accountsTabsEditInThePane],
    ["PageAlert is the page's only alert", onePageAlert],
    ["React stays out", reactStaysOut],
    ["doc links resolve", docLinksResolve],
    ["no decision numbers", noDecisionNumbers],
    ["every rules file is in RULES.md", rulesIndexed],
  ]);
});

const checkRules = Effect.gen(function* checkRules() {
  const words = process.argv.slice(2);
  const skipGenerated = words.includes("--skip-generated");
  const only = words.filter((word) => word !== "--skip-generated");
  let failed = 0;
  for (const [name, check] of yield* checks) {
    if (
      (skipGenerated && name === GENERATED_IN_SYNC) ||
      (only.length > 0 && !only.some((word) => name.includes(word)))
    ) {
      continue;
    }
    const violations = yield* check;
    yield* Console.log(`${violations.length === 0 ? "ok  " : "FAIL"} ${name}`);
    for (const violation of violations) {
      yield* Console.log(`     ${violation}`);
    }
    failed += violations.length;
  }
  if (failed > 0) {
    process.exitCode = 1;
  }
});

NodeRuntime.runMain(checkRules.pipe(Effect.provide(NodeServices.layer)));
