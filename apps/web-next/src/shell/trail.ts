import { Schema } from "effect";
import { destinationOf, isTabAt } from "./nav.ts";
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
  places: Schema.Record(Schema.String, Schema.String),
});

export type Trail = typeof TrailSchema.Type;

const placesAfter = (places: Trail["places"], { href, path }: Visit): Trail["places"] => {
  const tab = destinationOf(path)?.tabs.find((each) => isTabAt(each, path));

  return tab?.resumes === true ? { ...places, [tab.to]: href } : places;
};

const returnAfter = (returnTo: string, { href, path }: Visit) =>
  destinationOf(path)?.sidebar === true ? returnTo : href;

export const startingTrail = (visit: Visit): Trail => ({
  index: visit.index,
  furthest: visit.index,
  returnTo: returnAfter("/", visit),
  places: placesAfter({}, visit),
});

export const visited = (trail: Trail, visit: Visit): Trail => ({
  index: visit.index,
  furthest: visit.pushed ? visit.index : Math.max(trail.furthest, visit.index),
  returnTo: returnAfter(trail.returnTo, visit),
  places: placesAfter(trail.places, visit),
});

export const tabHref = ({ places }: Trail, tab: Tab): string => places[tab.to] ?? tab.to;

export const destinationHref = (trail: Trail, destination: Destination): string => {
  const [first] = destination.tabs;

  return first?.to === destination.to ? tabHref(trail, first) : destination.to;
};

export const canGoBack = ({ index }: Trail) => index > 0;

export const canGoForward = ({ furthest, index }: Trail) => index < furthest;
