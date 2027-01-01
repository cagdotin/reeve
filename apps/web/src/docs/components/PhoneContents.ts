import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { BottomSheet } from "@reeve/ui/dialog";
import { Icon } from "@reeve/ui/icon";
import { FileText, List } from "@reeve/ui/icons";
import { NavTree } from "#shell/components/NavTree";
import { DOCS_ADDRESS } from "../doc-tabs.ts";
import { placeOf } from "../doc-list.ts";
import { docTree } from "../sidebar.ts";

const PhoneContentsMessage = UiSchema.TaggedEnum({ ClickedContents: {}, Closed: {} });

export const PhoneContents = Html.component({
  name: "PhoneContents",
  props: Schema.Struct({ path: Schema.String }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PhoneContentsMessage,
  restore: false,
}).make({
  init: () => ({ open: false }),
  update: {
    ClickedContents: ($) => $.evolve({ open: true }),
    Closed: ($) => $.evolve({ open: false }),
  },
  view: (h, { open }) => {
    const { path } = h.props;
    const track = placeOf(path)?.track;
    const onPick = PhoneContentsMessage.Closed();
    return h.div.class("contents").children(
      Button(h, { variant: "ghost", class: "text-sm" })
        .on("click", PhoneContentsMessage.ClickedContents())
        .children(Icon(h, List), "Contents"),
      BottomSheet(h, {
        key: "contents",
        open,
        title: track?.label ?? "Docs",
        onClose: onPick,
        children: [
          h.nav.attr("aria-label", "Documents").children(
            h.a
              .class("flex min-h-11 items-center gap-2 px-3 text-md text-muted-foreground")
              .attr("href", DOCS_ADDRESS)
              .on("click", onPick)
              .children(Icon(h, FileText, "size-4"), "Docs home"),
            NavTree(h, {
              props: {
                at: path,
                branches: track === undefined ? [] : docTree(track),
                size: "touch",
              },
              onEmit: { Picked: () => onPick },
            }),
          ),
        ],
      }),
    );
  },
});
