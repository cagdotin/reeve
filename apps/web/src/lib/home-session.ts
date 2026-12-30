import { useSyncExternalStore } from "react";
import type { Destination, Tab } from "./nav.ts";

export interface Place {
  readonly to: string;
  readonly search: Record<string, unknown>;
}

const places = new Map<string, Place>();

const listeners = new Set<() => void>();

let version = 0;

const keyOf = (book: string, tab: Tab) => `${book}\n${tab.to}`;

export const rememberPlace = (book: string, tab: Tab, place: Place) => {
  const key = keyOf(book, tab);
  const known = places.get(key);

  if (known?.to === place.to && JSON.stringify(known.search) === JSON.stringify(place.search)) {
    return;
  }

  places.set(key, place);
  version += 1;

  for (const listener of listeners) {
    listener();
  }
};

export const tabPlace = (book: string, tab: Tab): Place =>
  (tab.resumes === true ? places.get(keyOf(book, tab)) : undefined) ?? { to: tab.to, search: {} };

export const destinationPlace = (book: string, destination: Destination): Place => {
  const [first] = destination.tabs;

  return first?.to === destination.to ? tabPlace(book, first) : { to: destination.to, search: {} };
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const usePlaces = () => useSyncExternalStore(subscribe, () => version);

export const chooseDashboard = <T extends { readonly id: string; readonly isDefault: boolean }>(
  dashboards: readonly T[],
  asked?: string,
): { readonly dashboard: T | undefined; readonly missing: boolean } => {
  const found = dashboards.find((each) => each.id === asked);

  return {
    dashboard: found ?? dashboards.find((each) => each.isDefault) ?? dashboards[0],
    missing: asked !== undefined && found === undefined,
  };
};
