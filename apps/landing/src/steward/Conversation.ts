import { Icon } from "@reeve/ui/icon";
import { Composer } from "#steward/Composer";
import { isDone, openProject } from "#steward/desk";
import type { Ask, Chat, Desk, Reply } from "#steward/desk";
import { CARD, FileChip, Mark } from "#steward/marks";
import { StewardDefinition, StewardMessage } from "#steward/message";
import { Prose } from "#steward/prose";
import { ReplyActions } from "#steward/ReplyActions";
import { IDEAS } from "#steward/samples";

const STAGGER_MS = 40;

const PersonLine = StewardDefinition.fragment((h, { files, id, text }: Ask) =>
  h.div
    .key(id)
    .class("flex animate-rise justify-end")
    .children(
      h.div
        .class("flex max-w-[85%] flex-col items-end gap-1.5")
        .children(
          files.length === 0
            ? null
            : h.div
                .class("flex flex-wrap justify-end gap-1.5")
                .children(files.map((file, index) => FileChip(h, file).key(String(index)))),
          h.div
            .class(
              "whitespace-pre-wrap rounded-2xl rounded-br-md bg-muted px-3.5 py-2 text-sm leading-6",
            )
            .children(text),
        ),
    ),
);

const Thinking = StewardDefinition.fragment((h) =>
  h.div.class("flex h-7 items-center gap-2 text-muted-foreground text-sm").children(
    "Thinking",
    h.span
      .class("flex gap-1")
      .attr("aria-hidden", "true")
      .children(
        [0, 150, 300].map((delay) =>
          h.span
            .key(String(delay))
            .class("size-1 animate-dot rounded-full bg-muted-foreground")
            .style({ "--delay": `${delay}ms` }),
        ),
      ),
  ),
);

const StewardLine = StewardDefinition.fragment((h, reply: Reply) => {
  const { id, shown, text } = reply;
  const done = isDone(reply);

  return h.div
    .key(id)
    .class("flex animate-rise gap-3")
    .children(
      Mark(h),
      h.div
        .class("min-w-0 flex-1 pt-0.5")
        .attrs({ "aria-busy": `${!done}`, "aria-live": "polite" })
        .children(
          shown === null ? Thinking(h) : Prose(h, text.slice(0, shown), !done),
          done
            ? ReplyActions(h, {
                key: `actions-${id}`,
                props: { text },
                onEmit: { Retried: () => StewardMessage.ClickedRetry({ id }) },
              })
            : null,
        ),
    );
});

export const Conversation = StewardDefinition.fragment((h, { lines }: Chat) =>
  h.div
    .class("mx-auto w-full max-w-2xl space-y-6 px-4 py-6")
    .children(
      lines.map((line) => (line.from === "person" ? PersonLine(h, line) : StewardLine(h, line))),
    ),
);

export const Welcome = StewardDefinition.fragment((h, desk: Desk) => {
  const project = openProject(desk);

  return h.div.class("flex flex-col items-center px-4 py-10").children(
    h.div.class("w-full max-w-xl").children(
      h.div
        .key(project?.id ?? "none")
        .class("mb-6 flex animate-rise flex-col items-center text-center")
        .children(
          Mark(h, "mb-4 size-11 rounded-xl [&_svg]:size-5"),
          h.h3
            .class("font-semibold text-xl tracking-tight")
            .children(project?.name ?? "What should I take care of?, You"),
          h.p
            .class("mt-1 text-muted-foreground text-sm")
            .children(
              project === undefined
                ? "Start a chat, or pick up where a project left off."
                : `New chat in ${project.name}.`,
            ),
        ),
      Composer(h, desk),
      h.div.class("mt-4 grid grid-cols-1 gap-2 @lg:grid-cols-2").children(
        IDEAS.map(({ ask, icon, title }, index) =>
          h.button
            .key(title)
            .class(
              CARD,
              "group flex items-start gap-3 bg-background p-3 text-left hover:bg-accent dark:bg-input/32 dark:hover:bg-input/64",
            )
            .style({ "--delay": `${index * STAGGER_MS}ms` })
            .attr("type", "button")
            .on("click", StewardMessage.Asked({ text: ask }))
            .children(
              h.span
                .class(
                  "flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:text-foreground",
                )
                .children(Icon(h, icon, "size-3.5")),
              h.span.class("font-medium text-sm").children(title),
            ),
        ),
      ),
    ),
  );
});
