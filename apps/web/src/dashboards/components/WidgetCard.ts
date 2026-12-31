import type { AccountScope } from "@reeve/contract/catalog";
import { Widget } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { Ellipsis } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { inBook } from "#api/book-data";
import { CopyWidget, ListAccounts, RemoveWidget } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { scopeLabel } from "#reports/scope";
import { ArrangementSchema, directionOf, DirectionSchema } from "../arranging.ts";
import {
  isWidgetType,
  specOf,
  widgetLabel,
  widgetName,
  widgetScopes,
  widgetTarget,
} from "../widget-specs.ts";
import type { WidgetTarget } from "../widget-specs.ts";
import { COPY, widgetMenu } from "../widget-menu.ts";
import { LocalWidget } from "./LocalWidget.ts";
import { ReportWidget } from "./ReportWidget.ts";
import { WidgetBody, WidgetFrame } from "./widget-frame.ts";
import { WidgetHeader } from "./widget-header.ts";
import { Retry, WidgetNote } from "./widget-result.ts";
import { WidgetSettings } from "./WidgetSettings.ts";

const UNAVAILABLE = {
  "missing-report": "The report it showed was deleted.",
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
});

export const WidgetCardEvents = UiSchema.TaggedEnum({
  Grabbed: { x: Schema.Finite, y: Schema.Finite },
  PressedArrow: { direction: DirectionSchema, resize: Schema.Boolean },
});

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
    accounts: {
      query: ListAccounts,
      args: ({ props, reads }) =>
        props.widget.definition === null ? undefined : inBook(reads.book, {}),
    },
  },
});

interface Shown {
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

const body = WidgetCardDefinition.fragment((h, { scope, target }: Shown, attempt: number) => {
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
    return LocalWidget(h, {
      type: widget.type,
      config: widget.config,
      target,
      guard: guarded(h, attempt),
    });
  }
  return widget.definition === null
    ? unavailable(UNAVAILABLE["missing-report"])
    : ReportWidget(h, {
        ...guarded(h, attempt),
        props: {
          definition: widget.definition,
          fontSize: widget.config?.presentation.fontSize ?? spec.fontSize,
          scope,
          target,
        },
      });
});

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
        return $.run(RemoveWidget.make({ params }).pipe(Command.asNoop));
      }
      return value.startsWith(COPY)
        ? $.run(
            CopyWidget.make({ params, payload: { pageId: value.slice(COPY.length) } }).pipe(
              Command.asNoop,
            ),
          )
        : $.model;
    },
    ClosedSettings: ($) => $.evolve({ configuring: false }),
    ClickedRemove: ($) =>
      $.run(
        RemoveWidget.make({
          params: { book: $.reads.book.id, id: $.props.widget.id },
        }).pipe(Command.asNoop),
      ),
    ClickedRetry: ($) => $.evolve({ attempt: (attempt) => attempt + 1 }).run(RefreshBook.make()),
  },
  view: (h, model) => {
    const { arrange, dashboards, widget } = h.props;
    const spec = specOf(widget.type);
    const isText = spec?.kind === "text";
    const name = widgetName(widget);
    const label = widgetLabel(widget);
    const config = widget.availability === "available" ? widget.config : null;
    const { fixed, shown } = widgetScopes(config, widget.definition);
    const target = arrange === null ? widgetTarget(widget) : null;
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
        openLabel: linked === null ? target?.label : "Change what it shows",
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

    return WidgetFrame(h, cn("group/card", arrange !== null && "ring-1 ring-ring/20"))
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
        WidgetBody(h).children(body(h, { scope: shown, target }, model.attempt)),
        config === null
          ? null
          : WidgetSettings(h, {
              props: {
                open: model.configuring,
                widget,
                config,
                usualTitle: widgetName({ ...widget, config: { ...config, title: null } }),
              },
              onEmit: { Closed: () => WidgetCardMessage.ClosedSettings() },
            }),
      );
  },
});
