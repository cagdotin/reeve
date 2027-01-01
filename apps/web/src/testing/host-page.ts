// @effect-diagnostics globalFetch:off -- This stands in for a host app, which hands reeve a fetch of its own.
import type * as Seam from "#pi/reeve.d";

declare global {
  // oxlint-disable-next-line no-var -- A global of a page has to be a var to be declared.
  var mountReeve: typeof Seam.mountReeve;
}

const SIGNED_IN = "Bearer pi-token";

const colors: Seam.ThemeConfig["light"] = {
  background: "var(--host-canvas)",
  sidebar: "var(--host-canvas)",
  card: "var(--host-canvas)",
  popover: "var(--host-surface)",
  glass: "var(--host-surface)",
  foreground: "var(--host-text)",
  border: "var(--host-line)",
  primary: "var(--host-accent)",
};

const theme: Seam.ThemeConfig = {
  light: colors,
  dark: colors,
  fonts: { sans: "var(--host-font)" },
  radius: "3px",
  shadows: { popup: "none", control: "none" },
};

const element = document.querySelector<HTMLElement>("#app") ?? document.body;

const views: Seam.ReeveView[] = [];

const asks: (string | null)[] = [];

const steps: number[] = [];

const violations: string[] = [];

const hrefHere = () => new URL(location.href).searchParams.get("at") ?? "/";

const addressOf = (href: string) => `/reeve?at=${encodeURIComponent(href)}`;

const callThroughHost: typeof fetch = (input, init) => {
  const { pathname, search } = new URL(input instanceof Request ? input.url : input, location.href);
  const headers = new Headers(init?.headers);
  headers.set("authorization", SIGNED_IN);
  return fetch(`/x/cagin.reeve${pathname}${search}`, { ...init, headers });
};

document.addEventListener("securitypolicyviolation", ({ violatedDirective }) => {
  violations.push(violatedDirective);
});

const reeve = globalThis.mountReeve(element, {
  path: hrefHere(),
  fetch: callThroughHost,
  theme,
  scheme: "light",
  onNavigate: ({ href, replace }) => {
    if (replace) {
      history.replaceState(null, "", addressOf(href));
    } else {
      history.pushState(null, "", addressOf(href));
    }
  },
  onGo: (by) => {
    steps.push(by);
    history.go(by);
  },
  onView: (view) => {
    views.push(view);
  },
  onAsk: ({ text }) => {
    asks.push(text);
  },
});

globalThis.addEventListener("popstate", () => {
  reeve.navigate(hrefHere());
});

Object.assign(globalThis, {
  pi: {
    element,
    reeve,
    views,
    asks,
    steps,
    violations,
    goTo: (href: string) => {
      history.pushState(null, "", addressOf(href));
      reeve.navigate(href);
    },
  },
});
