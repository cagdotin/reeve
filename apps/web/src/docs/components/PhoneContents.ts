import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { BottomSheet } from "@reeve/ui/dialog";
import { Icon } from "@reeve/ui/icon";
import { List } from "@reeve/ui/icons";
import { surfaceClass } from "@reeve/ui/surface";
import { DOC_GROUPS, docLabel } from "../doc-list.ts";
import type { DocEntry } from "../doc-list.ts";

const PhoneContentsMessage = UiSchema.TaggedEnum({ ClickedContents: {}, Closed: {} });

const row = <M>(h: Html.H<M>, doc: DocEntry, inSection: boolean, onPick: M) =>
  h.li
    .key(doc.file)
    .class("border-b last:border-b-0")
    .children(
      h.a
        .class(
          "flex min-h-11 items-center px-3 py-2 text-md outline-none active:bg-row-hover focus-visible:bg-row-hover",
        )
        .attr("href", doc.path)
        .on("click", onPick)
        .children(docLabel(doc, inSection)),
    );

export const PhoneContents = Html.component({
  name: "PhoneContents",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PhoneContentsMessage,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    ClickedContents: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
  },
  view: (h, { open }) =>
    h.div.class("contents").children(
      Button(h, { variant: "ghost", class: "text-sm" })
        .on("click", PhoneContentsMessage.ClickedContents())
        .children(Icon(h, List), "Contents"),
      BottomSheet(h, {
        key: "contents",
        open,
        title: "Documentation",
        onClose: PhoneContentsMessage.Closed(),
        children: DOC_GROUPS.map(({ docs, id, inSection, label }) =>
          h.section
            .key(id)
            .class("not-first:mt-4")
            .children(
              label === undefined
                ? null
                : h.h3.class("mb-1.5 px-1 text-xs text-muted-foreground").children(label),
              h.ul
                .class(surfaceClass("card", "overflow-hidden"))
                .children(docs.map((doc) => row(h, doc, inSection, PhoneContentsMessage.Closed()))),
            ),
        ),
      }),
    ),
});
