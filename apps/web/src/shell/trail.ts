import { Schema } from "effect";
import { inApp } from "#routes";
import { destinationOf } from "./nav.ts";
import type { Destination, Tab } from "./nav.ts";

export const VisitSchema = Schema.Struct({
  href: Schema.String,
  path: Schema.String,
  index: Schema.Finite,
  pushed: Schema.Boolean,
});

export type Visit = typeof VisitSchema.Type;

export const TrailSchema = Schema.Struct({
  index: Schema.Finite,
  furthest: Schema.Finite,
  returnTo: Schema.String,
  returnIndex: Schema.NullOr(Schema.Finite),
  places: Schema.Record(Schema.String, Schema.String),
});

export type Trail = typeof TrailSchema.Type;

const placesAfter = (places: Trail["places"], { href, path }: Visit): Trail["places"] => {
  const tab = destinationOf(path)?.tabs.find(({ to }) => to === path);
  return tab === undefined ? places : { ...places, [tab.to]: href };
};

type Return = Pick<Trail, "returnTo" | "returnIndex">;

const returnAfter = (before: Return, { href, index, path, pushed }: Visit): Return => {
  if (destinationOf(path)?.sidebar !== true) {
    return { returnTo: href, returnIndex: index };
  }
  const { returnIndex, returnTo } = before;
  const overwritten = pushed && returnIndex !== null && returnIndex >= index;
  return { returnTo, returnIndex: overwritten ? null : returnIndex };
};

export const startingTrail = (visit: Visit): Trail => ({
  index: visit.index,
  furthest: visit.index,
  ...returnAfter({ returnTo: inApp("/"), returnIndex: null }, visit),
  places: placesAfter({}, visit),
});

export const visited = (trail: Trail, visit: Visit): Trail => ({
  index: visit.index,
  furthest: visit.pushed ? visit.index : Math.max(trail.furthest, visit.index),
  ...returnAfter(trail, visit),
  places: placesAfter(trail.places, visit),
});

export const listHref = ({ places }: Trail, { to }: Tab, otherwise = to): string =>
  places[to] ?? otherwise;

export const tabHref = (trail: Trail, tab: Tab): string =>
  tab.resumes === true ? listHref(trail, tab) : tab.to;

export const destinationHref = (trail: Trail, destination: Destination): string => {
  const [first] = destination.tabs;
  return first?.to === destination.to ? tabHref(trail, first) : destination.to;
};

export const canGoBack = ({ index }: Trail) => index > 0;

export const canGoForward = ({ furthest, index }: Trail) => index < furthest;
