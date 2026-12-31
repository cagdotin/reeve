import { Option, Schema } from "effect";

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

const inLockfile = ({ file, text }: Source) =>
  [...new Set([...text.matchAll(locked)].map(({ groups }) => groups?.name ?? ""))].map(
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
