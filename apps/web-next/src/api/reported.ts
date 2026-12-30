import { Component } from "effect/ui";
import { describeFailure } from "./failure.ts";
import type { Failure } from "./failure.ts";

export const reported = <M>(failed: (failure: Failure) => M) => ({
  onSuccess: () => Component.noop,
  onFailure: (problem: { readonly message: string }) => failed(describeFailure(problem)),
});
