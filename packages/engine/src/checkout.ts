// @effect-diagnostics nodeBuiltinImport:off -- The home is compared synchronously while node:sqlite holds the book's write transaction.
import { homedir } from "node:os";
import nodePath from "node:path";
import { RUNS_FROM_SOURCE } from "./build.ts";
import { defaultHome } from "./home.ts";

export const usualHome = (env: NodeJS.ProcessEnv): string =>
  defaultHome({ ...env, REEVE_HOME: undefined }, homedir());

const isAllowed = (env: NodeJS.ProcessEnv) => env.REEVE_UPDATE_BOOKS === "1";

export const refuseUpdateFromACheckout = (home: string, env: NodeJS.ProcessEnv) => {
  if (
    RUNS_FROM_SOURCE &&
    !isAllowed(env) &&
    nodePath.resolve(home) === nodePath.resolve(usualHome(env))
  ) {
    throw new Error(
      "this reeve runs from its source, and it would update how the book is stored. An installed reeve, such as the one in Pi Roam, could then not open the book. Nothing in the book was changed. Update the installed reeve and open the book there first, or set REEVE_UPDATE_BOOKS=1 to update it from here",
    );
  }
};
