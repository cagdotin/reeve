import { FEATURES } from "@reeve/contract/features";
import type { Features } from "@reeve/contract/features";

export const setPurchases = (purchases: boolean) => {
  Object.assign<Features, Features>(FEATURES, { purchases });
};
