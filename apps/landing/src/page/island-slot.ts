import type { Html } from "effect/ui/html";
import type { IslandName } from "#islands/names";

const ISLAND_SLOT = /(?<open><div[^>]* data-island="(?<name>[^"]+)"[^>]*>)(?=<\/div>)/gu;

export const IslandSlot = <M>(h: Html.H<M>, name: IslandName, className: string) =>
  h.div.class(className).attr("data-island", name);

export const fillIslands = (page: string, islands: ReadonlyMap<string, string>) =>
  page.replaceAll(
    ISLAND_SLOT,
    (open: string, _open, name: string) => `${open}${islands.get(name) ?? ""}`,
  );
