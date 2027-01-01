import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useEffectEvent } from "react";
import { AskedText } from "./own.web.ts";

export const TakesAsked = ({ insert, focus }: ComposerButtonProps) => {
  const [asked, setAsked] = usePageSlot(AskedText);
  const shown = usePaneShown();
  const take = useEffectEvent((text: string) => {
    insert(text);
    focus();
    setAsked(null);
  });
  useEffect(() => {
    if (asked !== null && shown) {
      take(asked);
    }
  }, [asked, shown]);
  return null;
};
