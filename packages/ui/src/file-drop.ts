import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { FileDrop as KitFileDrop } from "effect/ui/kit";
import { Button } from "./button.ts";
import { cn } from "./cn.ts";

interface FileDropOptions<M, C> {
  readonly key: string;
  readonly accept: readonly string[];
  readonly variant: "ghost" | "outline";
  readonly loading?: boolean;
  readonly class?: string;
  readonly onFiles: (files: readonly File[]) => M;
  readonly children: (choose: ReturnType<typeof Button<M>>) => C;
}

export const FileDrop = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  {
    accept,
    children,
    class: className,
    key,
    loading = false,
    onFiles,
    variant,
  }: FileDropOptions<M, C>,
) =>
  KitFileDrop(h, {
    key,
    props: { accept, multiple: true, disabled: loading },
    onEmit: {
      Picked: ({ files }) => onFiles(files),
      Rejected: ({ files }) => onFiles(files),
    },
    view: (drop) =>
      drop
        .root(
          h.div.class(
            cn(
              "outline-offset-2 outline-ring data-drag-over:rounded-lg data-drag-over:outline-2 data-drag-over:outline-dashed",
              className,
            ),
          ),
        )
        .attr("data-slot", "file-drop")
        .children(...children(drop.trigger(Button(h, { variant, loading })))),
  });
