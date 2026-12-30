import { Effect, FileSystem, Path } from "effect";

export const isInstalled = (bundle: string, home: string) =>
  Path.Path.use((path) =>
    Effect.succeed(
      [path.join(home, "Applications"), "/Applications"].includes(path.dirname(bundle)),
    ),
  );

export const linkCli = Effect.fn("Desktop.linkCli")(function* linkCli(
  bundle: string,
  home: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const link = path.join(home, ".local/bin/reeve");
  const works = yield* fs.exists(link);

  if (works) {
    return;
  }

  yield* fs.remove(link, { force: true });
  yield* fs.makeDirectory(path.dirname(link), { recursive: true });
  yield* fs.symlink(path.join(bundle, "Contents/Resources/bin/reeve"), link);
});
