import type { Router } from "effect/ui";
import type { ReeveHost } from "./reeve.d.ts";

type EntryState = ReturnType<Router.History["current"]>["state"];

interface Entry {
  readonly url: string;
  readonly state: EntryState;
}

type Listener = Parameters<Router.History["listen"]>[0];

type Navigate = (href: string, replace: boolean) => Router.Outcome;

const nearest = (entries: readonly Entry[], index: number, href: string): number | null => {
  let found: number | null = null;
  for (const [at, entry] of entries.entries()) {
    const isCloser = found === null || Math.abs(at - index) < Math.abs(found - index);
    if (entry.url === href && at !== index && isCloser) {
      found = at;
    }
  }
  return found;
};

interface Trail {
  entries: readonly Entry[];
  index: number;
}

export const addressOf = (
  path: string,
  { onGo, onNavigate }: Pick<ReeveHost, "onGo" | "onNavigate">,
) => {
  const first: Entry = { url: path, state: null };
  const trail: Trail = { entries: [first], index: 0 };
  const steps: number[] = [];
  const host = { leads: false, shows: path };
  const listeners = new Set<Listener>();

  const here = () => trail.entries[trail.index] ?? first;

  const tell = (href: string, replace: boolean) => {
    if (!host.leads && !(replace && href === host.shows)) {
      host.shows = href;
      onNavigate({ href, replace });
    }
  };

  const moveTo = (index: number) => {
    trail.index = index;
    const { state, url } = here();
    host.shows = url;
    for (const popped of listeners) {
      popped(url, state);
    }
  };

  const askedFor = (href: string): number | null => {
    let { index } = trail;
    for (const [count, by] of steps.entries()) {
      index += by;
      if (trail.entries[index]?.url === href) {
        steps.splice(0, count + 1);
        return index;
      }
    }
    steps.length = 0;
    return null;
  };

  const lead = (href: string, replace: boolean, navigate: Navigate) => {
    host.shows = href;
    host.leads = true;
    const outcome = navigate(href, replace);
    host.leads = false;
    if (outcome === "blocked" && !replace) {
      onGo(-1);
    } else {
      tell(here().url, true);
    }
  };

  const follow = (href: string, replace: boolean | undefined, navigate: Navigate) => {
    const asked = askedFor(href);
    if (asked !== null) {
      moveTo(asked);
    } else if (href === here().url) {
      host.shows = href;
    } else {
      const known = replace === undefined ? nearest(trail.entries, trail.index, href) : null;
      if (known === null) {
        lead(href, replace === true, navigate);
      } else {
        moveTo(known);
      }
    }
  };

  const history: Router.History = {
    current: here,
    push: (url, state) => {
      trail.entries = [...trail.entries.slice(0, trail.index + 1), { url, state }];
      trail.index += 1;
      tell(url, false);
    },
    replace: (url, state) => {
      trail.entries = trail.entries.with(trail.index, { url, state });
      tell(url, true);
    },
    go: (by) => {
      steps.push(by);
      onGo(by);
    },
    load: (href) => {
      globalThis.open(href, "_blank", "noopener,noreferrer");
    },
    listen: (popped) => {
      listeners.add(popped);
      return () => {
        listeners.delete(popped);
      };
    },
  };

  return { follow, history };
};
