import type { Book } from "@reeve/contract";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import type { Query, View } from "effect/ui";
import { Html } from "effect/ui/html";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { WidgetResult } from "./widget-result.ts";
import type { Target } from "./widget-result.ts";

export const RetryMessage = UiSchema.TaggedEnum({ ClickedRetry: {} });

interface Problem {
  readonly message: string;
}

interface Targeted {
  readonly target: Target | null;
}

interface Shown<Props, Answer> {
  readonly book: Book;
  readonly props: Props;
  readonly answer: Answer;
}

interface WidgetOptions<
  Self,
  Key extends string,
  Input extends Schema.Top,
  Answer,
  Failure,
  Props,
> {
  readonly name: string;
  readonly props: Schema.Codec<Props, unknown>;
  readonly query: Query.Service<Self, Key, Input, Schema.Codec<Answer>, Schema.Codec<Failure>>;
  readonly input: (book: Book, props: Props) => Input["Type"];
  readonly view: <M>(h: Html.H<M>, shown: Shown<Props, Answer>) => View.Children<M, never> | string;
}

export const widget = <
  Self,
  Key extends string,
  Input extends Schema.Top,
  Answer,
  Failure extends Problem,
  Props extends Targeted,
>(
  options: WidgetOptions<Self, Key, Input, Answer, Failure, Props>,
) =>
  Html.component({
    name: options.name,
    props: options.props,
    model: Schema.Null,
    message: RetryMessage,
    reads: { book: OpenBook },
    queries: {
      answer: {
        query: options.query,
        args: ({ props, reads }) => options.input(reads.book, props),
      },
    },
  }).make({
    init: () => null,
    update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
    view: (h) =>
      WidgetResult(h, {
        result: h.queries.answer,
        target: h.props.target,
        onRetry: RetryMessage.ClickedRetry(),
        children: (answer) => options.view(h, { book: h.reads.book, props: h.props, answer }),
      }),
  });
