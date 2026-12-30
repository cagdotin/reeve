import { Button } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { inputClass, inputFrameClass } from "@reeve/ui-next/input";
import { ScrollArea } from "@reeve/ui-next/scroll-area";
import { ChevronRight, PanelLeftClose, Search, SquarePen, X } from "lucide";
import type { View } from "effect/ui";
import { Glide } from "#motion/glide";
import { chatGroups, chatsIn, isReplying } from "#steward/desk";
import type { Chat, Desk } from "#steward/desk";
import { Mark, PRESS, ToneDot } from "#steward/marks";
import { DrawerClose, StewardDefinition, StewardMessage } from "#steward/message";

const Row = StewardDefinition.fragment(
  (
    h,
    row: {
      readonly current: boolean;
      readonly onPick: typeof StewardMessage.Type;
      readonly children: readonly (View.Content<typeof StewardMessage.Type> | null)[];
    },
  ) =>
    h.button
      .class(
        "flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        row.current
          ? "bg-card font-medium text-foreground shadow-xs/5 ring-1 ring-border dark:bg-accent dark:ring-0"
          : "text-foreground/80 hover:bg-accent",
      )
      .attrs({ type: "button", "aria-current": row.current ? "page" : undefined })
      .on("click", row.onPick)
      .children(row.children),
);

const Projects = StewardDefinition.fragment((h, desk: Desk) =>
  h.section.key("projects").children(
    h.div.class("flex h-7 items-center justify-between ps-2").children(
      h.h3.class("font-medium text-muted-foreground text-xs").children("Projects"),
      Button(h, { variant: "ghost", size: "icon-xs", class: "text-muted-foreground" })
        .attr("aria-label", "All projects")
        .on("click", StewardMessage.SelectedView({ view: "projects" }))
        .children(Icon(h, ChevronRight)),
    ),
    h.ul.class("space-y-px").children(
      desk.projects.map(({ id, name, tone }) =>
        h.li
          .key(id)
          .attr("data-glide", id)
          .children(
            Row(h, {
              current: desk.view === "chats" && desk.chat === null && desk.project === id,
              onPick: StewardMessage.StartedChat({ project: id }),
              children: [
                ToneDot(h, tone, "me-0.5"),
                h.span.class("flex-1 truncate").children(name),
                h.span
                  .class("text-muted-foreground text-xs tabular-nums")
                  .children(String(chatsIn(desk, id).length)),
              ],
            }),
          ),
      ),
    ),
  ),
);

const ChatGroup = StewardDefinition.fragment(
  (
    h,
    {
      chats,
      desk,
      group,
    }: { readonly chats: readonly Chat[]; readonly desk: Desk; readonly group: string },
  ) =>
    h.section
      .key(group)
      .attr("data-glide", group)
      .children(
        h.h3
          .class("flex h-7 items-center ps-2 font-medium text-muted-foreground text-xs")
          .children(group),
        h.ul.class("space-y-px").children(
          chats.map((chat) =>
            h.li.key(chat.id).children(
              Row(h, {
                current: desk.view === "chats" && chat.id === desk.chat,
                onPick: StewardMessage.OpenedChat({ id: chat.id }),
                children: [
                  h.span.class("flex-1 truncate").children(chat.title),
                  isReplying(chat)
                    ? h.span
                        .class("size-1.5 shrink-0 animate-dot rounded-full bg-info")
                        .attrs({ role: "img", "aria-label": "Replying" })
                    : null,
                ],
              }),
            ),
          ),
        ),
      ),
);

export interface SidebarState {
  readonly desk: Desk;
  readonly query: string;
  readonly drawer: boolean;
  readonly folded: boolean;
}

export const Sidebar = StewardDefinition.fragment(
  (h, { desk, drawer, folded, query }: SidebarState) => {
    const groups = chatGroups(desk, query);

    return h.aside
      .class(
        cn(
          "absolute inset-y-0 left-0 z-30 w-[calc(16rem+1px)] shrink-0 overflow-hidden border-e bg-card shadow-lg/5 transition-[translate,width,visibility] duration-350 ease-glide @3xl:static @3xl:w-64 @3xl:translate-x-0 @3xl:bg-muted @3xl:shadow-none",
          !drawer && "invisible -translate-x-full",
          folded ? "@3xl:invisible @3xl:w-0 @3xl:border-e-0" : "@3xl:visible",
        ),
      )
      .attr("aria-label", "Sidebar")
      .on("keydown", ({ key }) => (key === "Escape" ? StewardMessage.ClosedDrawer() : undefined))
      .children(
        h.div.class("flex h-full w-64 flex-col bg-muted @3xl:bg-transparent").children(
          h.div.class("flex h-12 shrink-0 items-center gap-2 px-3").children(
            Mark(h, "size-6 rounded-md"),
            h.span.class("flex-1 truncate font-medium text-sm").children("Steward"),
            Button(h, { variant: "ghost", size: "icon", class: "@3xl:hidden" })
              .ref(DrawerClose)
              .attr("aria-label", "Close sidebar")
              .on("click", StewardMessage.ClosedDrawer())
              .children(Icon(h, X)),
            Button(h, { variant: "ghost", size: "icon", class: "hidden @3xl:inline-flex" })
              .attr("aria-label", "Collapse sidebar")
              .on("click", StewardMessage.ToggledSidebar({ folded: true }))
              .children(Icon(h, PanelLeftClose)),
          ),
          h.div.class("space-y-2 px-2.5 pb-2").children(
            Button(h, { variant: "outline", class: cn("w-full justify-start", PRESS) })
              .on("click", StewardMessage.StartedChat({ project: null }))
              .children(Icon(h, SquarePen), "New chat"),
            h.span.class(inputFrameClass("items-center")).children(
              Icon(h, Search, "-me-0.5 ms-[9px] size-4.5 shrink-0 opacity-80 sm:size-4"),
              h.input
                .class(inputClass("search"), "ps-2")
                .attrs({
                  type: "search",
                  placeholder: "Search chats",
                  "aria-label": "Search chats",
                })
                .value(query)
                .on("input", ({ value }) => StewardMessage.UpdatedQuery({ query: value })),
            ),
          ),
          ScrollArea(h, { class: "flex-1", fade: true }).children(
            h.nav
              .class("relative space-y-4 px-2.5 pt-2 pb-4")
              .attr("aria-label", "Workspace")
              .onMount(Glide({ on: `${desk.chats.length} ${desk.projects.length} ${query}` }))
              .children(
                query === "" && desk.projects.length > 0 ? Projects(h, desk) : null,
                groups.map(([group, chats]) => ChatGroup(h, { group, chats, desk })),
                groups.length === 0
                  ? h.p
                      .class("px-2 py-6 text-center text-muted-foreground text-xs")
                      .children(`No chats match “${query}”.`)
                  : null,
              ),
          ),
          h.div
            .class("shrink-0 border-t p-2")
            .children(
              h.div
                .class("flex w-full items-center gap-2.5 rounded-lg p-1.5")
                .children(
                  h.span
                    .class(
                      "flex size-7 shrink-0 items-center justify-center rounded-full bg-teal-500/15 font-medium text-[11px] text-teal-800 leading-none dark:text-teal-300",
                    )
                    .attr("aria-hidden", "true")
                    .children("Y"),
                  h.span
                    .class("min-w-0 flex-1 truncate font-medium text-sm leading-4")
                    .children("You"),
                ),
            ),
        ),
      );
  },
);
