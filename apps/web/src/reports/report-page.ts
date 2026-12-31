import { Schema } from "effect";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ofBook } from "#api/book-data";
import { GetSavedReport, ListDashboards } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { ReportLoading } from "./components/ReportShell.ts";
import { ReportRoute } from "./exploration.ts";
import type { ReportPropsValue, ReportSpec } from "./exploration.ts";
import { findSource } from "./find-source.ts";

interface Placed {
  readonly key: string;
  readonly props: ReportPropsValue;
}

type Report<R> = (h: Html.H<never>, placed: Placed) => View.Content<never, R>;

export const reportPage = <S extends object, R>(
  { title, type }: ReportSpec<S>,
  report: Report<R>,
  waiting?: (h: Html.H<never>) => View.Content<never>,
) =>
  Html.component({
    name: `${title} page`,
    props: Schema.Struct({ route: ReportRoute }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { book: OpenBook },
    queries: {
      saved: {
        query: GetSavedReport,
        args: ({ props, reads }) =>
          props.route.search.report === undefined
            ? undefined
            : { params: { book: reads.book.id, id: props.route.search.report } },
        dropPrevious: true,
      },
      pages: {
        query: ListDashboards,
        args: ({ props, reads }) =>
          props.route.search.widget === undefined ? undefined : ofBook({ reads }),
      },
    },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { route } = h.props;
      const found = findSource(
        type,
        { report: route.search.report, widget: route.search.widget },
        h.queries,
      );
      return "waiting" in found
        ? ReportLoading(h, {
            name: title,
            result: found.waiting,
            ...(waiting !== undefined && { actions: waiting(h) }),
          })
        : report(h, { key: found.saved?.id ?? "new", props: { route, ...found } });
    },
  });
