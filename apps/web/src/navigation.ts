import { Option, Schema, Stream } from "effect";
import { Command, Router, Subscription } from "effect/ui";
import { AppRoute } from "./routes.ts";
import type { AppRouteValue } from "./routes.ts";

export const Navigation = Router.navigable(AppRoute);

const routeAt = (href: string): AppRouteValue =>
  Option.getOrElse(AppRoute.parse(href), () => AppRoute.NotFound({ params: { "*": href } }));

export const goTo = (href: string) => Router.push(AppRoute, routeAt(href)).pipe(Command.asNoop);

export const goToRoute = (route: AppRouteValue) =>
  Router.push(AppRoute, route).pipe(Command.asNoop);

export const replaceWith = (route: AppRouteValue) =>
  Router.replace(AppRoute, route).pipe(Command.asNoop);

export const whileAsked = <M>(asked: boolean, message: M) =>
  asked ? [Subscription.make("asked", [], () => Stream.make(message))] : [];

const GoAttempt = Schema.TaggedStruct("Go", { index: Schema.Int });

const goToEntry = (index: number) =>
  Router.Retry.make({ attempt: GoAttempt.make({ index }) }).pipe(Command.asNoop);

export const returnToApp = ({
  returnIndex,
  returnTo,
}: {
  readonly returnIndex: number | null;
  readonly returnTo: string;
}) => (returnIndex === null ? replaceWith(routeAt(returnTo)) : goToEntry(returnIndex));
