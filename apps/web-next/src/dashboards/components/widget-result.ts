import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { RotateCw } from "@reeve/ui-next/icons";
import { describeFailure } from "#api/failure";
import type { Loaded } from "#shell/components/Page";

export const TargetSchema = Schema.Struct({ href: Schema.String, label: Schema.String });

export type Target = typeof TargetSchema.Type;

export interface WidgetNoteOptions<M, R> {
  readonly title: string;
  readonly detail?: string;
  readonly action?: View.Content<M, R>;
}

export const WidgetNote = <M, R = never>(
  h: Html.H<M>,
  { action, detail, title }: WidgetNoteOptions<M, R>,
) =>
  h.div
    .class("flex flex-1 flex-col items-start justify-center gap-1.5 text-xs")
    .children(
      h.p.class("font-medium").children(title),
      detail === undefined || detail === ""
        ? null
        : h.p.class("line-clamp-2 text-muted-foreground").children(detail),
      action ?? null,
    );

export const Retry = <M>(h: Html.H<M>, onRetry: M) =>
  Button(h, { variant: "outline" }).on("click", onRetry).children(Icon(h, RotateCw), "Retry");

export const WidgetLoading = <M>(h: Html.H<M>) =>
  h.output
    .class("block flex-1 animate-pulse rounded-md bg-muted/60 motion-reduce:animate-none")
    .attr("aria-label", "Loading");

export interface WidgetResultOptions<M, A, R> {
  readonly result: Loaded<A>;
  readonly target: Target | null;
  readonly onRetry: M;
  readonly isEmpty?: (value: A) => boolean;
  readonly empty?: string;
  readonly children: (value: A) => View.Children<M, R>;
}

const LINKED =
  "-m-1 flex min-h-0 flex-1 flex-col gap-2 rounded-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const WidgetResult = <M, A, R = never>(
  h: Html.H<M>,
  options: WidgetResultOptions<M, A, R>,
) => {
  const { onRetry, result, target } = options;
  const value = AsyncResult.value(result);
  const failure = AsyncResult.isFailure(result) ? AsyncResult.error(result) : Option.none();

  if (Option.isNone(value)) {
    return h.div.class("contents").children(
      Option.isNone(failure)
        ? WidgetLoading(h)
        : WidgetNote(h, {
            title: "This widget could not be loaded.",
            detail: describeFailure(failure.value).message,
            action: Retry(h, onRetry),
          }),
    );
  }

  const content =
    options.isEmpty?.(value.value) === true
      ? [
          h.p
            .class("flex flex-1 items-center text-xs text-muted-foreground")
            .children(options.empty ?? "Nothing to show yet."),
        ]
      : options.children(value.value);

  return h.div
    .class("contents")
    .children(
      target === null
        ? h.div.key("content").class("contents").children(content)
        : h.a
            .key("linked")
            .class(LINKED)
            .attrs({ href: target.href, tabindex: "-1" })
            .children(content),
      Option.isNone(failure)
        ? null
        : h.div
            .class("flex shrink-0 items-center gap-2 text-xs text-muted-foreground")
            .children(
              h.span
                .class("min-w-0 flex-1 truncate")
                .children("Could not refresh. Showing earlier figures."),
              Retry(h, onRetry),
            ),
    );
};
