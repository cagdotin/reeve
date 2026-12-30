import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Check, Copy } from "@reeve/ui-next/icons";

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
