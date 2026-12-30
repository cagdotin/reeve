import { Command, Router } from "effect/ui";
import { AppRoute } from "#routes";
import type { SearchChange } from "./explore.ts";

export const CustomRoute = AppRoute.subset(["ReportCustom"]);

export type CustomRouteValue = typeof CustomRoute.Type;

export const changeCustomSearch = (
  route: CustomRouteValue,
  change: Pick<SearchChange, "explore" | "scope">,
) => Router.patchSearch(AppRoute, route, change).pipe(Command.asNoop);
