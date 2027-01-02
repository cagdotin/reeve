import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Dialog } from "@reeve/ui/dialog";
import { Kbd } from "@reeve/ui/kbd";
import { HostFeatures } from "#host/components/HostFeatures";
import { Overlays, OverlaysMessage } from "#shell/components/Overlays";
import { DOCS_ADDRESS } from "#docs/doc-tabs";
import { keyGroups } from "../keys.ts";

const ShortcutsDialogMessage = UiSchema.TaggedEnum({ Closed: {} });

export const ShortcutsDialog = Html.component({
  name: "ShortcutsDialog",
  model: Schema.Null,
  message: ShortcutsDialogMessage,
  reads: { host: HostFeatures, overlays: Overlays },
}).make({
  init: () => null,
  update: ($) => $.send(Overlays, OverlaysMessage.ClosedOverlay()),
  view: (h) =>
    Dialog(h, {
      key: "shortcuts",
      open: h.reads.overlays.open === "shortcuts",
      title: "Shortcuts",
      class: "max-w-xl",
      description: h.span(
        "Single keys work whenever you aren't typing. More in the ",
        h.a
          .class("underline")
          .attr("href", DOCS_ADDRESS)
          .on("click", ShortcutsDialogMessage.Closed(), { preventDefault: false })
          .children("docs"),
        ".",
      ),
      onClose: ShortcutsDialogMessage.Closed(),
      children: [
        h.div
          .class("grid grid-cols-2 gap-x-8 gap-y-5 max-md:grid-cols-1")
          .children(
            keyGroups(h.reads.host.searchKey).map((group) =>
              h.section
                .key(group.label)
                .children(
                  h.h3.class("pb-1 text-xs text-muted-foreground").children(group.label),
                  h.ul(
                    group.rows.map(({ key, label }) =>
                      h.li
                        .key(`${key}${label}`)
                        .class("flex h-7 items-center justify-between gap-3 text-sm")
                        .children(label, Kbd(h, "uppercase").children(key)),
                    ),
                  ),
                ),
            ),
          ),
      ],
    }),
});
