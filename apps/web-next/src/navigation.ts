import { Option } from "effect";
import { Command, Router } from "effect/ui";
import { AppRoute } from "./routes.ts";
import type { AppRouteValue } from "./routes.ts";

export const Navigation = Router.navigable(AppRoute);

export const routeAt = (href: string): AppRouteValue =>
  Option.getOrElse(AppRoute.parse(href), () => AppRoute.NotFound({ params: { "*": href } }));

export const goTo = (href: string) => Router.push(AppRoute, routeAt(href)).pipe(Command.asNoop);

export const goToRoute = (route: AppRouteValue) =>
  Router.push(AppRoute, route).pipe(Command.asNoop);

export const replaceWith = (route: AppRouteValue) =>
  Router.replace(AppRoute, route).pipe(Command.asNoop);
