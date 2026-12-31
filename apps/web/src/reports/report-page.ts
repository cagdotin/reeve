import { NotFound } from "@reeve/contract";
import type { ReportType, SavedReport, SavedReportInfo } from "@reeve/contract/catalog";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import { Html } from "effect/ui/html";
import { GetSavedReport } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { ReportLoading } from "./components/ReportShell.ts";
import { ReportRoute } from "./exploration.ts";
import type { ReportPropsValue, ReportSpec } from "./exploration.ts";

const isNotFound = Schema.is(NotFound);

interface Placed {
  readonly key: string;
  readonly props: ReportPropsValue;
}

type Report<R> = (h: Html.H<never>, placed: Placed) => View.Content<never, R>;

const heldBy = (info: SavedReportInfo, type: ReportType): SavedReport | null =>
  "definition" in info && info.definition.type === type ? info : null;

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
    },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { route } = h.props;
      const { saved: result } = h.queries;
      const place = (saved: SavedReport | null, missing = false) =>
        report(h, { key: saved?.id ?? "new", props: { route, saved, missing } });
      if (route.search.report === undefined) {
        return place(null);
      }
      const gone = Option.exists(AsyncResult.error(result), isNotFound);
      if (gone) {
        return place(null, true);
      }
      return Option.match(AsyncResult.value(result), {
        onSome: (info) => place(heldBy(info, type)),
        onNone: () =>
          ReportLoading(h, {
            name: title,
            route,
            result,
            ...(waiting !== undefined && { actions: waiting(h) }),
          }),
      });
    },
  });
