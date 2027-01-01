import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { Icon, IconSchema } from "@reeve/ui/icon";
import { Search } from "@reeve/ui/icons";
import { TextInput } from "@reeve/ui/input";
import { ScrollArea } from "@reeve/ui/scroll-area";
import { InSlot } from "../services/FrameSlots.ts";
import { NavTree, TreeBranchSchema } from "./NavTree.ts";
import { Screen } from "./Screen.ts";

const LayerItemSchema = Schema.Struct({
  to: Schema.String,
  label: Schema.String,
  active: Schema.Boolean,
  icon: Schema.optional(IconSchema),
  title: Schema.optional(Schema.String),
  keywords: Schema.optional(Schema.String),
});

type LayerItem = typeof LayerItemSchema.Type;

const LayerGroupSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.optional(Schema.String),
  items: Schema.Array(LayerItemSchema),
});

type LayerGroup = typeof LayerGroupSchema.Type;

const isMatch = ({ keywords = "", label }: LayerItem, query: string) =>
  `${label} ${keywords}`.toLowerCase().includes(query);

const matching = (groups: readonly LayerGroup[], text: string): readonly LayerGroup[] => {
  const query = text.trim().toLowerCase();
  return groups.flatMap((group) => {
    const items = group.items.filter((item) => isMatch(item, query));
    return items.length === 0 ? [] : [{ ...group, items }];
  });
};

const link = <M>(h: Html.H<M>, item: LayerItem) =>
  h.a
    .class(
      cn(
        "flex h-8 items-center gap-2.5 rounded-lg px-3 text-sm outline-none transition-colors duration-150 ease-fey focus-visible:ring-2 focus-visible:ring-ring [&>svg]:size-4 [&>svg]:shrink-0",
        item.active
          ? "bg-background font-medium text-foreground shadow-xs ring-1 ring-border dark:bg-accent dark:ring-0"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      ),
    )
    .attrs({
      "data-slot": "sidebar-row",
      href: item.to,
      title: item.title,
      "aria-current": item.active ? "page" : undefined,
    })
    .children(
      item.icon === undefined ? null : Icon(h, item.icon),
      h.span.class("min-w-0 truncate").children(item.label),
    );

const groupSection = <M>(h: Html.H<M>, { id, items, label }: LayerGroup) =>
  h.section
    .key(id)
    .class("grid grid-cols-[minmax(0,1fr)] gap-1")
    .children(
      label === undefined
        ? null
        : h.h3.class("flex h-6 items-center px-3 text-sm font-semibold").children(label),
      h.ul
        .class("grid grid-cols-[minmax(0,1fr)] gap-0.5")
        .children(items.map((item) => h.li.key(item.to).children(link(h, item)))),
    );

const SidebarLayerMessage = UiSchema.TaggedEnum({ UpdatedFilter: { text: Schema.String } });

export const SidebarLayer = Html.component({
  name: "SidebarLayer",
  props: Schema.Struct({
    title: Schema.String,
    navLabel: Schema.String,
    placeholder: Schema.optional(Schema.String),
    groups: Schema.Array(LayerGroupSchema),
    tree: Schema.optional(
      Schema.Struct({ at: Schema.String, branches: Schema.Array(TreeBranchSchema) }),
    ),
  }),
  model: Schema.Struct({ filter: Schema.String }),
  message: SidebarLayerMessage,
  reads: { screen: Screen },
}).make({
  init: () => ({ filter: "" }),
  update: { UpdatedFilter: ($, { text }) => $.evolve({ filter: text }) },
  view: (h, model) => {
    const { groups, navLabel, placeholder = "Search", title, tree } = h.props;
    const shown = matching(groups, model.filter);
    const browsing = tree !== undefined && model.filter.trim() === "";
    if (h.reads.screen.phone) {
      return h.div.attr("hidden", "");
    }
    return InSlot(
      h,
      "layer",
      h.div.class("flex min-h-0 flex-1 flex-col").children(
        h.div.class("relative px-2 pb-2").children(
          Icon(
            h,
            Search,
            "pointer-events-none absolute top-2 left-5 z-10 size-4 text-muted-foreground",
          ),
          TextInput(h, {
            type: "search",
            label: `Filter ${title}`,
            placeholder,
            class: "[&_input]:ps-8",
            value: model.filter,
            onUpdate: (text) => SidebarLayerMessage.UpdatedFilter({ text }),
          }),
        ),
        ScrollArea(h, { class: "min-h-0 flex-1", fade: true }).children(
          h.nav
            .class(cn("grid grid-cols-[minmax(0,1fr)] gap-5 px-2 pb-4", !browsing && "pt-2"))
            .attr("aria-label", navLabel)
            .children(
              tree === undefined
                ? h.h2.class("flex h-5 items-center px-3 text-sm font-medium").children(title)
                : null,
              browsing
                ? NavTree(h, { key: "tree", props: { ...tree, size: "compact" } })
                : shown.map((group) => groupSection(h, group)),
              !browsing && shown.length === 0
                ? h.p.class("px-3 text-sm text-muted-foreground").children("Nothing matches.")
                : null,
            ),
        ),
      ),
    );
  },
});
