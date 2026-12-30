import { Match, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { CommandDialog } from "@reeve/ui-next/command-dialog";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronRight, CornerDownLeft, History, Search } from "@reeve/ui-next/icons";
import { Kbd, KbdGroup } from "@reeve/ui-next/kbd";
import { RevealNearest } from "@reeve/ui-next/reveal";
import { ScrollArea } from "@reeve/ui-next/scroll-area";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { ListBooks } from "#books/queries/ListBooks";
import { SwitchBook } from "#books/services/SwitchBook";
import { DOCS } from "#docs/doc-list";
import { goTo } from "#navigation";
import { SavePreference } from "#preferences/services/SavePreference";
import { ListDashboards } from "#reports/queries/ListDashboards";
import { ListSavedReports } from "#reports/queries/ListSavedReports";
import { Overlays, OverlaysMessage } from "#shell/components/Overlays";
import { Trail } from "#shell/components/Trail";
import { Theme, ThemeMessage } from "#theme/components/Theme";
import { notifyFailure } from "#toasts/services/Notify";
import { Redo } from "#undo/services/Redo";
import { Undo } from "#undo/services/Undo";
import { launcherPages, topActions } from "../actions.ts";
import type { LauncherSources } from "../actions.ts";
import {
  LAUNCHER_PAGES,
  readRecent,
  RECENT,
  sectionsOf,
  withRecent,
  writeRecent,
} from "../launcher.ts";
import type { LauncherAction, LauncherDeed, LauncherView } from "../launcher.ts";

const PLACEHOLDER = "Search pages, accounts, commands…";

const PageSchema = Schema.NullOr(Schema.Literals(LAUNCHER_PAGES));

const LauncherModel = Schema.Struct({
  page: PageSchema,
  query: Schema.String,
  active: Schema.Finite,
  byKeyboard: Schema.Boolean,
  recent: Schema.Array(Schema.String),
});

const LauncherMessage = UiSchema.TaggedEnum({
  UpdatedQuery: { query: Schema.String },
  Moved: { index: Schema.Finite },
  HoveredRow: { index: Schema.Finite },
  PickedRow: { index: Schema.Finite },
  SteppedBack: {},
  RequestedClose: { byEscape: Schema.Boolean },
  PressedLauncherKey: {},
  FailedStep: FailureSchema.fields,
});

const TOP = { page: null, query: "", active: 0, byKeyboard: false } as const;

interface LauncherData {
  readonly accounts: AsyncResult.AsyncResult<LauncherSources["accounts"], unknown>;
  readonly books: AsyncResult.AsyncResult<LauncherSources["books"], unknown>;
  readonly dashboards: AsyncResult.AsyncResult<LauncherSources["dashboards"], unknown>;
  readonly savedReports: AsyncResult.AsyncResult<
    readonly (
      | {
          readonly id: string;
          readonly name: string;
          readonly definition: { readonly type: string };
        }
      | { readonly id: string }
    )[],
    unknown
  >;
}

const sourcesOf = (
  { accounts, books, dashboards, savedReports }: LauncherData,
  { book, trail }: Pick<LauncherSources, "book" | "trail">,
): LauncherSources => ({
  book,
  trail,
  accounts: AsyncResult.getOrElse(accounts, () => []),
  books: AsyncResult.getOrElse(books, () => []),
  dashboards: AsyncResult.getOrElse(dashboards, () => []),
  savedReports: AsyncResult.getOrElse(savedReports, () => []).flatMap((report) =>
    "definition" in report
      ? [{ id: report.id, name: report.name, type: report.definition.type }]
      : [],
  ),
  docs: DOCS,
});

const viewOf = (sources: LauncherSources, model: typeof LauncherModel.Type): LauncherView => ({
  actions: topActions(sources),
  pages: launcherPages(sources),
  page: model.page,
  query: model.query,
  recent: model.recent,
});

export const Launcher = Html.component({
  name: "Launcher",
  props: Schema.Struct({ initialRecent: Schema.NullOr(Schema.String) }),
  model: LauncherModel,
  message: LauncherMessage,
  reads: { book: OpenBook, overlays: Overlays, theme: Theme, trail: Trail },
  queries: {
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, {}) },
    books: { query: ListBooks, args: () => ({}) },
    dashboards: {
      query: ListDashboards,
      args: ({ reads }) =>
        reads.overlays.open === "launcher" ? { params: { book: reads.book.id } } : undefined,
    },
    savedReports: {
      query: ListSavedReports,
      args: ({ reads }) =>
        reads.overlays.open === "launcher" ? { params: { book: reads.book.id } } : undefined,
    },
  },
}).make({
  init: ($) => ({ ...TOP, recent: readRecent($.props.initialRecent) }),
  subscriptions: () => [
    HtmlSubscription.keySequences([
      {
        key: "k",
        mod: true,
        whileTyping: true,
        whileModal: true,
        message: LauncherMessage.PressedLauncherKey(),
      },
    ]),
  ],
  update: ($, message) => {
    const open = $.reads.overlays.open === "launcher";
    const closed = () => $.evolve(TOP).send(Overlays, OverlaysMessage.ClosedOverlay());

    const run = (deed: LauncherDeed, action: LauncherAction) => {
      if (deed.kind === "step") {
        return $.evolve({ ...TOP, page: deed.page });
      }

      const recent = withRecent($.model.recent, action.id);

      const done = $.evolve({ ...TOP, recent })
        .run(SavePreference.make({ name: "launcherRecent", value: writeRecent(recent) }))
        .send(Overlays, OverlaysMessage.ClosedOverlay());

      const params = { book: $.reads.book.id };

      const reported = {
        onSuccess: () => Component.noop,
        onFailure: (problem: { readonly message: string }) =>
          LauncherMessage.FailedStep(describeFailure(problem)),
      };

      return Match.value(deed).pipe(
        Match.discriminatorsExhaustive("kind")({
          go: ({ to }) => done.run(goTo(to)),
          book: ({ book }) => done.run(SwitchBook.make({ book })),
          undo: () => done.run(Undo.make({ params }).pipe(Command.match(reported))),
          redo: () => done.run(Redo.make({ params }).pipe(Command.match(reported))),
          theme: () =>
            done.send(
              Theme,
              ThemeMessage.ChoseTheme({
                choice: $.reads.theme.shown === "dark" ? "light" : "dark",
              }),
            ),
        }),
      );
    };

    return LauncherMessage.match(message, {
      UpdatedQuery: ({ query }) => $.evolve({ query, active: 0, byKeyboard: true }),
      Moved: ({ index }) => $.evolve({ active: index, byKeyboard: true }),
      HoveredRow: ({ index }) => $.evolve({ active: index, byKeyboard: false }),
      PickedRow: ({ index }) => {
        const action = sectionsOf(viewOf(sourcesOf($.queries, $.reads), $.model)).flatMap(
          ({ items }) => items,
        )[index];

        return action === undefined ? $.model : run(action.deed, action);
      },
      SteppedBack: () => $.evolve(TOP),
      RequestedClose: ({ byEscape }) =>
        byEscape && $.model.page !== null ? $.evolve(TOP) : closed(),
      PressedLauncherKey: () =>
        open
          ? closed()
          : $.evolve(TOP).send(Overlays, OverlaysMessage.RequestedOverlay({ overlay: "launcher" })),
      FailedStep: (problem) => $.run(notifyFailure(problem)),
    });
  },
  view: (h, model) => {
    const view = viewOf(sourcesOf(h.queries, h.reads), model);
    const sections = sectionsOf(view);
    const count = sections.reduce((sum, { items }) => sum + items.length, 0);
    const active = Math.min(model.active, count - 1);
    const current = sections.flatMap(({ items }) => items)[active];
    const opened = model.page === null ? null : view.pages[model.page];
    const searching = model.query.trim() !== "";
    const rowId = (index: number) => h.id(`option-${index}`);

    const starts = sections.map((_, at) =>
      sections.slice(0, at).reduce((sum, { items }) => sum + items.length, 0),
    );

    const onKey = (key: string) => {
      if (count > 0 && key === "ArrowDown") {
        return LauncherMessage.Moved({ index: (active + 1) % count });
      }

      if (count > 0 && key === "ArrowUp") {
        return LauncherMessage.Moved({ index: (active - 1 + count) % count });
      }

      if (count > 0 && key === "Enter") {
        return LauncherMessage.PickedRow({ index: active });
      }

      return key === "Backspace" && model.query === "" && model.page !== null
        ? LauncherMessage.SteppedBack()
        : undefined;
    };

    const row = (action: LauncherAction, index: number) => {
      const here = index === active;

      const element = h.div
        .key(action.id)
        .id(rowId(index))
        .class(
          cn(
            "flex h-9 scroll-my-8 cursor-pointer select-none items-center gap-2.5 rounded-lg px-2 text-sm max-md:h-11 [&_svg:not([class*='size-'])]:size-4",
            here ? "bg-accent text-foreground" : "text-foreground/80",
          ),
        )
        .attrs({ role: "option", "aria-selected": here ? "true" : "false" })
        .on("click", LauncherMessage.PickedRow({ index }))
        .on("pointermove", () => (here ? undefined : LauncherMessage.HoveredRow({ index })));

      return (here && model.byKeyboard ? element.onMount(RevealNearest()) : element).children(
        h.span
          .class("flex shrink-0 text-muted-foreground")
          .children(Icon(h, action.icon, action.filled === true ? "fill-current" : "")),
        h.span.class("min-w-0 flex-1 truncate").children(action.label),
        searching && model.page === null
          ? h.span.class("shrink-0 text-muted-foreground text-xs").children(action.group)
          : null,
        action.deed.kind === "step" ? Icon(h, ChevronRight, "size-4 text-muted-foreground") : null,
        action.shortcut === undefined || action.shortcut.length === 0
          ? null
          : KbdGroup(h, "max-md:hidden").children(
              action.shortcut.map((key) =>
                Kbd(h, "bg-background uppercase").key(key).children(key),
              ),
            ),
      );
    };

    const hints = h.div
      .class(
        "flex items-center gap-3 border-t px-3 py-2 text-muted-foreground text-xs max-md:hidden",
      )
      .children(
        h.span
          .class("flex items-center gap-1")
          .children(Kbd(h).children("↑"), Kbd(h).children("↓"), "navigate"),
        h.span
          .class("flex items-center gap-1")
          .children(
            Kbd(h).children(Icon(h, CornerDownLeft)),
            current?.deed.kind === "step" ? "open" : "run",
          ),
        h.span
          .class("ms-auto flex items-center gap-1")
          .children(
            Kbd(h).children(opened === null ? "esc" : "⌫"),
            opened === null ? "close" : "back",
          ),
      );

    return CommandDialog(h, {
      key: "launcher",
      open: h.reads.overlays.open === "launcher",
      label: "Search and commands",
      onClose: (byEscape) => LauncherMessage.RequestedClose({ byEscape }),
      content: h.div.children(
        h.div.class("flex items-center gap-2 border-b px-3").children(
          Icon(h, Search, "size-4 shrink-0 text-muted-foreground"),
          opened === null
            ? null
            : h.button
                .class(
                  "flex shrink-0 cursor-pointer items-center gap-1 rounded-md bg-accent px-1.5 py-0.5 font-medium text-xs outline-none hover:bg-accent/80 focus-visible:ring-2 focus-visible:ring-ring",
                )
                .attrs({ type: "button", title: "Back (Backspace)", tabindex: "-1" })
                .on("click", LauncherMessage.SteppedBack())
                .children(opened.title, Icon(h, ChevronRight, "size-3 text-muted-foreground")),
          h.input
            .class(
              "h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/72 max-md:text-base",
            )
            .attrs({
              role: "combobox",
              autofocus: "",
              "aria-label": "Search",
              "aria-autocomplete": "list",
              "aria-expanded": "true",
              "aria-controls": h.id("list"),
              "aria-activedescendant": current === undefined ? undefined : rowId(active),
              placeholder: opened?.placeholder ?? PLACEHOLDER,
            })
            .value(model.query)
            .on("input", ({ value }) => LauncherMessage.UpdatedQuery({ query: value }))
            .on("keydown", ({ key }) => onKey(key), { preventDefault: true }),
          Kbd(h, "max-md:hidden").children("esc"),
        ),
        ScrollArea(h, { class: "h-auto max-h-[296px]", contain: true, fade: true }).children(
          h.div
            .id(h.id("list"))
            .class("p-1.5")
            .attrs({ role: "listbox", "aria-label": opened?.title ?? "Results" })
            .children(
              sections.length === 0
                ? h.p
                    .class("px-3 py-8 text-center text-muted-foreground text-sm")
                    .children(`Nothing for “${model.query.trim()}”.`)
                : null,
              sections.map((section, at) =>
                h.div
                  .key(section.title)
                  .class("not-first-of-type:mt-1.5")
                  .attrs({ role: "group", "aria-label": section.title })
                  .children(
                    h.div
                      .class(
                        "flex items-center gap-1.5 px-2 py-1.5 font-medium text-muted-foreground text-xs",
                      )
                      .children(
                        section.title === RECENT ? Icon(h, History, "size-3") : null,
                        section.title,
                      ),
                    section.items.map((action, place) => row(action, (starts[at] ?? 0) + place)),
                  ),
              ),
            ),
        ),
        hints,
      ),
    });
  },
});
