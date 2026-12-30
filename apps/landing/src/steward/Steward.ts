import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { Effect, Stream } from "effect";
import { Component, Subscription } from "effect/ui";
import { HtmlCommand, HtmlSubscription } from "effect/ui/html";
import { ChevronRight, FolderKanban, MessageSquare, PanelLeft, SquarePen } from "lucide";
import { Glide } from "#motion/glide";
import { STILL } from "#motion/reveal";
import { StayAtEnd } from "#motion/stay-at-end";
import { Composer } from "#steward/Composer";
import { Conversation, Welcome } from "#steward/Conversation";
import {
  attach,
  createProject,
  liveReply,
  newChat,
  OPENING,
  openChat,
  openProject,
  retry,
  send,
  showChat,
  stop,
  writeOn,
} from "#steward/desk";
import type { Desk } from "#steward/desk";
import { ToneDot } from "#steward/marks";
import {
  ComposerInput,
  DrawerClose,
  ProjectName,
  StewardDefinition,
  StewardMessage,
} from "#steward/message";
import { ProjectsView } from "#steward/Projects";
import { Sidebar } from "#steward/Sidebar";

const THINKING_MS = 700;

const WORDS_MS = 34;

const STILL_WORDS_MS = 12;

const stay = () => Component.noop;

const VIEWS = [
  { view: "chats", label: "Chats", icon: MessageSquare },
  { view: "projects", label: "Projects", icon: FolderKanban },
] as const;

const ViewChoice = StewardDefinition.fragment((h, current: Desk["view"]) =>
  h.div
    .class(
      "pill-track relative flex w-fit items-center gap-0.5 rounded-lg bg-muted p-0.5 [--pill:var(--background)] dark:[--pill:var(--input)]",
    )
    .attrs({ role: "group", "aria-label": "View" })
    .children(
      VIEWS.map(({ icon, label, view }) =>
        h.button
          .key(view)
          .class(
            cn(
              "inline-flex h-8.5 shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-md border border-transparent px-[calc(--spacing(2.5)-1px)] font-medium text-base text-muted-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:h-7.5 sm:text-sm",
              view === current && "pill-picked text-foreground",
            ),
          )
          .attrs({ type: "button", "aria-pressed": `${view === current}` })
          .on("click", StewardMessage.SelectedView({ view }))
          .children(Icon(h, icon, "-mx-0.5 hidden size-4.5 opacity-80 sm:size-4 @md:block"), label),
      ),
      h.span.key("pill").class("pill rounded-md shadow-sm/5"),
    ),
);

const Bar = StewardDefinition.fragment(
  (h, { desk, folded }: { readonly desk: Desk; readonly folded: boolean }) => {
    const project = desk.view === "chats" ? openProject(desk) : undefined;

    const title = desk.view === "projects" ? "Projects" : (openChat(desk)?.title ?? "New chat");

    return h.header.class("flex h-12 shrink-0 items-center gap-1.5 border-b px-2.5").children(
      Button(h, { variant: "ghost", size: "icon", class: "@3xl:hidden" })
        .attr("aria-label", "Open sidebar")
        .on("click", StewardMessage.OpenedDrawer())
        .children(Icon(h, PanelLeft)),
      folded
        ? h.span.class("hidden animate-rise items-center gap-1.5 [--rise:0px] @3xl:flex").children(
            Button(h, { variant: "ghost", size: "icon" })
              .attr("aria-label", "Expand sidebar")
              .on("click", StewardMessage.ToggledSidebar({ folded: false }))
              .children(Icon(h, PanelLeft)),
            Button(h, { variant: "ghost", size: "icon" })
              .attr("aria-label", "New chat")
              .on("click", StewardMessage.StartedChat({ project: null }))
              .children(Icon(h, SquarePen)),
          )
        : null,
      h.div.class("flex min-w-0 flex-1 items-center gap-1.5 ps-1 text-sm").children(
        project === undefined
          ? null
          : [
              h.button
                .key(project.id)
                .class(
                  "hidden max-w-40 shrink-0 items-center gap-1.5 truncate rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @xl:flex",
                )
                .attr("type", "button")
                .on("click", StewardMessage.StartedChat({ project: project.id }))
                .children(
                  ToneDot(h, project.tone),
                  h.span.class("truncate").children(project.name),
                ),
              Icon(h, ChevronRight, "hidden size-3.5 shrink-0 text-muted-foreground/70 @xl:block"),
            ],
        h.h3
          .key(title)
          .class("min-w-0 animate-rise truncate font-medium [--rise-time:0.18s] [--rise:6px]")
          .children(title),
      ),
      ViewChoice(h, desk.view),
    );
  },
);

const Room = StewardDefinition.fragment(
  (h, { desk, naming }: { readonly desk: Desk; readonly naming: string | null }) => {
    const chat = openChat(desk);
    const written = liveReply(desk)?.shown ?? 0;

    const content = () => {
      if (desk.view === "projects") {
        return ProjectsView(h, { desk, naming });
      }

      return chat === undefined ? Welcome(h, desk) : Conversation(h, chat);
    };

    const talking = desk.view === "chats" && chat !== undefined;

    return h.div
      .class("relative flex min-h-0 flex-1 flex-col")
      .onMount(Glide({ on: `${desk.view} ${desk.chat === null}` }))
      .children(
        h.div
          .key(talking ? "conversation" : `${desk.view} ${desk.project}`)
          .class(
            "min-h-0 flex-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_20px,black_calc(100%-12px),transparent)]",
          )
          .onMount(
            StayAtEnd({
              thread: talking ? chat.id : null,
              lines: chat?.lines.length ?? 0,
              written,
            }),
          )
          .children(content()),
        talking
          ? h.div
              .class("shrink-0 px-4 pt-1 pb-3")
              .children(
                h.div
                  .class("mx-auto w-full max-w-2xl")
                  .children(
                    Composer(h, desk),
                    h.p
                      .class("mt-2 text-center text-muted-foreground text-xs")
                      .children("Steward can make mistakes. Check anything important."),
                  ),
              )
          : null,
      );
  },
);

export const Steward = StewardDefinition.make({
  init: () => ({
    desk: OPENING,
    query: "",
    drawer: false,
    folded: false,
    naming: null,
    still: false,
  }),
  update: ($, message) => {
    const { desk, naming } = $.model;
    const go = (next: Desk) => $.evolve({ desk: next, drawer: false });
    const change = (next: Desk) => $.evolve({ desk: next });
    const write = HtmlCommand.focus(ComposerInput, stay, { preventScroll: true });

    return StewardMessage.match(message, {
      OpenedChat: ({ id }) => go(showChat(desk, id)),
      StartedChat: ({ project }) => go(newChat(desk, project)),
      SelectedView: ({ view }) => go({ ...desk, view }),
      LeftProject: () => change({ ...desk, project: null }),
      OpenedDrawer: () => $.evolve({ drawer: true }).run(HtmlCommand.focus(DrawerClose, stay)),
      ClosedDrawer: () => $.evolve({ drawer: false }),
      ToggledSidebar: ({ folded }) => $.evolve({ folded }),
      UpdatedQuery: ({ query }) => $.evolve({ query }),
      ClickedComposer: () => $.run(write),
      UpdatedDraft: ({ draft }) => change({ ...desk, draft }),
      PickedFiles: ({ files }) => change(attach(desk, files)),
      RemovedFile: ({ id }) =>
        change({ ...desk, files: desk.files.filter((file) => file.id !== id) }),
      Asked: ({ text }) => change(send(desk, text)).run(write),
      WroteOn: () => change(writeOn(desk)),
      ClickedStop: () => change(stop(desk)),
      ClickedRetry: ({ id }) => change(retry(desk, id)),
      StartedProject: () => $.evolve({ naming: "" }).run(HtmlCommand.focus(ProjectName, stay)),
      UpdatedProjectName: ({ name }) => $.evolve({ naming: name }),
      NamedProject: () =>
        $.evolve({ naming: null, desk: naming === null ? desk : createProject(desk, naming) }),
      CancelledProject: () => $.evolve({ naming: null }),
      ChangedStill: ({ still }) => $.evolve({ still }),
    });
  },
  subscriptions: ({ model: { desk, still } }) => {
    const live = liveReply(desk);

    const wordsMs = still ? STILL_WORDS_MS : WORDS_MS;

    return [
      HtmlSubscription.onMediaQuery(STILL, (matches) =>
        StewardMessage.ChangedStill({ still: matches }),
      ),
      ...(live === undefined
        ? []
        : [
            Subscription.make(
              "write",
              [live.shown === null ? THINKING_MS : wordsMs, live.id, live.shown],
              ([wait]) =>
                Stream.fromEffect(Effect.as(Effect.sleep(wait), StewardMessage.WroteOn())),
            ),
          ]),
    ];
  },
  view: (h, { desk, drawer, folded, naming, query }) =>
    h.div
      .class(
        "@container relative mx-auto flex h-[600px] w-full overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-xs/5",
      )
      .children(
        h.div
          .class(
            "absolute inset-0 z-20 bg-background/70 backdrop-blur-[2px] transition-[opacity,visibility] duration-200 @3xl:hidden",
            !drawer && "invisible opacity-0",
          )
          .attr("aria-hidden", "true")
          .on("click", StewardMessage.ClosedDrawer()),
        Sidebar(h, { desk, drawer, folded, query }),
        h.div
          .class("flex min-w-0 flex-1 flex-col")
          .children(Bar(h, { desk, folded }), Room(h, { desk, naming })),
      ),
});
