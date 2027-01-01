import type { appView } from "@earendil-works/pi-roam/v1/web";

export type ReeveRoute =
  | { readonly kind: "page"; readonly href: string }
  | { readonly kind: "settings" };

const SETTINGS = "~settings";

const QUERY = "~";

const NOWHERE = "http://reeve";

const hrefOf = (segments: readonly string[]) => {
  const last = segments.at(-1);
  const query = last?.startsWith(QUERY) === true ? last.slice(QUERY.length) : "";
  const path = query === "" ? segments : segments.slice(0, -1);
  return `/${path.map(encodeURIComponent).join("/")}${query}`;
};

const segmentsOf = (href: string) => {
  const { pathname, search, hash } = new URL(href, NOWHERE);
  const path = pathname.split("/").filter((segment) => segment !== "");
  const query = `${search}${hash}`;
  return [...path.map(decodeURIComponent), ...(query === "" ? [] : [`${QUERY}${query}`])];
};

export const SETTINGS_ROUTE: ReeveRoute = { kind: "settings" };

export const pageRoute = (href: string): ReeveRoute => ({ kind: "page", href });

type PieceOf<R> = NonNullable<Parameters<typeof appView<R>>[1]["route"]>;

export const reeveRoute: PieceOf<ReeveRoute> = {
  parse: (segments) =>
    segments[0] === SETTINGS
      ? { value: SETTINGS_ROUTE, inner: segments.slice(1) }
      : { value: pageRoute(hrefOf(segments)), inner: [] },
  format: (value) => (value.kind === "settings" ? [SETTINGS] : segmentsOf(value.href)),
};
