import { Array as Arr, Effect, FileSystem, Option, Path, Schema } from "effect";

export type Graph = ReadonlyMap<string, ReadonlySet<string>>;

export interface Plan {
  readonly fence: boolean;
  readonly full: boolean;
  readonly generated: boolean;
  readonly packages: readonly string[];
  readonly properties: boolean;
  readonly tests: readonly string[];
  readonly tools: boolean;
  readonly why: string;
}

const Manifest = Schema.fromJsonString(
  Schema.Struct({
    dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    devDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    name: Schema.String,
  }),
);

const decodeManifest = Schema.decodeEffect(Manifest);

const readable = /\.(?:[cm]?[jt]sx?|css|html)$/u;

const packagePath = /^(?:apps|packages)\/[^/]+(?=\/)/u;

const reference = /["'`](?<target>\.{1,2}\/[^"'`\n]+)["'`]/gu;

const buildOutput = /\/dist(?:\/|$)/u;

const nodeOf = (file: string) => {
  if (file === "docs" || file.startsWith("docs/")) {
    return "docs";
  }
  return packagePath.exec(`${file}/`)?.[0];
};

export const readGraph = Effect.fn("Affected.readGraph")(function* readGraph(
  root: string,
  files: readonly string[],
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const read = (file: string) => fs.readFileString(path.join(root, file));
  const manifests = yield* Effect.forEach(
    files.filter((file) => /^(?:apps|packages)\/[^/]+\/package\.json$/u.test(file)),
    (file) =>
      read(file).pipe(
        Effect.flatMap(decodeManifest),
        Effect.map((manifest) => ({ directory: path.dirname(file), manifest })),
      ),
  );
  const directories = new Map(
    manifests.map(({ directory, manifest }) => [manifest.name, directory] as const),
  );
  const graph = new Map<string, Set<string>>(
    manifests.map(({ directory, manifest }) => [
      directory,
      new Set(
        Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).flatMap(
          (name) => directories.get(name) ?? [],
        ),
      ),
    ]),
  );

  yield* Effect.forEach(
    files.filter((file) => readable.test(file) && packagePath.test(file)),
    Effect.fnUntraced(function* addReferences(file) {
      const from = nodeOf(file) ?? "";
      const text = yield* read(file);
      for (const match of text.matchAll(reference)) {
        const target = path.join(path.dirname(file), match.groups?.target ?? "");
        const to = nodeOf(target);
        if (to !== undefined && to !== from && !buildOutput.test(target)) {
          graph.get(from)?.add(to);
        }
      }
    }),
    { concurrency: 16, discard: true },
  );
  return graph satisfies Graph;
});

const dependentsOf = (graph: Graph, changed: Iterable<string>) => {
  const reached = new Set(changed);
  let before = -1;
  while (before !== reached.size) {
    before = reached.size;
    for (const [name, uses] of graph) {
      if ([...uses].some((used) => reached.has(used))) {
        reached.add(name);
      }
    }
  }
  return reached;
};

const servesThePageTests = "packages/server";

const startsTheirServer = "packages/e2e/src/page-server.ts";

const pageTests = ".served.test.ts";

const isTest = (file: string) => file.endsWith(".test.ts");

const prose = /^(?:AGENTS|CLAUDE|README|RULES)\.md$|^LICENSE$|^\.agents\/|^\.github\//u;

const toolFile = /^(?:scripts|tools)\//u;

const settlesEverything =
  /(?:^|\/)(?:package\.json|tsconfig[^/]*\.json)$|^tools\/oxlint\/(?!test\/)|^scripts\/(?:affected|check-(?:affected|inputs|passes))\.ts$/u;

const isKnown = (file: string) =>
  !settlesEverything.test(file) &&
  (nodeOf(file) !== undefined || prose.test(file) || toolFile.test(file));

export const needsProperties = (files: readonly string[]) =>
  files.some(
    (file) =>
      /^packages\/(?:engine|contract)\/src\//u.test(file) ||
      /^packages\/engine\/(?:drizzle\/|package\.json$)/u.test(file) ||
      /^packages\/engine\/test\/(?:properties\/|(?:fake-enable-banking|helpers|purchases|purchases-on)\.ts$)/u.test(
        file,
      ) ||
      /^(?:pnpm-lock\.yaml|vitest\.config\.ts|scripts\/affected\.ts)$/u.test(file),
  );

export const testsAmong = (files: readonly string[]) => {
  const edited = files.filter((file) => isTest(file)).toSorted();
  return {
    fence: edited.filter((file) => toolFile.test(file)),
    tests: edited.filter((file) => nodeOf(file) !== undefined),
  };
};

export const planFor = (graph: Graph, files: readonly string[]): Plan => {
  const unknown = Arr.findFirst(files, (file) => !isKnown(file));
  const properties = needsProperties(files);
  if (Option.isSome(unknown)) {
    return {
      fence: true,
      full: true,
      generated: true,
      packages: [...graph.keys()].toSorted(),
      properties,
      tests: [],
      tools: true,
      why: `${unknown.value} can change any result`,
    };
  }

  const changed = files.flatMap((file) => {
    const node = nodeOf(file);
    return node === undefined || isTest(file) ? [] : [node];
  });

  const reached = dependentsOf(
    graph,
    changed.filter((node) => node !== "docs"),
  );
  const readsDocs = changed.includes("docs") ? dependentsOf(graph, ["docs"]) : new Set<string>();
  readsDocs.delete("docs");
  const wholeSuites = new Set([...reached, ...readsDocs]);
  const pageTestsAlone =
    !wholeSuites.has("apps/web") &&
    (reached.has(servesThePageTests) || files.includes(startsTheirServer));
  const editedTests = files.filter((file) => isTest(file));
  const loneTests = editedTests.filter((file) => !wholeSuites.has(nodeOf(file) ?? ""));
  return {
    fence: files.some((file) => toolFile.test(file) || file.startsWith(".github/")),
    full: false,
    generated: files.some((file) =>
      /^(?:packages\/(?:contract|cli|engine\/(?:src\/db|drizzle))|scripts|\.agents)\//u.test(file),
    ),
    packages: [
      ...new Set([...reached, ...editedTests.flatMap((file) => nodeOf(file) ?? [])]),
    ].toSorted(),
    properties,
    tests: [
      ...[...wholeSuites].map((node) => `${node}/`),
      ...loneTests,
      ...(pageTestsAlone ? [pageTests] : []),
    ].toSorted(),
    tools: files.some((file) => toolFile.test(file)),
    why: `${files.length} changed files`,
  };
};
