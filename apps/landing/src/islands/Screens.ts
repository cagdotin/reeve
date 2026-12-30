import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Tabs } from "effect/ui/kit";
import { GreenPanel } from "#page/GreenPanel";

const SCREENS = [
  {
    value: "home",
    label: "Home",
    caption: "A dashboard of what you spent, what is waiting to be budgeted, and what comes next.",
  },
  {
    value: "budget",
    label: "Budget",
    caption: "Envelope budgeting: give every dollar a job, and leftovers roll into next month.",
  },
  {
    value: "transactions",
    label: "Transactions",
    caption: "One register across every account, with transfers, splits and cleared state.",
  },
  {
    value: "sankey",
    label: "Sankey",
    caption: "Follow money from payees through income and accounts into every category.",
  },
  {
    value: "net-worth",
    label: "Net worth",
    caption: "Assets and debts month by month, read straight from the ledger.",
  },
] as const;

const ScreensMessage = UiSchema.TaggedEnum({ SelectedScreen: { screen: Schema.String } });

const Shot = <M>(h: Html.H<M>, { label, value }: (typeof SCREENS)[number]) => {
  const image = h.img
    .class("aspect-[1440/860] w-full object-cover object-top")
    .attr("alt", `reeve's ${label} page`);

  return GreenPanel(h, "top", "px-3 pt-3 sm:px-14 sm:pt-14").children(
    h.div
      .class(
        "relative overflow-hidden rounded-t-xl shadow-2xl ring-1 ring-black/10 sm:rounded-t-2xl",
      )
      .children(
        image.class("block dark:hidden").attr("src", `/screens/${value}-light.png`),
        image
          .class("hidden dark:block")
          .attrs({ src: `/screens/${value}-dark.png`, loading: "lazy" }),
      ),
  );
};

export const Screens = Html.component({
  name: "Screens",
  model: Schema.Struct({ screen: Schema.String }),
  message: ScreensMessage,
}).make({
  init: () => ({ screen: "home" }),
  update: { SelectedScreen: ($, { screen }) => $.evolve({ screen }) },
  view: (h, model) =>
    Tabs(h, {
      props: { value: model.screen, tabs: SCREENS.map(({ value }) => ({ value })) },
      onEmit: { Selected: ({ value }) => ScreensMessage.SelectedScreen({ screen: value }) },
      view: (tabs) =>
        tabs.root(h.div).children(
          h.div.class("flex justify-center").children(
            tabs
              .list(
                h.div
                  .class("flex max-w-full gap-1 overflow-x-auto rounded-xl bg-muted p-1")
                  .attr("aria-label", "Screens"),
              )
              .children(
                SCREENS.map(({ label, value }) =>
                  tabs
                    .tab({
                      element: h.button
                        .key(value)
                        .class(
                          "h-9 shrink-0 cursor-pointer rounded-lg px-4 font-medium text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-active:bg-background data-active:text-foreground data-active:shadow-xs/5",
                        ),
                      value,
                    })
                    .children(label),
                ),
              ),
          ),
          SCREENS.map((screen) =>
            tabs
              .panel({
                element: h.div
                  .key(screen.value)
                  .class(
                    "mt-6 rounded-[28px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  ),
                value: screen.value,
              })
              ?.children(
                h.figure(
                  Shot(h, screen),
                  h.figcaption
                    .class("mt-4 text-center text-muted-foreground text-sm")
                    .children(screen.caption),
                ),
              ),
          ),
        ),
    }),
});
