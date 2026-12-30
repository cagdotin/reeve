import type { AgeOfMoneyReport } from "@reeve/contract/catalog";
import { format, parseISO } from "date-fns";
import type { Html } from "effect/ui/html";
import { CartesianChart } from "@reeve/ui-next/charts/cartesian";
import { TOOLTIP_CARD } from "@reeve/ui-next/charts/parts";
import { seriesColor } from "@reeve/ui-next/charts/theme";
import { cn } from "@reeve/ui-next/cn";
import { ageText, ageTicks, TARGET_AGE } from "../../age.ts";
import { intervalLabel } from "../../labels.ts";
import type { GraphLook } from "./look.ts";

export interface AgeOfMoneyGraphOptions extends GraphLook {
  readonly report: AgeOfMoneyReport;
}

const AXIS_WIDTH = 40;

const MONTH_LENGTH = 7;

const periodTitle = (date: string) =>
  format(parseISO(date), date.length === MONTH_LENGTH ? "MMMM yyyy" : "MMM d, yyyy");

export const AgeOfMoneyGraph = <M>(h: Html.H<M>, options: AgeOfMoneyGraphOptions) => {
  const { busy, class: className, compact = false, report } = options;
  const { points } = report;
  const ages = points.map(({ ageOfMoney }) => ageOfMoney);

  if (points.length === 0) {
    return h.div
      .class(
        cn("flex items-center justify-center text-sm text-muted-foreground", className ?? "h-80"),
      )
      .children("No spending to age in this range.");
  }

  return h.div.class(className ?? "grid h-80 grid-rows-[0_1fr]").children(
    h.span,
    CartesianChart(h, {
      key: "age-of-money",
      label: "Age of money",
      busy,
      compact,
      slots: { labels: points.map(({ date }) => intervalLabel(date)) },
      values: { format: (age) => `${age}d`, ticks: ageTicks(ages), width: AXIS_WIDTH },
      margin: { top: 8 },
      series: [
        {
          kind: "area",
          key: "age",
          label: "Age of money",
          color: seriesColor(0),
          values: ages,
          fill: "fade",
        },
      ],
      marks: compact
        ? []
        : [
            {
              at: "value",
              value: TARGET_AGE,
              color: seriesColor(2),
              dash: "5 5",
              label: `${TARGET_AGE} days`,
            },
          ],
      tooltip: (index) => {
        const point = points[index];

        return point === undefined
          ? null
          : h.div
              .class(TOOLTIP_CARD)
              .children(
                h.div
                  .class("mb-1 font-medium text-muted-foreground")
                  .children(periodTitle(point.date)),
                h.span.class("font-medium tabular-nums").children(ageText(point.ageOfMoney)),
              );
      },
    }),
  );
};
