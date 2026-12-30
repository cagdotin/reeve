import { access, lstat, mkdir, rm, symlink } from "node:fs/promises";
import { dirname, join } from "node:path";

export const isInstalled = (bundle: string, home: string) =>
  [join(home, "Applications"), "/Applications"].includes(dirname(bundle));

export const linkCli = async (bundle: string, home: string) => {
  const link = join(home, ".local/bin/reeve");

  const present = await lstat(link).then(
    () => true,
    () => false,
  );

  const works = await access(link).then(
    () => true,
    () => false,
  );

  if (works) {
    return;
  }

  if (present) {
    await rm(link);
  }

  await mkdir(dirname(link), { recursive: true });
  await symlink(join(bundle, "Contents/Resources/bin/reeve"), link);
};
