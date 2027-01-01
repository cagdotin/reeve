import { Array as Arr, Option, Schema } from "effect";
import { parseAllDocuments } from "yaml";

export interface Source {
  readonly file: string;
  readonly text: string;
}

const Dependencies = Schema.optional(Schema.Record(Schema.String, Schema.String));

const decodeManifest = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      dependencies: Dependencies,
      devDependencies: Dependencies,
      optionalDependencies: Dependencies,
      peerDependencies: Dependencies,
    }),
  ),
);

const namesReact = /(?:^|[/-])react(?:$|[/-])/u;

const needsReact =
  /^(?:@dnd-kit|@radix-ui|@mdx-js|framer-motion|motion|next|recharts|shadcn|@tanstack\/router-[\w-]+)(?:\/|$)/u;

const isReact = (specifier: string) => namesReact.test(specifier) || needsReact.test(specifier);

const imported =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'](?<specifier>[^"'\n]+)["']/gu;

const locked = /(?<![\w/-])(?<name>(?:@types\/)?react(?:-dom)?)(?=@|'?:)/gu;

const PI_APP = "apps/pi";

const belongsToPi = (file: string) => file.startsWith(`${PI_APP}/`);

const Versions = Schema.optional(Schema.Record(Schema.String, Schema.String));

const Pinned = Schema.optional(
  Schema.Record(Schema.String, Schema.Struct({ version: Schema.String })),
);

const decodeLockfile = Schema.decodeUnknownOption(
  Schema.Struct({
    importers: Schema.Record(
      Schema.String,
      Schema.Struct({
        dependencies: Pinned,
        devDependencies: Pinned,
        optionalDependencies: Pinned,
      }),
    ),
    packages: Schema.Record(Schema.String, Schema.Struct({ peerDependencies: Versions })),
    snapshots: Schema.Record(
      Schema.String,
      Schema.Struct({ dependencies: Versions, optionalDependencies: Versions }),
    ),
  }),
);

type Lockfile = Option.Option.Value<ReturnType<typeof decodeLockfile>>;

const packageOf = (snapshot: string) => snapshot.replace(/\(.*$/u, "");

const nameOf = (snapshot: string) => packageOf(snapshot).replace(/(?<=.)@.*$/u, "");

const neededOutsidePi = ({ importers, packages, snapshots }: Lockfile) => {
  const names = new Set<string>();
  const reached = new Set<string>();
  const pending = Object.entries(importers).flatMap(([importer, sections]) =>
    importer === PI_APP
      ? []
      : Object.values(sections).flatMap((section) =>
          Object.entries(section ?? {}).map(([name, { version }]) => [name, version] as const),
        ),
  );
  for (const [name, version] of pending) {
    const key = `${name}@${version}` in snapshots ? `${name}@${version}` : version;
    names.add(name);
    if (!reached.has(key)) {
      reached.add(key);
      names.add(nameOf(key));
      const found = snapshots[key];
      pending.push(...Object.entries({ ...found?.dependencies, ...found?.optionalDependencies }));
      for (const peer of Object.keys(packages[packageOf(key)]?.peerDependencies ?? {})) {
        names.add(peer);
      }
    }
  }
  return names;
};

const REACT_ITSELF = /^(?:@types\/)?react(?:-dom)?$/u;

const WHY =
  "The web app is Effect UI from the ledger to the screen, so React would ship twice the code";

const inManifest = ({ file, text }: Source) =>
  Option.match(decodeManifest(text), {
    onNone: () => [],
    onSome: (manifest) =>
      [
        manifest.dependencies,
        manifest.devDependencies,
        manifest.optionalDependencies,
        manifest.peerDependencies,
      ]
        .flatMap((section) => Object.keys(section ?? {}))
        .flatMap((name) =>
          isReact(name)
            ? [
                `\`${file}\` depends on ${name}. ${WHY}. Fix: remove it with \`pnpm remove ${name}\` and use \`effect/ui\` or a control from \`packages/ui\`.`,
              ]
            : [],
        ),
  });

const lockfilesIn = (text: string) =>
  Arr.getSomes([parseAllDocuments(text)].flat().map((document) => decodeLockfile(document.toJS())));

const reactLocked = (text: string) => {
  const lockfiles = lockfilesIn(text);
  const names =
    lockfiles.length === 0
      ? [...text.matchAll(locked)].map(({ groups }) => groups?.name ?? "")
      : lockfiles.flatMap((lockfile) => [...neededOutsidePi(lockfile)]);
  return [...new Set(names)].filter((name) => REACT_ITSELF.test(name));
};

const inLockfile = ({ file, text }: Source) =>
  reactLocked(text).map(
    (name) =>
      `\`${file}\` names ${name}. A dependency brings React in, even if only as a peer. Fix: run \`pnpm why ${name} -r\` and remove the package it names.`,
  );

const inCode = ({ file, text }: Source) =>
  [...new Set([...text.matchAll(imported)].map(({ groups }) => groups?.specifier ?? ""))].flatMap(
    (specifier) =>
      !specifier.startsWith(".") && isReact(specifier)
        ? [
            `\`${file}\` imports ${specifier}. ${WHY}. Fix: use \`effect/ui\`, or a control from \`packages/ui\`.`,
          ]
        : [],
  );

const inJsx = ({ file }: Source) => [
  `\`${file}\` is a JSX file. A view is a plain function over \`h\`, and nothing here compiles JSX. Fix: write it as \`${file.replace(/x$/u, "")}\`.`,
];

export const mayHoldReact = (file: string) =>
  !file.startsWith("tools/oxlint/test/") &&
  !belongsToPi(file) &&
  /(?:^|\/)package\.json$|^pnpm-lock\.yaml$|\.[cm]?[jt]sx?$/u.test(file);

export const reactIn = (source: Source): readonly string[] => {
  if (source.file === "pnpm-lock.yaml") {
    return inLockfile(source);
  }
  if (source.file.endsWith("package.json")) {
    return inManifest(source);
  }
  return [...(/\.[jt]sx$/u.test(source.file) ? inJsx(source) : []), ...inCode(source)];
};
