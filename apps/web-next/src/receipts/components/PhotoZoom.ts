import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { BarDialog } from "@reeve/ui-next/dialog";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ZoomIn, ZoomOut } from "@reeve/ui-next/icons";
import { ScrollArea } from "@reeve/ui-next/scroll-area";

const PhotoZoomMessage = UiSchema.TaggedEnum({ ToggledZoom: {}, Closed: {} });

export const PhotoZoomEvents = UiSchema.TaggedEnum({ Closed: {} });

export const PhotoZoom = Html.component({
  name: "PhotoZoom",
  props: Schema.Struct({ name: Schema.String, url: Schema.String }),
  model: Schema.Struct({ full: Schema.Boolean }),
  message: PhotoZoomMessage,
  events: PhotoZoomEvents,
}).make({
  init: () => ({ full: false }),
  update: {
    ToggledZoom: ($) => $.evolve({ full: (full) => !full }),
    Closed: ($) => $.emit(PhotoZoomEvents.Closed()),
  },
  view: (h, { full }) => {
    const { name, url } = h.props;

    return BarDialog(h, {
      key: "zoom",
      class: "h-[90vh] max-w-5xl",
      title: name,
      onClose: PhotoZoomMessage.Closed(),
      actions: Button(h, { variant: "ghost" })
        .on("click", PhotoZoomMessage.ToggledZoom())
        .children(Icon(h, full ? ZoomOut : ZoomIn), full ? "Fit" : "Zoom in"),
      content: ScrollArea(h, { class: "min-h-0 flex-1" }).children(
        h.img
          .class(
            cn(
              "mx-auto",
              full ? "w-[200%] max-w-none" : "max-h-[calc(90vh-3.5rem)] object-contain",
            ),
          )
          .attrs({ src: url, alt: name }),
      ),
    });
  },
});
