import { Schema } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlMount } from "effect/ui/html";
import { GalleryEntrySchema, placementFor } from "../gallery.ts";
import { heightOf } from "../grid-drag.ts";
import { WIDGETS, widgetScopes } from "../widget-specs.ts";
import { LocalWidget } from "./LocalWidget.ts";
import { ReportWidget } from "./ReportWidget.ts";
import { WIDGET_HEADER, WIDGET_TITLE, WidgetBody, WidgetFrame } from "./widget-frame.ts";
import { WidgetLoading, WidgetNote } from "./widget-result.ts";

const WidgetPreviewMessage = UiSchema.TaggedEnum({ Crossed: { onScreen: Schema.Boolean } });

export const WidgetPreview = Html.component({
  name: "WidgetPreview",
  props: Schema.Struct({ entry: GalleryEntrySchema }),
  model: Schema.Struct({ seen: Schema.Boolean }),
  message: WidgetPreviewMessage,
}).make({
  init: () => ({ seen: false }),
  update: { Crossed: ($, { onScreen }) => $.evolve({ seen: (seen) => seen || onScreen }) },
  view: (h, { seen }) => {
    const { entry } = h.props;
    const { definition, type } = entry;
    const placement = placementFor(entry);
    const guard = {
      key: "body",
      fallback: () => WidgetNote(h, { title: "This preview could not be shown." }),
    };
    const body = () =>
      definition === null
        ? LocalWidget(h, {
            type,
            config: "config" in placement ? placement.config : null,
            target: null,
            guard,
          })
        : ReportWidget(h, {
            ...guard,
            props: {
              definition,
              fontSize: WIDGETS[type].fontSize,
              scope: widgetScopes(null, definition).shown,
              target: null,
            },
          });
    return h.div
      .style({ height: `${heightOf(WIDGETS[type].size.h)}px` })
      .attrs({ inert: "", "aria-hidden": "true" })
      .onMount(
        HtmlMount.OnScreen({ rootMargin: "200px" }).pipe(
          Mount.map((onScreen) => WidgetPreviewMessage.Crossed({ onScreen })),
        ),
      )
      .children(
        WidgetFrame(h, "group-hover/entry:bg-row-hover").children(
          h.div
            .class(WIDGET_HEADER)
            .children(
              h.span
                .class(WIDGET_TITLE)
                .children(WIDGETS[type].kind === "text" ? null : entry.name),
            ),
          WidgetBody(h).children(seen ? body() : WidgetLoading(h)),
        ),
      );
  },
});
