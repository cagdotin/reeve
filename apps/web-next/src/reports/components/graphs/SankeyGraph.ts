import type { Book } from "@reeve/contract";
import type { SankeyReport } from "@reeve/contract/catalog";
import type { Html } from "effect/ui/html";
import { SankeyChart } from "@reeve/ui-next/charts/sankey";
import { cn } from "@reeve/ui-next/cn";
import { flowColor } from "../../sankey.ts";
import { inFull } from "./look.ts";
import type { GraphLook } from "./look.ts";

export interface SankeyGraphOptions extends GraphLook {
  readonly book: Book;
  readonly report: SankeyReport;
  readonly showPercentages?: boolean | undefined;
}

export const SankeyGraph = <M>(h: Html.H<M>, options: SankeyGraphOptions) => {
  const { book, busy, compact = false, report, showPercentages = false } = options;
  const { links, nodes } = report;
  const format = inFull(book);
  const className = options.class ?? "h-[32rem]";

  if (!nodes.some(({ hidden, value }) => !hidden && value > 0)) {
    return h.div
      .class(cn("min-h-0 min-w-0", className))
      .children(
        h.div
          .class("flex h-full items-center justify-center text-sm text-muted-foreground")
          .children("No money moved in this range."),
      );
  }

  return SankeyChart(h, {
    key: "sankey",
    label: "Money flow",
    busy,
    compact,
    class: className,
    format,
    nodes: nodes.map((node) => ({
      name: node.name,
      color: flowColor(node),
      hidden: node.hidden,
      ...(showPercentages &&
        node.percentage !== null && { caption: `${node.percentage.toFixed(1)}%` }),
    })),
    links: links.map(({ colorNode, source, target, tooltip, value }) => ({
      source,
      target,
      value,
      color: flowColor(colorNode === null ? undefined : nodes[colorNode]),
      folded: tooltip.map((part) => ({
        key: part.name,
        label: part.name,
        text: format(part.value),
      })),
    })),
  });
};
