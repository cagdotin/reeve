import { homePath, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { HomeTileProps, PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";
import { ReeveApp } from "./contract.ts";
import { messages } from "./messages.ts";

const COINS_RISING: PixelGlyph = {
  columns: 5,
  cells: [
    [0, 4, "yellow"],
    [1, 2, "yellow"],
    [1, 4, "blue"],
    [2, 2, "blue"],
    [2, 4, "blue"],
    [3, 0, "yellow"],
    [3, 2, "blue"],
    [3, 4, "blue"],
    [4, 0, "cyan"],
    [4, 2, "cyan"],
    [4, 4, "cyan"],
  ],
};

export const ReeveTile = ({ onTile }: HomeTileProps) => {
  const { t } = useMessages(messages);
  const title = t("title");
  useLayoutEffect(() => {
    onTile({ title, glyph: COINS_RISING, path: homePath([], ReeveApp) });
  }, [onTile, title]);
  return null;
};
