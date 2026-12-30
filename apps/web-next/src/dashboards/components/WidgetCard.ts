import type { AccountScope, SavedReportInfo } from "@reeve/contract/catalog";
import { Widget } from "@reeve/contract/catalog";
import { Match, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Ellipsis } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { ListSavedReports } from "#reports/queries/ListSavedReports";
import { scopeLabel } from "#reports/scope";
import { notifyFailure } from "#toasts/services/Notify";
import { ArrangementSchema, directionOf, DirectionSchema } from "../arranging.ts";
import { CopyWidget } from "../services/CopyWidget.ts";
import { RemoveWidget } from "../services/RemoveWidget.ts";
import { localSettings } from "../widget-draft.ts";
import {
  isSavedReport,
  isWidgetType,
  specOf,
  widgetLabel,
  widgetName,
  widgetScopes,
  widgetTarget,
} from "../widget-specs.ts";
import type { WidgetTarget, WidgetType } from "../widget-specs.ts";
import { COPY, widgetMenu } from "../widget-menu.ts";
import { AccountBalances } from "./AccountBalances.ts";
import { CategoryPace } from "./CategoryPace.ts";
import { ComingUp } from "./ComingUp.ts";
import { LatestTransactions } from "./LatestTransactions.ts";
import { Markdown } from "./Markdown.ts";
import { MonthStatus } from "./MonthStatus.ts";
import { ReportWidget } from "./ReportWidget.ts";
import { WidgetHeader } from "./widget-header.ts";
import { Retry, WidgetLoading, WidgetNote } from "./widget-result.ts";
import { WidgetSettings } from "./WidgetSettings.ts";

const UNAVAILABLE = {
  "missing-reference": "Its saved report was deleted.",
  unsupported: "This widget cannot be shown in reeve yet.",
  "invalid-config": "Its settings could not be read.",
};

const DashboardNameSchema = Schema.Struct({ id: Schema.String, name: Schema.String });

const WidgetCardMessage = UiSchema.TaggedEnum({
  Grabbed: { x: Schema.Finite, y: Schema.Finite },
  PressedArrow: { direction: DirectionSchema, resize: Schema.Boolean },
  PickedItem: { value: Schema.String },
  ClosedSettings: {},
  ClickedRemove: {},
  ClickedRetry: {},
  FailedWrite: FailureSchema.fields,
});

export const WidgetCardEvents = UiSchema.TaggedEnum({
  Grabbed: { x: Schema.Finite, y: Schema.Finite },
  PressedArrow: { direction: DirectionSchema, resize: Schema.Boolean },
});

const reported = {
  onSuccess: () => Component.noop,
  onFailure: (problem: { readonly message: string }) =>
    WidgetCardMessage.FailedWrite(describeFailure(problem)),
};

const WidgetCardDefinition = Html.component({
  name: "WidgetCard",
  props: Schema.Struct({
    widget: Widget,
    dashboards: Schema.Array(DashboardNameSchema),
    arrange: Schema.NullOr(ArrangementSchema),
  }),
  model: Schema.Struct({ configuring: Schema.Boolean, attempt: Schema.Finite }),
  message: WidgetCardMessage,
  events: WidgetCardEvents,
  reads: { book: OpenBook },
  queries: {
    reports: {
      query: ListSavedReports,
      args: ({ props, reads }) =>
        props.widget.reportId === null ? undefined : { params: { book: reads.book.id } },
    },
    accounts: {
      query: ListAccounts,
      args: ({ props, reads }) =>
        props.widget.reportId === null ? undefined : inBook(reads.book, {}),
    },
  },
});

interface Shown {
  readonly saved: SavedReportInfo | undefined;
  readonly scope: AccountScope | undefined;
  readonly target: WidgetTarget | null;
}

const guarded = WidgetCardDefinition.fragment((h, attempt: number) => ({
  key: `body:${attempt}`,
  fallback: () =>
    WidgetNote(h, {
      title: "This widget could not be shown.",
      action: Retry(h, WidgetCardMessage.ClickedRetry()),
    }),
}));

const localBody = WidgetCardDefinition.fragment(
  (h, type: WidgetType, target: WidgetTarget | null, attempt: number) => {
    const guard = guarded(h, attempt);
    const { config } = h.props.widget;
    const { content, daysAhead, limit, text_align: align } = localSettings(config);

    return Match.value(type).pipe(
      Match.when("home-insight", () => MonthStatus(h, guard)),
      Match.when("category-pace", () => CategoryPace(h, { ...guard, props: { limit } })),
      Match.when("account-balances", () => AccountBalances(h, guard)),
      Match.when("upcoming-transactions", () =>
        ComingUp(h, { ...guard, props: { daysAhead, limit, target } }),
      ),
      Match.when("recent-transactions", () =>
        LatestTransactions(h, { ...guard, props: { limit, target } }),
      ),
      Match.orElse(() => Markdown(h, content ?? "", align)),
    );
  },
);

const body = WidgetCardDefinition.fragment(
  (h, { saved, scope, target }: Shown, attempt: number) => {
    const { widget } = h.props;
    const spec = specOf(widget.type);

    const unavailable = (title: string) =>
      WidgetNote(h, {
        title,
        action: Button(h, { variant: "outline" })
          .on("click", WidgetCardMessage.ClickedRemove())
          .children("Remove widget"),
      });

    if (widget.availability !== "available") {
      return unavailable(UNAVAILABLE[widget.availability]);
    }

    if (spec === undefined || !isWidgetType(widget.type)) {
      return unavailable(UNAVAILABLE.unsupported);
    }

    if (spec.report === undefined) {
      return localBody(h, widget.type, target, attempt);
    }

    if (Option.isNone(AsyncResult.value(h.queries.reports))) {
      const failure = AsyncResult.error(h.queries.reports);

      return Option.isNone(failure)
        ? WidgetLoading(h)
        : WidgetNote(h, {
            title: "This widget could not be loaded.",
            detail: describeFailure(failure.value).message,
            action: Retry(h, WidgetCardMessage.ClickedRetry()),
          });
    }

    return isSavedReport(saved)
      ? ReportWidget(h, {
          ...guarded(h, attempt),
          props: {
            report: saved,
            fontSize: widget.config?.presentation.fontSize ?? spec.fontSize,
            scope,
            target,
          },
        })
      : unavailable(UNAVAILABLE["missing-reference"]);
  },
);

export const WidgetCard = WidgetCardDefinition.make({
  init: () => ({ configuring: false, attempt: 0 }),
  update: {
    Grabbed: ($, at) => $.emit(WidgetCardEvents.Grabbed(at)),
    PressedArrow: ($, arrow) => $.emit(WidgetCardEvents.PressedArrow(arrow)),
    PickedItem: ($, { value }) => {
      const params = { book: $.reads.book.id, id: $.props.widget.id };

      if (value === "settings") {
        return $.evolve({ configuring: true });
      }

      if (value === "remove") {
        return $.run(RemoveWidget.make({ params }).pipe(Command.match(reported)));
      }

      return value.startsWith(COPY)
        ? $.run(
            CopyWidget.make({ params, payload: { pageId: value.slice(COPY.length) } }).pipe(
              Command.match(reported),
            ),
          )
        : $.model;
    },
    ClosedSettings: ($) => $.evolve({ configuring: false }),
    ClickedRemove: ($) =>
      $.run(
        RemoveWidget.make({
          params: { book: $.reads.book.id, id: $.props.widget.id },
        }).pipe(Command.match(reported)),
      ),
    ClickedRetry: ($) => $.evolve({ attempt: (attempt) => attempt + 1 }).run(RefreshBook.make()),
    FailedWrite: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const { arrange, dashboards, widget } = h.props;
    const reports = AsyncResult.getOrElse(h.queries.reports, () => []);
    const saved = reports.find(({ id }) => id === widget.reportId);
    const spec = specOf(widget.type);
    const isText = spec?.kind === "text";
    const name = widgetName(widget, saved?.name);
    const label = widgetLabel(widget, saved?.name);
    const config = widget.availability === "available" ? widget.config : null;
    const { fixed, opened, shown } = widgetScopes(config, saved);
    const target = arrange === null ? widgetTarget(widget, name, opened) : null;
    const linked = spec?.report === undefined ? null : target;

    const title = isText
      ? null
      : h.span.class("contents").children(
          linked === null
            ? name
            : h.a.class("hover:underline").attr("href", linked.href).children(name),
          fixed === undefined
            ? null
            : h.span.class("ms-1.5 font-normal text-muted-foreground").children(
                `${scopeLabel(
                  fixed,
                  AsyncResult.getOrElse(h.queries.accounts, () => []),
                )} · Fixed`,
              ),
        );

    const menu = Menu(h, {
      key: "menu",
      align: "end",
      groups: widgetMenu({
        target,
        openLabel: linked === null ? target?.label : "Edit saved report",
        configurable: config !== null,
        dashboards,
      }),
      onPick: (value) => WidgetCardMessage.PickedItem({ value }),
      trigger: (trigger) =>
        trigger({
          element: Button(h, {
            size: "icon-xs",
            variant: "ghost",
            class:
              "opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100 pointer-coarse:opacity-100",
          })
            .attr("aria-label", `Actions for ${label}`)
            .children(Icon(h, Ellipsis)),
        }),
    });

    return h.section
      .class(
        cn(
          "group/card flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-card",
          arrange !== null && "ring-1 ring-ring/20",
        ),
      )
      .attr("aria-label", isText ? "Text" : name)
      .children(
        WidgetHeader(h, {
          arrange,
          label,
          title,
          menu,
          onGrab: (at) => WidgetCardMessage.Grabbed(at),
          onKey: (key, resize) => {
            const direction = directionOf(key);

            return direction === undefined
              ? undefined
              : WidgetCardMessage.PressedArrow({ direction, resize });
          },
          onStep: (direction) => WidgetCardMessage.PressedArrow({ direction, resize: false }),
        }),
        h.div
          .class("flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-3.5 pb-3")
          .children(body(h, { saved, scope: shown, target }, model.attempt)),
        config === null
          ? null
          : WidgetSettings(h, {
              props: {
                open: model.configuring,
                widget,
                config,
                usualTitle: widgetName(
                  { ...widget, config: { ...config, title: null } },
                  saved?.name,
                ),
              },
              onEmit: { Closed: () => WidgetCardMessage.ClosedSettings() },
            }),
      );
  },
});
