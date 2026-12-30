// @effect-diagnostics asyncFunction:off globalFetch:off -- End-to-end tests and the seed script drive the server from Playwright, whose API is Promise-only.
import { Array as Arr, Option, Predicate, Schema } from "effect";
import type { Catalog, FileSuccess, OperationName } from "./catalog.ts";
import { ApiError, createClient } from "./client.ts";
import { InvalidRequest } from "./errors/invalid-request.ts";
import { RouteNotFound } from "./errors/route-not-found.ts";
import { routes } from "./routes.gen.ts";

export type Input<K extends OperationName> = Catalog[K]["input"]["Type"];

export type Output<K extends OperationName> = Catalog[K]["success"] extends FileSuccess
  ? Blob
  : Catalog[K]["success"] extends { readonly Type: infer T }
    ? T
    : never;

export { ApiError } from "./client.ts";

const routeTable = new Map(Object.entries(routes));

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const isPathSegment = (value: string) => value !== "" && value !== "." && value !== "..";

export const createOperations = (baseUrl: string, defaultBook = "~") => {
  const base = baseUrl.replace(/\/$/u, "");
  const { url: routeUrl } = createClient(base);

  const run = async <K extends OperationName>(name: K, input: Input<K>): Promise<Output<K>> => {
    const route = routeTable.get(name);

    if (route === undefined) {
      throw new ApiError(404, new RouteNotFound({ route: name }));
    }

    const [method, template] = route;
    const rest = new Map(Object.entries<unknown>(input));

    const path = template.replaceAll(/:(?<key>\w+)/gu, (_, key: string) => {
      const value = rest.get(key) ?? (key === "book" ? defaultBook : undefined);
      rest.delete(key);

      if (!Predicate.isString(value) || !isPathSegment(value)) {
        throw new ApiError(400, new InvalidRequest({ message: `Missing ${key}` }));
      }

      return encodeURIComponent(value);
    });

    const search = new URLSearchParams();

    if (method === "GET") {
      for (const [key, value] of rest) {
        if (value === null) {
          search.append(key, "");
        } else if (value !== undefined) {
          for (const each of Arr.isArray(value) ? value : [value]) {
            search.append(key, String(each));
          }
        }
      }
    }

    const qs = search.toString();

    const response = await fetch(
      `${base}${path}${qs === "" ? "" : `?${qs}`}`,
      method === "GET"
        ? { method }
        : {
            method,
            body: JSON.stringify(Object.fromEntries(rest)),
            headers: { "content-type": "application/json" },
          },
    );

    if (!response.ok) {
      throw new ApiError(response.status, Option.getOrUndefined(parseJson(await response.text())));
    }

    const type = response.headers.get("content-type") ?? "";

    if (response.status === 204) {
      // SAFETY: a 204 answers only operations whose success schema is Schema.Void, so Output<K> is void.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the operation is chosen at runtime, so its output type cannot follow the status.
      return undefined as Output<K>;
    }

    const body: unknown = type.includes("json") ? await response.json() : await response.blob();

    // SAFETY: the server encodes the body from the operation's success schema, JSON for a schema and bytes for a file.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the body arrives as JSON or bytes from the server, typed by the operation rather than decoded here.
    return body as Output<K>;
  };

  return { run, url: routeUrl };
};

export type Operations = ReturnType<typeof createOperations>;
