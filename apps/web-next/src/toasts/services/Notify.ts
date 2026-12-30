import { Effect, Random, Schema } from "effect";
import { Command } from "effect/ui";
import { Toaster } from "@reeve/ui-next/toasts";
import { describeFailure } from "#api/failure";

const ToastKindSchema = Schema.Literals(["success", "error", "info"]);

export class Notify extends Command.Service<Notify>()("toasts/Notify", {
  args: { title: Schema.String, type: Schema.optional(ToastKindSchema) },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* notifyLayer() {
      const toaster = yield* Toaster;

      return Effect.fnUntraced(function* notify({ title, type }) {
        const id = `toast-${yield* Random.nextInt}`;

        yield* toaster.add({ id, title, type });
      });
    }),
  );
}

export const notifyFailure = (problem: { readonly message: string }) =>
  Notify.make({ title: describeFailure(problem).message, type: "error" });
