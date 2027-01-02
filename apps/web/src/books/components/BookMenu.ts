import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Pressable } from "@reeve/ui/button";
import { cn } from "@reeve/ui/cn";
import { Icon } from "@reeve/ui/icon";
import { ChevronsUpDown, Info, Plus, RotateCcw, Settings } from "@reeve/ui/icons";
import { Menu } from "@reeve/ui/menu";
import { ListBooks } from "#api/operations";
import { AppMark } from "#shell/components/AppMark";
import { HostFeatures } from "#host/components/HostFeatures";
import { StartOver } from "#host/services/StartOver";
import { inApp } from "#routes";
import { SwitchBook } from "../services/SwitchBook.ts";
import { BookDialog } from "./BookDialog.ts";
import { OpenBook } from "./OpenBook.ts";

const NEW_BOOK = "menu:new-book";

const START_OVER = "menu:start-over";

const ABOUT = "menu:about";

const SETTINGS = "menu:settings";

const ABOUT_PAGE = "https://cagdotin.github.io/reeve/";

const BookMenuMessage = UiSchema.TaggedEnum({
  PickedItem: { value: Schema.String },
  ClosedDialog: {},
});

export const BookMenu = Html.component({
  name: "BookMenu",
  props: Schema.Struct({ collapsed: Schema.Boolean }),
  model: Schema.Struct({ creating: Schema.Boolean }),
  message: BookMenuMessage,
  reads: { book: OpenBook, host: HostFeatures },
  queries: { books: { query: ListBooks, args: () => ({}) } },
}).make({
  init: () => ({ creating: false }),
  update: {
    PickedItem: ($, { value }) => {
      if (value === NEW_BOOK) {
        return $.evolve({ creating: true });
      }
      if (value === START_OVER) {
        return $.run(StartOver.make());
      }
      return value === SETTINGS || value === ABOUT
        ? $.model
        : $.run(SwitchBook.make({ book: value }));
    },
    ClosedDialog: ($) => $.evolve({ creating: false }),
  },
  view: (h, model) => {
    const { id, settings } = h.reads.book;
    const { collapsed } = h.props;
    const books = AsyncResult.getOrElse(h.queries.books, () => []);
    return h.div.class("contents").children(
      Menu(h, {
        key: "book",
        align: "start",
        class: "w-60 [&_svg]:size-3.5!",
        groups: [
          {
            id: "books",
            label: "Books",
            items: books.map((book) => ({
              value: book.id,
              label: book.name,
              kind: "radio" as const,
              checked: book.id === id,
              disabled: book.problem !== undefined,
            })),
          },
          {
            id: "actions",
            separated: true,
            items: [
              ...(h.reads.host.demo
                ? [
                    { value: START_OVER, label: "Reset the demo", icon: RotateCcw },
                    { value: ABOUT, label: "About reeve", icon: Info, href: ABOUT_PAGE },
                  ]
                : [{ value: NEW_BOOK, label: "New book…", icon: Plus }]),
              {
                value: SETTINGS,
                label: "Settings",
                icon: Settings,
                hint: "S",
                hintTone: "shortcut",
                href: inApp("/settings/general"),
              },
            ],
          },
        ],
        onPick: (value) => BookMenuMessage.PickedItem({ value }),
        trigger: (trigger) =>
          trigger({
            element: Pressable(
              h,
              "bare",
              "flex h-8 w-full items-center gap-1.5 overflow-hidden rounded-lg ps-2 pe-3 text-left text-sm transition-colors hover:bg-accent data-popup-open:bg-accent",
            )
              .attrs({ "aria-label": `Book: ${settings.name}` })
              .children(
                h.span
                  .class(
                    "flex size-6 shrink-0 items-center justify-center rounded-md bg-background ring-1 ring-border dark:bg-accent dark:ring-0",
                  )
                  .children(AppMark(h)),
                h.span
                  .class(
                    cn(
                      "min-w-0 flex-1 truncate font-medium transition-opacity duration-200",
                      collapsed && "opacity-0",
                    ),
                  )
                  .children(settings.name),
                Icon(
                  h,
                  ChevronsUpDown,
                  cn("size-3.5 shrink-0 text-muted-foreground", collapsed && "opacity-0"),
                ),
              ),
          }),
      }),
      BookDialog(h, {
        props: { open: model.creating },
        onEmit: { Closed: () => BookMenuMessage.ClosedDialog() },
      }),
    );
  },
});
