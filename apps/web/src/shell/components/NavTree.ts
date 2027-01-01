import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Pressable } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { ChevronRight } from "@reeve/ui/icons";
import { RevealCurrent } from "../services/RevealCurrent.ts";

const TreePageSchema = Schema.Struct({ to: Schema.String, label: Schema.String });

const TreeTwigSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  pages: Schema.Array(TreePageSchema),
});

export const TreeBranchSchema = Schema.Struct({
  ...TreeTwigSchema.fields,
  twigs: Schema.Array(TreeTwigSchema),
});

type TreePage = typeof TreePageSchema.Type;

type TreeTwig = typeof TreeTwigSchema.Type;

export type TreeBranch = typeof TreeBranchSchema.Type;

const SIZES = {
  compact: { row: "h-8 text-sm", children: "ms-5 ps-1.25" },
  touch: { row: "min-h-11 text-md", children: "ms-5 ps-2" },
};

const ROW =
  "flex w-full min-w-0 items-center gap-2.5 rounded-lg ps-3 pe-1 text-start outline-none transition-colors duration-150 ease-fey hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

const isIn = (pages: readonly TreePage[], at: string) => pages.some(({ to }) => to === at);

const NavTreeMessage = UiSchema.TaggedEnum({
  Toggled: { place: Schema.String, open: Schema.Boolean },
  ClickedPage: {},
});

export const NavTreeEvents = UiSchema.TaggedEnum({ Picked: {} });

const NavTreeDefinition = Html.component({
  name: "NavTree",
  props: Schema.Struct({
    at: Schema.String,
    branches: Schema.Array(TreeBranchSchema),
    size: Schema.Literals(["compact", "touch"]),
  }),
  model: Schema.Struct({ toggled: Schema.Record(Schema.String, Schema.Boolean) }),
  message: NavTreeMessage,
  events: NavTreeEvents,
});

type Toggled = Readonly<Record<string, boolean>>;

const pageRows = NavTreeDefinition.fragment((h, pages: readonly TreePage[]) => {
  const { at, size } = h.props;
  return pages.map(({ label, to }) =>
    h.li.key(to).children(
      h.a
        .class(
          cn(
            ROW,
            SIZES[size].row,
            to === at
              ? "bg-background font-medium text-foreground dark:bg-accent"
              : "text-muted-foreground",
          ),
        )
        .attrs({
          "data-slot": "sidebar-row",
          href: to,
          title: label,
          "aria-current": to === at ? "page" : undefined,
        })
        .on("click", NavTreeMessage.ClickedPage())
        .children(h.span.class("min-w-0 truncate").children(label)),
    ),
  );
});

const header = NavTreeDefinition.fragment(
  (h, { id, label }: TreeTwig, here: boolean, toggled: Toggled) => {
    const place = here ? `${id}@${h.props.at}` : id;
    const open = toggled[place] ?? here;
    return {
      open,
      button: Pressable(
        h,
        "bare",
        cn(
          ROW,
          SIZES[h.props.size].row,
          "cursor-pointer font-semibold text-foreground [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground [&>svg]:transition-transform aria-expanded:[&>svg]:rotate-90",
        ),
      )
        .attr("aria-expanded", open ? "true" : "false")
        .on("click", NavTreeMessage.Toggled({ place, open: !open }))
        .children(Icon(h, ChevronRight), h.span.class("min-w-0 truncate").children(label)),
    };
  },
);

const twig = NavTreeDefinition.fragment((h, node: TreeTwig, toggled: Toggled) => {
  const { button, open } = header(h, node, isIn(node.pages, h.props.at), toggled);
  return h.li
    .key(node.id)
    .children(
      h.h4.children(button),
      open
        ? h.ul
            .class(
              cn("grid grid-cols-[minmax(0,1fr)] gap-0.5 border-s", SIZES[h.props.size].children),
            )
            .children(pageRows(h, node.pages))
        : null,
    );
});

const branch = NavTreeDefinition.fragment((h, node: TreeBranch, toggled: Toggled) => {
  const { at, size } = h.props;
  const here = isIn(node.pages, at) || node.twigs.some(({ pages }) => isIn(pages, at));
  const { button, open } = header(h, node, here, toggled);
  return h.section
    .key(node.id)
    .children(
      h.h3.children(button),
      open
        ? h.ul
            .class(
              cn(
                "mt-0.5 mb-2 grid grid-cols-[minmax(0,1fr)] gap-0.5 border-s",
                SIZES[size].children,
              ),
            )
            .children([
              ...pageRows(h, node.pages),
              ...node.twigs.map((each) => twig(h, each, toggled)),
            ])
        : null,
    );
});

export const NavTree = NavTreeDefinition.make({
  init: () => ({ toggled: {} }),
  update: {
    Toggled: ($, { open, place }) =>
      $.evolve({ toggled: (toggled) => ({ ...toggled, [place]: open }) }),
    ClickedPage: ($) => $.emit(NavTreeEvents.Picked()),
  },
  view: (h, { toggled }) =>
    h.div
      .class("grid grid-cols-[minmax(0,1fr)] gap-0.5")
      .onMount(RevealCurrent({ at: h.props.at }))
      .children(h.props.branches.map((node) => branch(h, node, toggled))),
});
