import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Spinner } from "@reeve/ui/spinner";
import { describeFailure } from "#api/failure";
import { TellPage } from "#host/services/TellHost";
import { InSlot } from "../services/FrameSlots.ts";
import { QueryFailure } from "./QueryFailure.ts";

const MAIN = {
  column:
    "@container mx-auto flex w-full max-w-[1240px] min-w-0 flex-1 flex-col px-(--page-gutter) pt-10 pb-10 max-md:pt-4 max-md:pb-6",
  window: "@container flex min-w-0 flex-1 flex-col",
};

export type Loaded<A> = AsyncResult.AsyncResult<A, { readonly message: string }>;

export const isLoaded = (result: Loaded<unknown>) => Option.isSome(AsyncResult.value(result));

export const failureOf = (result: Loaded<unknown>) =>
  AsyncResult.isFailure(result)
    ? Option.map(AsyncResult.error(result), describeFailure)
    : Option.none();

export const FailureNote = <M>(h: Html.H<M>, result: Loaded<unknown>) =>
  Option.match(failureOf(result), {
    onNone: () => null,
    onSome: (failure) => QueryFailure(h, { props: { failure, kept: isLoaded(result) } }),
  });

export const QueryBody = <M, A, R>(
  h: Html.H<M>,
  result: Loaded<A>,
  content: (value: A) => View.Content<M, R>,
) =>
  h.div.class("flex min-w-0 flex-1 flex-col").children(
    FailureNote(h, result),
    Option.match(AsyncResult.value(result), {
      onSome: content,
      onNone: () =>
        Option.isSome(failureOf(result))
          ? null
          : h.div
              .class("flex flex-1 items-center justify-center p-10")
              .children(Spinner(h, "size-6")),
    }),
  );

interface PageOptions<M, C, R, A> {
  readonly title: string;
  readonly width?: keyof typeof MAIN;
  readonly context?: View.Content<M, R>;
  readonly actions?: View.Content<M, A>;
  readonly children: C;
  readonly search?: string;
  readonly selected?: readonly string[];
}

export const Page = <M, C extends View.Children<M>, R = never, A = never>(
  h: Html.H<M>,
  options: PageOptions<M, C, R, A>,
) =>
  h.div.class("contents").children(
    InSlot(
      h,
      "title",
      h.h1
        .class("min-w-0 truncate text-sm font-medium")
        .attr("title", options.title)
        .children(options.title),
    ),
    options.context === undefined
      ? null
      : InSlot(h, "context", h.div.class("contents").children(options.context)),
    options.actions === undefined
      ? null
      : InSlot(h, "actions", h.div.class("contents").children(options.actions)),
    h.main
      .class(MAIN[options.width ?? "column"])
      .onMount(
        TellPage({
          title: options.title,
          search: options.search === undefined || options.search === "" ? null : options.search,
          selected: options.selected ?? [],
        }),
      )
      .children(options.children),
  );
