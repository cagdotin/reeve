import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Icon } from "@reeve/ui/icon";
import { Check, Copy } from "@reeve/ui/icons";

export interface Copying<M> {
  readonly copied: string | null;
  readonly onCopy: (text: string) => M;
}

export const CopyButton = <M>(
  h: Html.H<M>,
  { copied, onCopy }: Copying<M>,
  text: string,
  label: string,
) => {
  const isCopied = copied === text;

  return Button(h, { variant: "ghost" })
    .on("click", onCopy(text))
    .children(Icon(h, isCopied ? Check : Copy), isCopied ? "Copied" : label);
};
