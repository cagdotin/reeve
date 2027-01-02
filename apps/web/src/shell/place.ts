import { Schema } from "effect";
import type { Router } from "effect/ui";
import { AppRoute } from "#routes";
import type { AppRouteValue } from "#routes";
import { leadOf } from "./nav.ts";
import { VisitSchema } from "./trail.ts";
import type { Visit } from "./trail.ts";

export const ArrivalSchema = Schema.Struct({
  visit: VisitSchema,
  popped: Schema.Boolean,
});

export type Arrival = typeof ArrivalSchema.Type;

export const pathOf = (route: AppRouteValue) => AppRoute.printPath(route);

export const widgetOf = ({ search }: AppRouteValue) =>
  "widget" in search ? search.widget : undefined;

export const leadAt = (route: AppRouteValue) =>
  leadOf(pathOf(route), widgetOf(route) !== undefined);

export const arrivalAt = (
  route: AppRouteValue,
  { action, index }: { readonly action: Router.Action; readonly index: number },
): Arrival => {
  const visit: Visit = {
    href: AppRoute.print(route),
    path: pathOf(route),
    index,
    pushed: action === "push",
  };
  return { visit, popped: action === "pop" };
};

const isHome = AppRoute.isAnyOf(["Home"]);

const isRegister = AppRoute.isAnyOf(["Register"]);

export const scrollPlace = (route: AppRouteValue): string => {
  if (isRegister(route)) {
    return "/accounts";
  }
  return isHome(route) ? `/?${route.search.dashboard ?? ""}` : pathOf(route);
};
