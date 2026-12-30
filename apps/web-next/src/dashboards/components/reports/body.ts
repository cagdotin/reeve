import { AccountScope } from "@reeve/contract/catalog";
import { Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { TargetSchema } from "../widget-result.ts";

export const bodyProps = <S extends Schema.Top>(settings: S) =>
  Schema.Struct({
    settings,
    scope: Schema.optional(AccountScope),
    target: Schema.NullOr(TargetSchema),
  });

export const scoped = (scope: AccountScope | undefined) => (scope === undefined ? {} : { scope });

export const CHART = "grid min-h-0 flex-1 grid-rows-[0_1fr]";

export const PLAIN = "font-sans";

export const Headline = <M>(
  h: Html.H<M>,
  figure: View.Content<M> | string,
  below: View.Content<M> | string,
) =>
  h.div
    .class("grid gap-0.5")
    .children(
      h.span.class("text-xl font-semibold").children(figure),
      h.span.class("text-xs text-muted-foreground").children(below),
    );
