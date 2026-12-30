import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { AlertDialog } from "@reeve/ui-next/dialog";
import { saveConsequence } from "../saving.ts";
import type { Placements } from "../saving.ts";

export interface SavePromptOptions<M> {
  readonly open: boolean;
  readonly name: string;
  readonly placements: Placements | null;
  readonly onClose: M;
  readonly onSaveAs: M;
  readonly onSave: M;
}

export const SavePrompt = <M>(h: Html.H<M>, options: SavePromptOptions<M>) =>
  AlertDialog(h, {
    key: "confirm-save",
    open: options.open,
    title: `Save “${options.name}”?`,
    description: saveConsequence(options.placements),
    onClose: options.onClose,
    children: [
      h.ul
        .class("space-y-1 px-6 text-sm")
        .children(
          (options.placements ?? []).map(({ id, pageName, title }) =>
            h.li.key(id).children(`${pageName}: ${title}`),
          ),
        ),
    ],
    footer: [
      Button(h, { variant: "ghost" }).on("click", options.onClose).children("Cancel"),
      Button(h, { variant: "outline" })
        .on("click", options.onSaveAs)
        .children("Save as new report"),
      Button(h).on("click", options.onSave).children("Save report"),
    ],
  });
