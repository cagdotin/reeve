import type { Book } from "@reeve/contract";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ChartLegend } from "@reeve/ui-next/charts/parts";
import type { LegendItem } from "@reeve/ui-next/charts/parts";
import { money } from "#books/format";
import { compactMoney } from "../../labels.ts";

export interface GraphLook {
  readonly compact?: boolean;
  readonly busy?: boolean;
  readonly class?: string;
}

export const MONEY_AXIS = { format: compactMoney };

export const inFull = (book: Book) => (amount: number) => money(book, amount);

export const GraphFrame = <M, R>(
  h: Html.H<M>,
  { class: className, compact = false }: GraphLook,
  legend: readonly LegendItem[],
  chart: View.Content<M, R>,
) =>
  h.div
    .class(className ?? "grid h-80 grid-rows-[auto_1fr] gap-2")
    .children(compact || legend.length === 0 ? h.span : ChartLegend(h, { items: legend }), chart);
