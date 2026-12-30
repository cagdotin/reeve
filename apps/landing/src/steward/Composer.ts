import { Button, buttonClass } from "@reeve/ui-next/button";
import { cn } from "@reeve/ui-next/cn";
import { Icon } from "@reeve/ui-next/icon";
import { ArrowUp, Paperclip, Square, X } from "lucide";
import { liveReply, MOST_FILES, openProject } from "#steward/desk";
import type { Desk } from "#steward/desk";
import { FileChip, PRESS, ToneDot } from "#steward/marks";
import { ComposerInput, StewardDefinition, StewardMessage } from "#steward/message";

const FRAME =
  "relative flex min-w-0 cursor-text flex-col rounded-xl border border-input bg-background not-dark:bg-clip-padding pb-[calc(--spacing(2)-1px)] text-foreground shadow-xs/5 ring-ring/24 transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-xl)-1px)] not-has-[textarea:focus-visible]:before:shadow-[0_1px_--theme(--color-black/4%)] has-[textarea:focus-visible]:border-ring has-[textarea:focus-visible]:shadow-none has-[textarea:focus-visible]:ring-[3px] dark:bg-input/32 dark:not-has-[textarea:focus-visible]:before:shadow-[0_-1px_--theme(--color-white/6%)]";

const REMOVE =
  "relative flex size-5 shrink-0 cursor-pointer items-center justify-center text-muted-foreground outline-none transition-colors after:absolute after:-inset-1.5 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

const Attach = StewardDefinition.fragment((h, full: boolean) =>
  h.label
    .class(
      buttonClass({
        variant: "ghost",
        size: "icon",
        class: cn(
          "text-muted-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:pointer-events-none has-disabled:opacity-64",
          PRESS,
        ),
      }),
    )
    .children(
      Icon(h, Paperclip),
      h.input
        .class("sr-only")
        .attrs({ type: "file", multiple: "", "aria-label": "Attach files" })
        .value("")
        .disabled(full)
        .on("change", ({ files }) =>
          StewardMessage.PickedFiles({
            files: files.map(({ name, size }) => ({ name, bytes: size })),
          }),
        ),
    ),
);

const Files = StewardDefinition.fragment((h, files: Desk["files"]) =>
  h.div.class("flex flex-wrap gap-1.5 px-2 pt-2").children(
    files.map((file) =>
      h.span
        .key(file.id)
        .class("animate-rise")
        .children(
          FileChip(
            h,
            file,
            h.button
              .class(REMOVE, "rounded-md")
              .attrs({ type: "button", "aria-label": `Remove ${file.name}` })
              .on("click", StewardMessage.RemovedFile({ id: file.id }))
              .children(Icon(h, X, "size-3")),
          ),
        ),
    ),
  ),
);

const ProjectChip = StewardDefinition.fragment((h, desk: Desk) => {
  const project = openProject(desk);

  return project === undefined
    ? null
    : h.span
        .key(project.id)
        .class(
          "inline-flex h-7 max-w-44 animate-pop items-center gap-1.5 rounded-full border bg-background ps-2 pe-1 text-xs dark:bg-input/32",
        )
        .children(
          ToneDot(h, project.tone),
          h.span.class("truncate font-medium").children(project.name),
          desk.chat === null
            ? h.button
                .class(REMOVE, "rounded-full")
                .attrs({ type: "button", "aria-label": `Leave ${project.name}` })
                .on("click", StewardMessage.LeftProject())
                .children(Icon(h, X, "size-3"))
            : h.span.class("w-1"),
        );
});

export const Composer = StewardDefinition.fragment((h, desk: Desk) => {
  const { draft, files } = desk;
  const project = openProject(desk);
  const asked = StewardMessage.Asked({ text: draft });

  return h.form
    .class(FRAME)
    .attrs({ "aria-label": "Message Steward", "data-glide": "composer" })
    .on("submit", asked)
    .on("click", StewardMessage.ClickedComposer())
    .children(
      files.length === 0 ? null : Files(h, files),
      h.textarea
        .ref(ComposerInput)
        .class(
          "no-scrollbar field-sizing-content relative mt-[calc(--spacing(2)-1px)] block max-h-[calc(4lh+--spacing(2))] min-h-[calc(1lh+--spacing(2))] w-full resize-none border-0 bg-transparent px-[calc(--spacing(3)-1px)] py-1 text-base outline-none placeholder:text-muted-foreground/72 md:max-h-[calc(8lh+--spacing(2))] md:min-h-[calc(2lh+--spacing(2))] md:text-sm",
        )
        .attrs({
          rows: "1",
          "aria-label": "Message",
          placeholder: `Ask ${project === undefined ? "Steward anything" : `about ${project.name}`}…`,
        })
        .value(draft)
        .on("input", ({ value }) => StewardMessage.UpdatedDraft({ draft: value }))
        .on(
          "keydown",
          ({ composing, key, shift }) =>
            key === "Enter" && !shift && !composing ? asked : undefined,
          { preventDefault: true },
        ),
      h.div
        .class("mx-[calc(--spacing(2)-1px)] flex shrink-0 items-center justify-between gap-2")
        .children(
          h.div
            .class("flex min-w-0 flex-wrap items-center gap-1")
            .children(Attach(h, files.length >= MOST_FILES), ProjectChip(h, desk)),
          liveReply(desk) === undefined
            ? h.button
                .key("send")
                .class(
                  "inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-[opacity,scale] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.94] disabled:cursor-default disabled:opacity-32 sm:size-7",
                )
                .attrs({ type: "submit", "aria-label": "Send message" })
                .disabled(draft.trim() === "")
                .children(Icon(h, ArrowUp, "size-4"))
            : Button(h, { variant: "outline", size: "icon", class: cn("rounded-full", PRESS) })
                .key("stop")
                .attr("aria-label", "Stop replying")
                .on("click", StewardMessage.ClickedStop())
                .children(Icon(h, Square, "size-3 fill-current")),
        ),
    );
});
