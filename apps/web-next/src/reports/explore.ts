import type { AccountScope } from "@reeve/contract/catalog";
import { Command, Router } from "effect/ui";
import { AppRoute } from "#routes";
import { exploredSearch } from "./exploration.ts";
import type { Exploration, Explore, ReportRouteValue } from "./exploration.ts";

export interface SearchChange {
  readonly report?: string | undefined;
  readonly explore?: Explore;
  readonly scope?: AccountScope | undefined;
}

export const changeSearch = (route: ReportRouteValue, change: SearchChange) =>
  Router.patchSearch(AppRoute, route, change).pipe(Command.asNoop);

export const explore = <S extends object>(
  route: ReportRouteValue,
  exploration: Pick<Exploration<S>, "base" | "settings">,
  change: Partial<S>,
) => changeSearch(route, { explore: exploredSearch(exploration, change) });
