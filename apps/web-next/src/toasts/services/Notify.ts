import { Effect, Random, Schema } from "effect";
import { Command } from "effect/ui";
import { Toaster } from "@reeve/ui-next/toasts";
import type { Failure } from "#api/failure";

const ToastKindSchema = Schema.Literals(["success", "error", "info", "warning"]);

export const ToastSchema = Schema.Struct({
  title: Schema.String,
  type: Schema.optional(ToastKindSchema),
  description: Schema.optional(Schema.String),
});

export type Toast = typeof ToastSchema.Type;

export class Notify extends Command.Service<Notify>()("toasts/Notify", {
  args: ToastSchema.fields,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* notifyLayer() {
      const toaster = yield* Toaster;

      return Effect.fnUntraced(function* notify({ description, title, type }) {
        const id = `toast-${yield* Random.nextInt}`;

        yield* toaster.add({ id, title, type, description });
      });
    }),
  );
}

export const notifyFailure = ({ message }: Failure) =>
  Notify.make({ title: message, type: "error" });
