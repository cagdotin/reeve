import { Layer, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { TooltipCard } from "@reeve/ui-next/charts/parts";
import { RowsChart, rowsHeight } from "@reeve/ui-next/charts/rows";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import { OutlineToggles } from "@reeve/ui-next/outline-toggles";
import { inBook } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { money } from "#books/format";
import {
  DataTable,
  Figure,
  Figures,
  HEADLINE,
  MoneyFigure,
  Stack,
} from "#reports/components/report-parts";
import { ReportSelector } from "#reports/components/ReportSelector";
import { TimeFramePicker, WholeFrame } from "#reports/components/TimeFramePicker";
import { liveFrame } from "#reports/frames";
import { compactMoney } from "#reports/labels";
import { RunCustomReport } from "#reports/queries/RunCustomReport";
import { AppRoute } from "#routes";
import { Page, QueryBody } from "#shell/components/Page";
import { ItemSpending } from "../queries/ItemSpending.ts";
import {
  CHARTED,
  frameDays,
  GROUP_KEYS,
  GROUPS,
  groupWords,
  largestFirst,
  shareText,
} from "../spending.ts";
import type { SpendingGroup } from "../spending.ts";

const NAME = "Item spending";

const MONTHS = 3;

const GroupBySchema = Schema.Literals(GROUP_KEYS);

const ItemSpendingMessage = UiSchema.TaggedEnum({
  PickedFrame: { frame: WholeFrame },
  PickedGroup: { groupBy: GroupBySchema },
  ToggledAllocate: {},
});

const ItemSpendingDefinition = Html.component({
  name: "ItemSpendingPage",
  props: Schema.Struct({ route: AppRoute.subset(["ReportItems"]) }),
  model: Schema.Struct({ frame: WholeFrame, groupBy: GroupBySchema, allocate: Schema.Boolean }),
  message: ItemSpendingMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: ItemSpending,
      args: ({ model: { allocate, frame, groupBy }, reads }) =>
        inBook(reads.book, { ...frameDays(frame), groupBy, allocate }),
    },
  },
});

const Graph = ItemSpendingDefinition.fragment((h, groups: readonly SpendingGroup[]) => {
  const { book } = h.reads;

  const rows = groups.slice(0, CHARTED).map(({ amount, id, name }) => ({
    key: id ?? "none",
    label: name,
    value: amount,
  }));

  return h.div.style({ height: `${rowsHeight(rows.length)}px` }).children(
    RowsChart(h, {
      key: "items",
      label: NAME,
      class: "h-full",
      rows,
      color: seriesColor(0),
      format: compactMoney,
      busy: h.queries.report.waiting,
      tooltip: (index) => {
        const row = rows[index];

        return row === undefined
          ? null
          : TooltipCard(h, {
              title: row.label,
              rows: [
                {
                  key: "amount",
                  label: "Spent",
                  text: money(book, row.value),
                  color: seriesColor(0),
                  mark: "rect",
                },
              ],
            });
      },
    }),
  );
});

export const ItemSpendingPageNoDeps = ItemSpendingDefinition.make({
  init: () => ({ frame: liveFrame(MONTHS), groupBy: "item_category" as const, allocate: true }),
  update: {
    PickedFrame: ($, { frame }) => $.evolve({ frame: () => frame }),
    PickedGroup: ($, { groupBy }) => $.evolve({ groupBy }),
    ToggledAllocate: ($) => $.evolve({ allocate: !$.model.allocate }),
  },
  view: (h, { allocate, frame, groupBy }) => {
    const { book } = h.reads;
    const words = groupWords(groupBy);

    return Page(h, {
      title: NAME,
      context: ReportSelector(h, { props: { name: NAME, route: h.props.route } }),
      children: [
        h.div.class("grid gap-2 pt-1 pb-4").children(
          h.div.class("flex flex-wrap items-center gap-2").children(
            TimeFramePicker(h, {
              props: { frame },
              onEmit: { Picked: (picked) => ItemSpendingMessage.PickedFrame(picked) },
            }),
            OutlineToggles(h, {
              key: "group-by",
              label: "Group by",
              items: GROUPS,
              value: groupBy,
              onPick: (picked) => ItemSpendingMessage.PickedGroup({ groupBy: picked }),
            }),
            Button(h, { variant: allocate ? "secondary" : "outline" })
              .attr(
                "title",
                "Spread each receipt's tax and discounts over its lines, so the groups add up to what was paid",
              )
              .on("click", ItemSpendingMessage.ToggledAllocate())
              .children(allocate ? "With tax and discounts" : "Line totals only"),
          ),
        ),
        h.div.class("grid grid-cols-[minmax(0,1fr)] gap-5").children(
          QueryBody(h, h.queries.report, ({ groups, total }) => {
            const ranked = largestFirst(groups);

            return ranked.length === 0
              ? h.p
                  .class("p-10 text-center text-sm text-muted-foreground")
                  .children(
                    "No receipt lines in this range. ",
                    h.a
                      .class("underline")
                      .attr("href", AppRoute.Receipts.href())
                      .children("Add receipts"),
                    " to see what their items cost.",
                  )
              : Stack(h).children(
                  Figures(h).children(
                    MoneyFigure(h, book, "Spent on items", total, { class: HEADLINE }),
                    Figure(h, words.plural, String(ranked.length)),
                  ),
                  Graph(h, ranked),
                  DataTable(h, {
                    book,
                    rows: ranked,
                    rowKey: ({ id }) => id ?? "none",
                    columns: [
                      { key: "name", label: words.label, value: ({ name }) => name },
                      {
                        key: "lines",
                        label: "Lines",
                        end: true,
                        value: ({ lines }) => String(lines),
                      },
                      { key: "amount", label: "Spent", tone: "none", money: (row) => row.amount },
                      {
                        key: "share",
                        label: "Share",
                        end: true,
                        value: ({ amount }) => shareText(amount, total),
                      },
                    ],
                  }),
                );
          }),
        ),
      ],
    });
  },
});

export const ItemSpendingPage = ItemSpendingPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(ItemSpending.layer, RunCustomReport.layer)),
);
