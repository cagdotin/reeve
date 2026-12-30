import { FEATURES } from "@reeve/contract/features";
import { notFound } from "@tanstack/react-router";

export const requirePurchases = () => {
  if (!FEATURES.purchases) {
    throw notFound();
  }
};
