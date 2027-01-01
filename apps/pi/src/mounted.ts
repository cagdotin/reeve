// @effect-diagnostics asyncFunction:off globalTimers:off -- Pi's members and hooks are promises.
import { reportError } from "@earendil-works/pi-roam/v1";
import type { useHost } from "@earendil-works/pi-roam/v1/web";
import { PageCalls } from "./page-calls.ts";
import type { mountReeve, ReeveHost, ReeveApp, ReeveView, ThemeScheme } from "./reeve-page.d.ts";
import { PI_THEME } from "./theme.ts";

declare global {
  interface Window {
    caginReevePages?: Map<string, MountReeve>;
  }
}

type MountReeve = typeof mountReeve;

type PageHost = ReturnType<typeof useHost>;

const TRY_AGAIN_MS = [500, 1500, 4000] as const;

const loadOnce = async (href: string): Promise<MountReeve> => {
  // oxlint-disable-next-line rat-stack-boundaries/no-browser-globals-on-server -- this file runs in Pi's page.
  const loaded = () => window.caginReevePages?.get(href);
  const { promise, resolve, reject } = Promise.withResolvers<Event>();
  // oxlint-disable-next-line rat-stack-boundaries/no-browser-globals-on-server -- this file runs in Pi's page.
  const element = document.createElement("script");
  if (loaded() === undefined) {
    element.addEventListener("load", resolve);
    element.type = "module";
    element.src = href;
    element.addEventListener("error", () => {
      reject(new Error(`${href} did not load`));
    });
    // oxlint-disable-next-line rat-stack-boundaries/no-browser-globals-on-server -- this file runs in Pi's page.
    document.head.append(element);
    await promise.finally(() => {
      element.remove();
    });
  }
  const mount = loaded();
  if (mount === undefined) {
    throw new Error(`${href} brought no page`);
  }
  return mount;
};

const loadPage = async (script: string): Promise<MountReeve> => {
  const { href } = new URL(script, location.href);
  for (const [tried, pause] of TRY_AGAIN_MS.entries()) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- each try waits for the one before it to fail.
      return await loadOnce(tried === 0 ? href : `${href}?try=${tried}`);
    } catch {
      const { promise, resolve } = Promise.withResolvers<unknown>();
      setTimeout(resolve, pause);
      // oxlint-disable-next-line no-await-in-loop -- an app that is being updated needs a moment.
      await promise;
    }
  }
  return await loadOnce(`${href}?try=${TRY_AGAIN_MS.length}`);
};

const ARRIVES_WITHIN_MS = 4000;

export type Moves = Pick<ReeveHost, "onNavigate" | "onGo" | "onAsk">;

const ignore = () => {
  void 0;
};

const NOBODY_LISTENS: Moves = { onNavigate: ignore, onGo: ignore, onAsk: ignore };

export class MountedReeve {
  // oxlint-disable-next-line rat-stack-boundaries/no-browser-globals-on-server -- this file runs in Pi's page.
  readonly element = document.createElement("div");
  readonly calls = new PageCalls(location.origin);
  #page: ReeveApp | undefined;
  #state: "off" | "starting" | "on" | "failed" = "off";
  #moves = NOBODY_LISTENS;
  #view: ReeveView | null = null;
  #href = "/";
  #foot: HTMLElement | null = null;
  #piMoved: "push" | "replace" | undefined;
  readonly #watchers = new Set<() => void>();

  constructor() {
    this.element.style.height = "100%";
  }

  async start(script: string, scheme: ThemeScheme) {
    if (this.#state === "starting" || this.#state === "on") {
      return;
    }
    this.#is("starting");
    try {
      const mount = await loadPage(script);
      this.#page = mount(this.element, {
        path: this.#href,
        fetch: this.calls.fetch,
        theme: PI_THEME,
        scheme,
        onNavigate: (at) => {
          this.#href = at.href;
          this.#moves.onNavigate(at);
        },
        onGo: (delta) => {
          this.#moves.onGo(delta);
        },
        onAsk: (ask) => {
          this.#moves.onAsk(ask);
        },
        onFoot: (place) => {
          this.#foot = place;
          this.#tell();
        },
        onView: (view) => {
          this.#view = view;
          this.#tell();
        },
      });
      this.#is("on");
    } catch (error) {
      reportError("cagin.reeve: reeve's page did not start", error);
      this.#is("failed");
    }
  }

  get href() {
    return this.#href;
  }

  readonly state = () => this.#state;

  readonly foot = () => this.#foot;

  readonly view = () => this.#view;

  readonly watch = (changed: () => void) => {
    this.#watchers.add(changed);
    return () => {
      this.#watchers.delete(changed);
    };
  };

  hear(moves: Moves) {
    this.#moves = moves;
    return () => {
      this.#moves = NOBODY_LISTENS;
    };
  }

  moved(how: "push" | "replace") {
    this.#piMoved = how;
  }

  show(href: string) {
    const how = this.#piMoved;
    this.#piMoved = undefined;
    if (href === this.#href) {
      return;
    }
    this.#href = href;
    this.#page?.navigate(href, how === undefined ? undefined : { replace: how === "replace" });
  }

  select(ids: readonly string[]) {
    this.#page?.select(ids);
  }

  arrived(href: string) {
    if (this.#view?.href === href) {
      return Promise.resolve(null);
    }
    const { promise, resolve } = Promise.withResolvers<null>();
    const stop = this.watch(() => {
      if (this.#view?.href === href) {
        resolve(null);
      }
    });
    setTimeout(() => {
      resolve(null);
    }, ARRIVES_WITHIN_MS);
    return promise.finally(stop);
  }

  look() {
    const hidden: Element[] = [];
    for (
      let box = this.element.closest("[hidden]");
      box !== null;
      box = this.element.closest("[hidden]")
    ) {
      hidden.push(box);
      box.removeAttribute("hidden");
    }
    const { style } = this.element;
    if (hidden.length > 0) {
      Object.assign(style, { position: "fixed", inset: "0" });
    }
    const seen = this.#page?.look() ?? null;
    Object.assign(style, { position: "", inset: "" });
    for (const box of hidden) {
      box.setAttribute("hidden", "");
    }
    return seen === null || hidden.length === 0
      ? seen
      : `(reeve is behind the chat or Pi's settings on their screen now.)\n${seen}`;
  }

  get inFront() {
    return this.element.checkVisibility();
  }

  point(at: Parameters<ReeveApp["point"]>[0]) {
    return this.#page?.point(at);
  }

  async fillIn(fill: Parameters<ReeveApp["fill"]>[0]) {
    return await this.#page?.fill(fill);
  }

  paint(scheme: ThemeScheme) {
    this.#page?.setTheme(PI_THEME, scheme);
  }

  async close() {
    await this.#page?.close();
  }

  #is(state: "off" | "starting" | "on" | "failed") {
    this.#state = state;
    this.#tell();
  }

  #tell() {
    for (const changed of this.#watchers) {
      changed();
    }
  }
}

const mounted = new WeakMap<PageHost, MountedReeve>();

export const mountedOn = (host: PageHost) => {
  const existing = mounted.get(host);
  if (existing !== undefined) {
    return existing;
  }
  const reeve = new MountedReeve();
  mounted.set(host, reeve);
  return reeve;
};

export const unmountFrom = async (host: PageHost) => {
  const reeve = mounted.get(host);
  mounted.delete(host);
  await reeve?.close();
};
