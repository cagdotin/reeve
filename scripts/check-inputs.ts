import { Effect, Path, Schema } from "effect";

import { runCommand } from "./run-command.ts";

const fs = process.getBuiltinModule("node:fs");

const os = process.getBuiltinModule("node:os");

const { createHash } = process.getBuiltinModule("node:crypto");

export class Unprovable extends Schema.TaggedError<Unprovable, { readonly brand: unique symbol }>()(
  "Unprovable",
  { reason: Schema.String },
) {
  override get message() {
    return this.reason;
  }
}

const isUnprovable = Schema.is(Unprovable);

export type Environment = Readonly<Record<string, string>>;

interface Unit {
  readonly content: string;
  readonly stat: string;
}

export type Units = Readonly<Record<string, Unit>>;

export interface Inputs {
  readonly installed: string;
  readonly stats: ReadonlyMap<string, string>;
  readonly tree: string;
  readonly units: Units;
}

const CARRIED = new Set([
  "COREPACK_HOME",
  "HOME",
  "LOGNAME",
  "PNPM_HOME",
  "REEVE_SLOT",
  "SHELL",
  "TERM",
  "TMPDIR",
  "USER",
  "VP_HOME",
  "XDG_CACHE_HOME",
]);

const KEYED =
  /^(?:LANG|LC_[A-Z]+|TZ|LANDMINES_BASE|XDG_CONFIG_HOME|REEVE_(?!SLOT$|HEAVY_NAME$|CHECK_)[A-Z_]+)$/u;

const READ_FROM_A_PARENT_FOLDER = [
  ".editorconfig",
  ".gitignore",
  ".ignore",
  ".oxfmtrc.json",
  ".oxfmtrc.jsonc",
  ".oxlintrc.json",
  ".prettierignore",
  "node_modules",
  "oxlint.config.ts",
  "package.json",
  "pnpm-workspace.yaml",
  "tsconfig.json",
];

const TOOLS = ["drizzle-kit", "effect-tsgo", "oxfmt", "oxlint", "tsc"];

const IGNORED_BUT_READ_BY_NO_STEP =
  /(?:^|\/)(?:\.DS_Store|node_modules\/)$|^\.audit\/$|^\.claude\/(?:settings\.local\.json|worktrees\/)$/u;

const MIGRATIONS = "packages/engine/drizzle";

const digest = (content: string | Uint8Array) => createHash("sha256").update(content).digest("hex");

type Part = string | number | readonly Part[] | { readonly [name: string]: Part };

export const keyOf = (parts: Part) => digest(JSON.stringify(parts));

const reading = <A>(read: () => A) =>
  Effect.try({
    try: read,
    catch: (error) =>
      isUnprovable(error)
        ? error
        : new Unprovable({ reason: error instanceof Error ? error.message : String(error) }),
  });

const statOf = (file: string) => {
  const { ctimeNs, ino, mode, mtimeNs, size } = fs.lstatSync(file, { bigint: true });
  return [ctimeNs, ino, mode, mtimeNs, size].join(" ");
};

const contentOf = (file: string) => {
  const { mode } = fs.lstatSync(file);
  return `${/[1357][0-7]{0,2}$/u.test((mode % 0o1000).toString(8)) ? "program" : "file"} ${digest(fs.readFileSync(file))}`;
};

export const stepEnvironment = (env: Readonly<Record<string, string | undefined>>): Environment =>
  Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) => {
      if (value === undefined) {
        return [];
      }
      if (name === "PATH") {
        const folders = value.split(":").filter((folder) => !folder.endsWith("/node_modules/.bin"));
        return [[name, folders.join(":")]];
      }
      return CARRIED.has(name) || KEYED.test(name) ? [[name, value]] : [];
    }),
  );

export const keyedEnvironment = (env: Environment) =>
  Object.entries(env)
    .filter(([name]) => KEYED.test(name))
    .toSorted(([one], [other]) => (one < other ? -1 : 1));

const succeeded = Effect.fnUntraced(function* succeeded(
  program: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly env: Environment },
) {
  const { status, stderr, stdout } = yield* runCommand(program, args, options).pipe(
    Effect.mapError(({ message }) => new Unprovable({ reason: message })),
  );
  return status === 0
    ? stdout
    : yield* new Unprovable({
        reason: `\`${program} ${args.join(" ")}\` failed: ${stderr.trim()}`,
      });
});

export const machine = Effect.fn("CheckInputs.machine")(function* machine(
  root: string,
  env: Environment,
) {
  const node = yield* succeeded(
    "node",
    ["-p", "[process.version, process.arch, process.versions.v8].join(' ')"],
    { cwd: root, env },
  );
  const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return [process.platform, os.release(), node.trim(), process.version, locale, timeZone];
});

const listFiles = Effect.fnUntraced(function* listFiles(
  root: string,
  env: Environment,
  args: readonly string[],
) {
  const text = yield* succeeded(
    "git",
    ["-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", "ls-files", "-z", ...args],
    { cwd: root, env },
  );
  return text.split("\0").filter((file) => file !== "");
});

const IN_REPOSITORY = "--exclude-per-directory=.gitignore";

const ON_THIS_MACHINE = "--exclude-standard";

const UNTRACKED = "? ";

const nameOf = (tagged: string) => tagged.slice(UNTRACKED.length);

const filesOf = Effect.fn("CheckInputs.filesOf")(function* filesOf(root: string, env: Environment) {
  const list = (...args: readonly string[]) => listFiles(root, env, ["-t", "--cached", ...args]);
  const [files, filesHere, ignored, ignoredHere] = yield* Effect.all(
    [
      list("--others", IN_REPOSITORY),
      list("--others", ON_THIS_MACHINE),
      list("--others", "--ignored", "--directory", IN_REPOSITORY),
      list("--ignored", ON_THIS_MACHINE),
    ],
    { concurrency: "unbounded" },
  );
  const trackedAndIgnored = ignored.filter((file) => !file.startsWith(UNTRACKED));
  if (
    files.join("\0") !== filesHere.join("\0") ||
    trackedAndIgnored.join("\0") !== ignoredHere.join("\0")
  ) {
    return yield* new Unprovable({
      reason: "this machine's own git excludes hide files that .gitignore does not",
    });
  }
  return {
    files: [...new Set(files.map(nameOf))].toSorted(),
    ignored: ignored.filter((file) => file.startsWith(UNTRACKED)).map(nameOf),
  };
});

const readByAStep = (root: string, ignored: string): string | undefined => {
  if (IGNORED_BUT_READ_BY_NO_STEP.test(ignored)) {
    return undefined;
  }
  if (!ignored.endsWith("/")) {
    return ignored;
  }
  for (const entry of fs.readdirSync(`${root}/${ignored}`, { withFileTypes: true })) {
    const found = readByAStep(root, `${ignored}${entry.name}${entry.isDirectory() ? "/" : ""}`);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
};

const surroundings = (path: Path.Path, root: string) => {
  let folder = root;
  while (folder !== path.dirname(folder)) {
    folder = path.dirname(folder);
    for (const name of READ_FROM_A_PARENT_FOLDER) {
      if (fs.existsSync(path.join(folder, name))) {
        throw new Unprovable({ reason: `${folder} holds ${name}, which a tool could read` });
      }
    }
  }
  const missing = TOOLS.find((tool) => !fs.existsSync(`${root}/node_modules/.bin/${tool}`));
  if (missing !== undefined) {
    throw new Unprovable({ reason: `${missing} is not installed in this checkout` });
  }
};

const isInside = (folder: string, file: string) => file.startsWith(`${folder}/`);

const readTree = (path: Path.Path, root: string, files: readonly string[]) => {
  const stats = new Map<string, string>();
  const contents: string[] = [];
  const folders = new Set<string>();
  for (const name of files) {
    const file = `${root}/${name}`;
    const info = fs.lstatSync(file, { throwIfNoEntry: false });
    if (info === undefined) {
      continue;
    }
    if (info.isDirectory()) {
      throw new Unprovable({ reason: `${name} is a repository of its own` });
    }
    stats.set(name, statOf(file));
    if (info.isSymbolicLink()) {
      if (!isInside(root, path.resolve(path.dirname(file), fs.readlinkSync(file)))) {
        throw new Unprovable({ reason: `${name} links out of the checkout` });
      }
      contents.push(`${name}\0link ${fs.readlinkSync(file)}`);
    } else {
      contents.push(`${name}\0${contentOf(file)}`);
    }
    for (let folder = path.dirname(name); !folders.has(folder); folder = path.dirname(folder)) {
      folders.add(folder);
    }
  }
  for (const folder of folders) {
    stats.set(`${folder}/`, statOf(`${root}/${folder}`));
  }
  return { folders, stats, tree: digest(contents.join("\0")) };
};

const VIRTUAL_STORE = "node_modules/.pnpm";

const readInstalled = (
  path: Path.Path,
  root: string,
  folders: Iterable<string>,
  known: Units,
): Pick<Inputs, "installed" | "units"> => {
  const waiting = new Set<string>();
  const links: string[] = [];
  const addLink = (name: string) => {
    const target = path.relative(
      root,
      path.resolve(root, path.dirname(name), fs.readlinkSync(`${root}/${name}`)),
    );
    if (target.startsWith("..") || path.isAbsolute(target)) {
      throw new Unprovable({ reason: `${name} links out of the checkout` });
    }
    const [stored] = /^node_modules\/\.pnpm\/[^/]+(?=\/)/u.exec(target) ?? [];
    if (stored !== undefined) {
      waiting.add(stored);
    }
    links.push(`${name}\0${target}`);
  };
  const addModules = (modules: string) => {
    for (const entry of fs.readdirSync(`${root}/${modules}`, { withFileTypes: true })) {
      const name = `${modules}/${entry.name}`;
      if (entry.name.startsWith("@")) {
        addModules(name);
      } else if (entry.isSymbolicLink()) {
        addLink(name);
      } else if (!entry.name.startsWith(".") || entry.name === ".bin") {
        waiting.add(name);
      }
    }
  };
  for (const folder of folders) {
    const modules = folder === "." ? "node_modules" : `${folder}/node_modules`;
    if (fs.existsSync(`${root}/${modules}`)) {
      addModules(modules);
    }
  }
  if (fs.existsSync(`${root}/${VIRTUAL_STORE}/node_modules`)) {
    for (const entry of fs.readdirSync(`${root}/${VIRTUAL_STORE}/node_modules`)) {
      if (entry.startsWith("@")) {
        addModules(`${VIRTUAL_STORE}/node_modules/${entry}`);
      } else if (!entry.startsWith(".")) {
        addLink(`${VIRTUAL_STORE}/node_modules/${entry}`);
      }
    }
  }

  const walk = (name: string, found: string[]) => {
    const info = fs.lstatSync(`${root}/${name}`);
    if (info.isSymbolicLink()) {
      addLink(name);
    } else if (info.isDirectory()) {
      for (const entry of fs.readdirSync(`${root}/${name}`).toSorted()) {
        walk(`${name}/${entry}`, found);
      }
    } else {
      found.push(name);
    }
    return found;
  };
  const units: Record<string, Unit> = {};
  for (const name of waiting) {
    const files = walk(name, []);
    const stat = digest(files.map((file) => `${file}\0${statOf(`${root}/${file}`)}`).join("\0"));
    const before = known[name];
    units[name] =
      before?.stat === stat
        ? before
        : {
            content: digest(
              files.map((file) => `${file}\0${contentOf(`${root}/${file}`)}`).join("\0"),
            ),
            stat,
          };
  }
  const contents = Object.entries(units).map(([name, { content }]) => `${name}\0${content}`);
  return { installed: digest([...links, ...contents].toSorted().join("\0")), units };
};

export const observe = Effect.fn("CheckInputs.observe")(function* observe(
  root: string,
  env: Environment,
  known: Units,
) {
  const path = yield* Path.Path;
  const { files, ignored } = yield* filesOf(root, env);
  return yield* reading((): Inputs => {
    const found = ignored.map((name) => readByAStep(root, name)).find((name) => name !== undefined);
    if (found !== undefined) {
      throw new Unprovable({ reason: `${found} is ignored by git, and a step could read it` });
    }
    surroundings(path, root);
    const { folders, stats, tree } = readTree(path, root, files);
    return { ...readInstalled(path, root, folders, known), stats, tree };
  });
});

const SETS_ITS_OWN_PERMISSIONS_AT_EVERY_START = "node_modules/.pnpm/@effect+tsgo-";

export const firstChange = (
  before: Inputs,
  after: Inputs,
  rewritten: readonly string[],
): string | undefined => {
  const files = [...before.stats.keys(), ...after.stats.keys()];
  const packages = [...Object.keys(before.units), ...Object.keys(after.units)];
  return (
    files.find(
      (name) => before.stats.get(name) !== after.stats.get(name) && !rewritten.includes(name),
    ) ??
    packages.find(
      (name) =>
        before.units[name]?.stat !== after.units[name]?.stat &&
        !name.startsWith(SETS_ITS_OWN_PERMISSIONS_AT_EVERY_START),
    ) ??
    (before.tree === after.tree ? undefined : "a file") ??
    (before.installed === after.installed ? undefined : "node_modules")
  );
};

export const migrationHistory = Effect.fn("CheckInputs.migrationHistory")(
  function* migrationHistory(root: string, env: Environment) {
    const git = (...args: readonly string[]) =>
      runCommand("git", args, { cwd: root, env }).pipe(
        Effect.map(({ status, stdout }) => (status === 0 ? stdout.trim() : "")),
        Effect.mapError(({ message }) => new Unprovable({ reason: message })),
      );
    const head = yield* git("rev-parse", "--verify", "--quiet", `HEAD:${MIGRATIONS}`);
    const base = yield* git("merge-base", "HEAD", "origin/master");
    const atBase =
      base === "" ? head : yield* git("rev-parse", "--verify", "--quiet", `${base}:${MIGRATIONS}`);
    const staged = yield* git("ls-files", "--stage", "--", MIGRATIONS);
    const settings = yield* git(
      "config",
      "--get-regexp",
      "^(diff|grep)\\.|^core\\.(autocrlf|eol|filemode|attributesfile|quotepath|ignorecase)$",
    );
    return [head, atBase, digest(staged), settings, yield* git("--version")];
  },
);
