import { FEATURES } from "@reeve/contract/features";
import type { Features } from "@reeve/contract/features";
import { Effect } from "effect";

export const setPurchases = (purchases: boolean) => {
  Object.assign<Features, Features>(FEATURES, { purchases });
};

export const withPurchasesOff = <A, E, R>(write: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      setPurchases(false);
    }),
    () => write,
    () =>
      Effect.sync(() => {
        setPurchases(true);
      }),
  );
