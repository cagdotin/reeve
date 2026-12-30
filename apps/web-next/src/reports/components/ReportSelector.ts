import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { SearchSelect } from "@reeve/ui-next/search-select";
import { OpenBook } from "#books/components/OpenBook";
import { goTo } from "#navigation";
import { AppRoute } from "#routes";
import { ListSavedReports } from "../queries/ListSavedReports.ts";
import { reportAt, reportChoices } from "../report-choices.ts";

const ReportSelectorMessage = UiSchema.TaggedEnum({ Picked: { value: Schema.String } });

export const ReportSelector = Html.component({
  name: "ReportSelector",
  props: Schema.Struct({ name: Schema.String, route: AppRoute }),
  model: Schema.Null,
  message: ReportSelectorMessage,
  reads: { book: OpenBook },
  queries: {
    saved: {
      query: ListSavedReports,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
}).make({
  init: () => null,
  update: ($, { value }) => (value === reportAt($.props.route) ? $.model : $.run(goTo(value))),
  view: (h) =>
    SearchSelect(h, {
      props: {
        items: reportChoices(AsyncResult.getOrElse(h.queries.saved, () => [])),
        value: reportAt(h.props.route),
        shown: h.props.name,
        label: `Report: ${h.props.name}`,
        popupLabel: "Reports",
        search: "Search reports",
        empty: "No report matches",
      },
      onEmit: { Picked: ({ value }) => ReportSelectorMessage.Picked({ value }) },
    }),
});
