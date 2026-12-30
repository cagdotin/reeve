import { Icon } from "@reeve/ui-next/icon";
import { Folder, MessageSquare, Plus } from "lucide";
import { chatsIn } from "#steward/desk";
import type { Desk, Project } from "#steward/desk";
import { CARD, toneLook } from "#steward/marks";
import { ProjectName, StewardDefinition, StewardMessage } from "#steward/message";

const RECENT = 2;

const LONGEST_NAME = "48";

const count = (amount: number, word: string) => `${amount} ${word}${amount === 1 ? "" : "s"}`;

const Card = StewardDefinition.fragment(
  (h, { desk, project }: { readonly desk: Desk; readonly project: Project }) => {
    const chats = chatsIn(desk, project.id);
    const recent = chats.slice(0, RECENT);

    return h.button
      .key(project.id)
      .class(
        CARD,
        "flex flex-col bg-background p-4 text-left hover:bg-accent/60 hover:shadow-xs/5 dark:bg-input/32 dark:hover:bg-input/64",
      )
      .attr("type", "button")
      .on("click", StewardMessage.StartedChat({ project: project.id }))
      .children(
        h.span
          .class("flex w-full items-start justify-between gap-3")
          .children(
            h.span
              .class(
                "flex size-9 items-center justify-center rounded-lg",
                toneLook(project.tone).tile,
              )
              .children(Icon(h, Folder, "size-4")),
            h.span.class("text-muted-foreground text-xs").children("Just now"),
          ),
        h.span.class("mt-3 font-medium text-sm").children(project.name),
        recent.length === 0
          ? null
          : h.span.class("mt-3 w-full space-y-1 border-t pt-3").children(
              recent.map(({ id, title }) =>
                h.span
                  .key(id)
                  .class("flex items-center gap-2 text-foreground/80 text-xs")
                  .children(
                    Icon(h, MessageSquare, "size-3 shrink-0 text-muted-foreground"),
                    h.span.class("truncate").children(title),
                  ),
              ),
            ),
        h.span
          .class("mt-auto flex items-center gap-3 pt-3 text-muted-foreground text-xs tabular-nums")
          .children(h.span(count(chats.length, "chat")), h.span("0 files")),
      );
  },
);

const NewProject = StewardDefinition.fragment((h) =>
  h.button
    .key("new")
    .class(
      CARD,
      "flex min-h-36 flex-col items-center justify-center gap-2 border-dashed text-muted-foreground text-sm hover:bg-accent hover:text-foreground",
    )
    .attr("type", "button")
    .on("click", StewardMessage.StartedProject())
    .children(
      h.span
        .class("flex size-9 items-center justify-center rounded-lg border border-dashed")
        .children(Icon(h, Plus, "size-4")),
      "New project",
    ),
);

const NameForm = StewardDefinition.fragment((h, name: string) => {
  const id = h.id("project-name");

  return h.form
    .key("name")
    .class(
      "flex min-h-36 flex-col justify-center gap-2 rounded-xl border border-ring bg-background p-4 ring-[3px] ring-ring/24 dark:bg-input/32",
    )
    .on("submit", StewardMessage.NamedProject())
    .children(
      h.label
        .class("font-medium text-muted-foreground text-xs")
        .attr("for", id)
        .children("New project"),
      h.input
        .id(id)
        .ref(ProjectName)
        .class(
          "h-8 w-full bg-transparent font-medium text-sm outline-none placeholder:text-muted-foreground/72",
        )
        .attrs({ maxlength: LONGEST_NAME, placeholder: "Name it, e.g. Hiring plan" })
        .value(name)
        .on("input", ({ value }) => StewardMessage.UpdatedProjectName({ name: value }))
        .on("blur", StewardMessage.NamedProject())
        .on("keydown", ({ key }) =>
          key === "Escape" ? StewardMessage.CancelledProject() : undefined,
        ),
      h.p.class("text-muted-foreground text-xs").children("Enter to create · Esc to cancel"),
    );
});

export const ProjectsView = StewardDefinition.fragment(
  (h, { desk, naming }: { readonly desk: Desk; readonly naming: string | null }) => {
    const filed = desk.chats.filter(({ project }) => project !== null);

    return h.div.class("mx-auto w-full max-w-4xl px-4 py-6 @3xl:px-6").children(
      h.h3.class("font-semibold text-base").children("Projects"),
      h.p
        .class("mt-0.5 mb-4 text-muted-foreground text-xs tabular-nums")
        .children(`${count(desk.projects.length, "project")} · ${count(filed.length, "chat")}`),
      h.div.class("grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-3").children(
        desk.projects.map((project) => Card(h, { desk, project })),
        naming === null ? NewProject(h) : NameForm(h, naming),
      ),
    );
  },
);
