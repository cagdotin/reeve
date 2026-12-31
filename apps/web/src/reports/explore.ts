import type { AccountScope } from "@reeve/contract/catalog";
import { Command, Router } from "effect/ui";
import { AppRoute } from "#routes";
import { explorationOf, exploredSearch } from "./exploration.ts";
import type {
  Exploration,
  Explore,
  ReportPropsValue,
  ReportRouteValue,
  ReportSpec,
} from "./exploration.ts";

export interface SearchChange {
  readonly report?: string | undefined;
  readonly widget?: string | undefined;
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

export const exploring = <S extends { readonly name?: string }>(
  spec: ReportSpec<S>,
  props: Pick<ReportPropsValue, "route" | "saved">,
  change: Partial<S>,
) => explore(props.route, explorationOf(spec, props), change);
