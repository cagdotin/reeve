import { Effect, Random, Schema } from "effect";
import { Command } from "effect/ui";
import { Toaster } from "@reeve/ui/toasts";
import type { Failure } from "#api/failure";

const ToastKindSchema = Schema.Literals(["success", "error", "info", "warning"]);

export const ToastSchema = Schema.Struct({
  title: Schema.String,
  type: Schema.optional(ToastKindSchema),
  description: Schema.optional(Schema.String),
});

export type Toast = typeof ToastSchema.Type;

export const showToast = Effect.fnUntraced(function* showToast(
  toaster: Toaster["Service"],
  { description, title, type }: Toast,
) {
  const id = `toast-${yield* Random.nextInt}`;
  yield* toaster.add({ id, title, type, description });
});

export class Notify extends Command.Service<Notify>()("toasts/Notify", {
  args: ToastSchema.fields,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* notifyLayer() {
      const toaster = yield* Toaster;
      return (toast) => showToast(toaster, toast);
    }),
  );
}

export const failureToast = ({ message }: Failure): Toast => ({ title: message, type: "error" });

export const notifyFailure = (failure: Failure) => Notify.make(failureToast(failure));
