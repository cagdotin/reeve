import { BalanceForecastReport } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { OpenBook } from "#books/components/OpenBook";
import { plural } from "#components/plural";
import { CONTRIBUTORS_SHOWN, tally } from "../forecast.ts";
import { Amount } from "./report-parts.ts";

const DirectionSchema = Schema.Literals(["inflows", "outflows"]);

const ContributorsMessage = UiSchema.TaggedEnum({
  ToggledAll: { direction: DirectionSchema },
  ClickedSchedule: { schedule: Schema.String },
});

export const ContributorsEvents = UiSchema.TaggedEnum({
  RequestedSchedule: { schedule: Schema.String },
});

const TITLES = { inflows: "Scheduled inflows", outflows: "Scheduled outflows" };

export const ForecastContributors = Html.component({
  name: "ForecastContributors",
  props: Schema.Struct({
    contributors: BalanceForecastReport.fields.contributors.members[0],
    busy: Schema.Boolean,
  }),
  model: Schema.Struct({ whole: Schema.Array(DirectionSchema) }),
  message: ContributorsMessage,
  events: ContributorsEvents,
  reads: { book: OpenBook },
}).make({
  init: () => ({ whole: [] }),
  update: {
    ToggledAll: ($, { direction }) =>
      $.evolve({
        whole: (whole) =>
          whole.includes(direction)
            ? whole.filter((each) => each !== direction)
            : [...whole, direction],
      }),
    ClickedSchedule: ($, { schedule }) =>
      $.emit(ContributorsEvents.RequestedSchedule({ schedule })),
  },
  view: (h, { whole }) => {
    const { busy, contributors } = h.props;
    const { book } = h.reads;
    const headingId = h.id("heading");

    const note = (text: string) =>
      h.div.key(text).class("text-xs text-muted-foreground").children(text);

    const table = (direction: typeof DirectionSchema.Type) => {
      const rows = contributors[direction];
      const showsAll = whole.includes(direction);
      const visible = showsAll ? rows : rows.slice(0, CONTRIBUTORS_SHOWN);
      const rest = rows.slice(visible.length);

      return h.div
        .key(direction)
        .class("min-w-0 flex-[1_1_22rem]")
        .children(
          h.table.class("w-full text-[13px]").children(
            h.caption.class("mb-2 text-left font-medium").children(TITLES[direction]),
            h.thead
              .class("text-xs text-muted-foreground")
              .children(
                h.tr.children(
                  h.th.class("py-1 text-left font-normal").children("Schedule"),
                  h.th.class("px-2 py-1 text-right font-normal").children("Occurrences"),
                  h.th.class("py-1 text-right font-normal").children("Net amount"),
                ),
              ),
            h.tbody.children(
              visible.map((each) =>
                h.tr
                  .key(`${each.scheduleId}:${each.amount > 0 ? "in" : "out"}`)
                  .class("border-t")
                  .children(
                    h.td.class("py-1").children(
                      h.button
                        .class(
                          "cursor-pointer text-left font-medium underline underline-offset-2 hover:text-foreground/80",
                        )
                        .attr("type", "button")
                        .on(
                          "click",
                          ContributorsMessage.ClickedSchedule({ schedule: each.scheduleId }),
                        )
                        .children(
                          each.scheduleName === null || each.scheduleName === ""
                            ? "Unnamed schedule"
                            : each.scheduleName,
                        ),
                      each.isAccountless ? note("No account assigned") : null,
                      each.isTransfer ? note("Transfer") : null,
                    ),
                    h.td.class("px-2 text-right tabular-nums").children(String(each.count)),
                    h.td.class("text-right").children(Amount(h, book, each.amount)),
                  ),
              ),
              rest.length === 0
                ? null
                : h.tr
                    .key("rest")
                    .class("border-t text-muted-foreground")
                    .children(
                      h.td.class("py-2").children(`Other ${plural(rest.length, "schedule")}`),
                      h.td
                        .class("px-2 text-right tabular-nums")
                        .children(String(tally(rest).count)),
                      h.td.class("text-right").children(Amount(h, book, tally(rest).amount)),
                    ),
              rows.length === 0
                ? h.tr
                    .key("none")
                    .children(
                      h.td
                        .class("py-3 text-muted-foreground")
                        .attr("colspan", "3")
                        .children("No scheduled contributions in this direction."),
                    )
                : null,
            ),
            h.tfoot.children(
              h.tr
                .class("border-t font-medium")
                .children(
                  h.th
                    .class("py-2 text-left")
                    .attrs({ scope: "row", colspan: "2" })
                    .children("Total"),
                  h.td.class("text-right").children(Amount(h, book, tally(rows).amount)),
                ),
            ),
          ),
          rows.length > CONTRIBUTORS_SHOWN
            ? Button(h, { variant: "link", class: "px-0" })
                .on("click", ContributorsMessage.ToggledAll({ direction }))
                .children(showsAll ? "Show top five" : "Show all")
            : null,
        );
    };

    const facts = [
      { label: "Opening balance", amount: contributors.openingBalance },
      { label: "Recorded transactions (net)", amount: contributors.recordedNet },
      { label: "Scheduled changes (net)", amount: contributors.scheduledNet },
      { label: "Ending balance", amount: contributors.endingBalance },
    ];

    const transfers = contributors.internalTransferCount;

    return h.section
      .class(cn("grid gap-3 transition-opacity", busy && "opacity-60"))
      .attrs({ "aria-labelledby": headingId, "aria-busy": busy ? "true" : "false" })
      .children(
        h.div
          .class("grid gap-1")
          .children(
            h.h2
              .id(headingId)
              .class("text-sm font-semibold")
              .children("What drives this forecast?"),
            h.p
              .class("text-xs text-muted-foreground")
              .children(
                "Upcoming schedules follow this report's range and filters. Select a schedule to edit it. Recorded occurrences are excluded from scheduled changes; transfers between included accounts cancel out.",
              ),
          ),
        h.dl
          .class("flex flex-wrap gap-x-8 gap-y-3")
          .children(
            facts.map(({ amount, label }) =>
              h.div
                .key(label)
                .children(
                  h.dt.class("mb-1 text-xs text-muted-foreground").children(label),
                  h.dd.children(Amount(h, book, amount)),
                ),
            ),
          ),
        h.div.class("flex flex-wrap gap-6").children(table("inflows"), table("outflows")),
        transfers > 0
          ? h.p
              .class("text-xs text-muted-foreground")
              .children(
                `${transfers} internal transfer ${transfers === 1 ? "occurrence has" : "occurrences have"} no net effect.`,
              )
          : null,
      );
  },
});
