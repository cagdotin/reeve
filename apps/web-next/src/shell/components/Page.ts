import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Spinner } from "@reeve/ui-next/spinner";
import { describeFailure } from "#api/failure";
import { InSlot } from "../services/FrameSlots.ts";
import { QueryFailure } from "./QueryFailure.ts";

const MAIN = {
  column:
    "@container mx-auto flex w-full max-w-[1240px] min-w-0 flex-1 flex-col px-(--page-gutter) pt-10 pb-10 max-md:pt-4 max-md:pb-6",
  window: "@container flex min-w-0 flex-1 flex-col",
};

export type Loaded<A> = AsyncResult.AsyncResult<A, { readonly message: string }>;

export const isLoaded = (result: Loaded<unknown>) => Option.isSome(AsyncResult.value(result));

export const QueryBody = <M, A, R>(
  h: Html.H<M>,
  result: Loaded<A>,
  content: (value: A) => View.Content<M, R>,
) => {
  const value = AsyncResult.value(result);
  const failure = AsyncResult.isFailure(result) ? AsyncResult.error(result) : Option.none();

  return h.div.class("flex min-w-0 flex-1 flex-col").children(
    Option.isNone(failure)
      ? null
      : QueryFailure(h, {
          props: { failure: describeFailure(failure.value), kept: Option.isSome(value) },
        }),
    Option.match(value, {
      onSome: content,
      onNone: () =>
        Option.isSome(failure)
          ? null
          : h.div
              .class("flex flex-1 items-center justify-center p-10")
              .children(Spinner(h, "size-6")),
    }),
  );
};

export interface PageOptions<M, C, R, A> {
  readonly title: string;
  readonly width?: keyof typeof MAIN;
  readonly context?: View.Content<M, R>;
  readonly actions?: View.Content<M, A>;
  readonly children: C;
}

export const Page = <M, C extends View.Children<M>, R = never, A = never>(
  h: Html.H<M>,
  options: PageOptions<M, C, R, A>,
) =>
  h.div
    .class("contents")
    .children(
      InSlot(
        h,
        "title",
        h.h1.class("min-w-0 truncate text-sm font-medium").children(options.title),
      ),
      options.context === undefined
        ? null
        : InSlot(h, "context", h.div.class("contents").children(options.context)),
      options.actions === undefined
        ? null
        : InSlot(h, "actions", h.div.class("contents").children(options.actions)),
      h.main.class(MAIN[options.width ?? "column"]).children(options.children),
    );
