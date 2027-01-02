import { catalog } from "@reeve/contract/catalog";
import type { OperationName } from "@reeve/contract/catalog";
import type { Input, Output } from "@reeve/contract/operations";
import { runOperation } from "@reeve/engine";
import { Effect, Schema } from "effect";

const isOutput = <K extends OperationName>(
  name: K,
  answer: Effect.Success<ReturnType<typeof runOperation>>,
): answer is Output<K> & typeof answer => {
  const { success } = catalog[name];
  return !Schema.isSchema(success) || Schema.is(success)(answer);
};

export const run = <K extends OperationName>(name: K, input: Input<K>) =>
  runOperation(name, input).pipe(
    Effect.filterOrElse(
      (answer) => isOutput(name, answer),
      () => Effect.die(new Error(`${name} answered outside its contract`)),
    ),
  );
