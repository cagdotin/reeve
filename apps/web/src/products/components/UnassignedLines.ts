import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import type { Output } from "@reeve/contract/operations";
import { Button, buttonClass } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { ExternalLink, Sparkles } from "@reeve/ui/icons";
import { Spinner } from "@reeve/ui/spinner";
import { inBook } from "#api/book-data";
import { AssignProduct, ListUnassignedLines } from "#api/operations";
import { Money } from "#books/components/Money";
import { OpenBook } from "#books/components/OpenBook";
import { day } from "#books/format";
import { FilterBar, FilterChip, TableEmpty, TableHeader, TableRow } from "#components/table";
import { AppRoute } from "#routes";
import { isLoaded } from "#shell/components/Page";
import { groupLines, matchesLine } from "../lines.ts";
import type { LineGroup } from "../lines.ts";
import { ProductPicker } from "./ProductPicker.ts";

type UnassignedLine = Output<"list_unassigned_lines">["lines"][number];

const PAGE = 200;

const SHOWN_SUGGESTIONS = 2;

const DATE = "w-22 shrink-0 tabular-nums text-muted-foreground @max-xl:hidden";

const LINE = "min-w-0 flex-1 truncate";

const STORE = "w-28 shrink-0 truncate text-muted-foreground @max-3xl:hidden";

const TOTAL = "flex w-18 shrink-0 justify-end tabular-nums";

const ASSIGN =
  "flex w-[28rem] shrink-0 items-center gap-2 @max-3xl:order-last @max-3xl:w-full @max-3xl:basis-full";

const SUGGESTED = "flex min-w-0 flex-1 items-center gap-1 overflow-hidden";

const PICKER = "w-36 shrink-0";

const OPEN = "flex w-6 shrink-0 justify-center";

const UnassignedMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  ClickedMore: {},
  ClickedAssign: { line: Schema.String, product: Schema.String, remember: Schema.Boolean },
  ClickedNamed: {},
  ClearedNamed: {},
  ClickedLeave: {},
});

export const UnassignedLinesEvents = UiSchema.TaggedEnum({
  PickedNamed: {},
  ClearedNamed: {},
  Left: {},
});

const UnassignedDefinition = Html.component({
  name: "UnassignedLines",
  props: Schema.Struct({ namedOnly: Schema.Boolean, named: Schema.Finite }),
  model: Schema.Struct({ limit: Schema.Finite, query: Schema.String }),
  message: UnassignedMessage,
  events: UnassignedLinesEvents,
  reads: { book: OpenBook },
  queries: {
    lines: {
      query: ListUnassignedLines,
      args: ({ model: { limit }, props, reads }) =>
        inBook(reads.book, props.namedOnly ? { limit, named: true } : { limit }),
    },
  },
});

const Header = UnassignedDefinition.fragment((h) =>
  TableHeader(h).children(
    h.span.class(DATE).children("Last"),
    h.span.class(LINE).children("Line"),
    h.span.class(STORE).children("Store"),
    h.span.class(TOTAL).children("Total"),
    h.span
      .class(cn(ASSIGN, "@max-3xl:hidden"))
      .children(
        h.span.class(SUGGESTED).children("Suggested"),
        h.span.class(PICKER).children("Product"),
      ),
    h.span.class(OPEN),
  ),
);

const Row = UnassignedDefinition.fragment(
  (h, { key, line, lines: count, total }: LineGroup<UnassignedLine>) => {
    const { book } = h.reads;
    const { code, id, payee, payeeId, receiptId, suggestions, text } = line;
    return TableRow(h, {
      key,
      class: "h-auto min-h-9 flex-wrap gap-y-1 py-1",
      children: [
        h.span.class(DATE).children(day(book, line.date)),
        h.span
          .class(LINE)
          .attr("title", text)
          .children(
            text,
            code === null
              ? null
              : h.span.class("ms-1.5 font-mono text-xs text-muted-foreground").children(code),
            count > 1
              ? h.span
                  .class("ms-1.5 text-xs text-muted-foreground")
                  .attr("title", `${count} lines printed alike at this store`)
                  .children(`× ${count}`)
              : null,
          ),
        h.span.class(STORE).children(payee ?? "No store"),
        h.span.class(TOTAL).children(Money(h, book, { amount: total, tone: "none" })),
        h.span.class(ASSIGN).children(
          h.span.class(SUGGESTED).children(
            suggestions.slice(0, SHOWN_SUGGESTIONS).map(({ matched, product, productId, score }) =>
              Button(h, { variant: "outline", class: "min-w-0 max-w-full" })
                .key(productId)
                .attrs({
                  "aria-label": `Assign ${product} to ${text}`,
                  title: `Matched “${matched}”; remembers it for the store`,
                })
                .on(
                  "click",
                  UnassignedMessage.ClickedAssign({
                    line: id,
                    product: productId,
                    remember: payeeId !== null,
                  }),
                )
                .children(
                  Icon(h, Sparkles),
                  h.span.class("truncate").children(product),
                  h.span.class("text-muted-foreground").children(`${Math.round(score * 100)}%`),
                ),
            ),
          ),
          h.span
            .class(PICKER)
            .children(ProductPicker(h, { key: `product-${line.id}`, props: { line, payeeId } })),
        ),
        h.span.class(OPEN).children(
          h.a
            .class(
              buttonClass({ size: "icon-xs", variant: "ghost", class: "text-muted-foreground" }),
            )
            .attrs({
              href: AppRoute.Receipt.href({ params: { receipt: receiptId } }),
              "aria-label": `Open the receipt of ${text}`,
            })
            .children(Icon(h, ExternalLink)),
        ),
      ],
    });
  },
);

export const UnassignedLines = UnassignedDefinition.make({
  init: () => ({ limit: PAGE, query: "" }),
  update: {
    UpdatedQuery: ($, { query }) => $.evolve({ query }),
    ClickedMore: ($) => $.evolve({ limit: (limit) => limit + PAGE }),
    ClickedAssign: ($, { line, product, remember }) =>
      $.run(
        AssignProduct.make({
          params: { book: $.reads.book.id, line },
          payload: { productId: product, remember, applyToSimilar: true },
        }).pipe(Command.asNoop),
      ),
    ClickedNamed: ($) => $.emit(UnassignedLinesEvents.PickedNamed()),
    ClearedNamed: ($) => $.emit(UnassignedLinesEvents.ClearedNamed()),
    ClickedLeave: ($) => $.emit(UnassignedLinesEvents.Left()),
  },
  view: (h, { query }) => {
    const { lines: result } = h.queries;
    const { named, namedOnly } = h.props;
    const { lines, total } = AsyncResult.getOrElse(result, () => ({ lines: [], total: 0 }));
    const shown = lines.filter((line) => matchesLine(line, query));
    const groups = groupLines(shown);
    const loaded = isLoaded(result);
    return h.div.class("contents").children(
      FilterBar(h, {
        testId: "unassigned-filters",
        search: "Search lines",
        query,
        onQuery: (text) => UnassignedMessage.UpdatedQuery({ query: text }),
        shown: shown.length,
        total,
        head: Header(h),
        filters: [
          FilterChip(h, {
            label: "Lines without a product",
            clearLabel: "Back to all products",
            onClear: UnassignedMessage.ClickedLeave(),
          }),
          namedOnly
            ? FilterChip(h, {
                label: "Matches a known name",
                clearLabel: "Show every line without a product",
                onClear: UnassignedMessage.ClearedNamed(),
              })
            : null,
          !namedOnly && named > 0
            ? Button(h, { variant: "ghost" })
                .attr("title", "Only lines printed exactly like a product's name or alias")
                .on("click", UnassignedMessage.ClickedNamed())
                .children(`${named} with a known name`)
            : null,
        ],
      }),
      loaded ? null : h.div.class("flex justify-center p-10").children(Spinner(h)),
      groups.map((group) => Row(h, group)),
      loaded && groups.length === 0
        ? TableEmpty(
            h,
            total === 0 ? "Every receipt line has a product." : "No unassigned line matches.",
          )
        : null,
      lines.length < total
        ? h.div
            .class("flex items-center justify-center gap-3 p-4")
            .children(
              h.span
                .class("text-xs text-muted-foreground tabular-nums")
                .children(`${lines.length} of ${total} loaded`),
              Button(h, { variant: "outline", loading: result.waiting })
                .on("click", UnassignedMessage.ClickedMore())
                .children("Load more"),
            )
        : null,
    );
  },
});
