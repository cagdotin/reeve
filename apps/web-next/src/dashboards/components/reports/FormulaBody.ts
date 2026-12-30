import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { writeTo } from "#api/book-data";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { formulaText } from "#reports/formula";
import { EvaluateFormula } from "#reports/queries/EvaluateFormula";
import { FormulaSettings } from "#reports/settings";
import { RetryMessage } from "../retrying.ts";
import { WidgetResult } from "../widget-result.ts";
import { bodyProps } from "./body.ts";

export const FormulaBody = Html.component({
  name: "FormulaBody",
  props: Schema.Struct({ ...bodyProps(FormulaSettings).fields, fontSize: Schema.Finite }),
  model: Schema.Null,
  message: RetryMessage,
  reads: { book: OpenBook },
  queries: {
    report: {
      query: EvaluateFormula,
      args: ({ props, reads }) => {
        const { formula = "=0", queries = {} } = props.settings;

        return writeTo(reads.book, { formula, queries });
      },
    },
  },
}).make({
  init: () => null,
  update: { ClickedRetry: ($) => $.run(RefreshBook.make()) },
  view: (h) => {
    const { fontSize, target } = h.props;

    return WidgetResult(h, {
      result: h.queries.report,
      target,
      onRetry: RetryMessage.ClickedRetry(),
      children: ({ error, result }) => [
        h.div.class("flex flex-1 items-center justify-center").children(
          error === null
            ? h.span
                .class("font-semibold")
                .style({ fontSize: `${fontSize}px` })
                .children(formulaText(result))
            : h.span.class("text-xs text-destructive-foreground").children(error),
        ),
      ],
    });
  },
});
