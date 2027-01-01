import { arr, bool, obj, str } from "@earendil-works/pi-roam/v1";
import type { JsonValue, Static } from "@earendil-works/pi-roam/v1";
import { AnyJson } from "./parsed.ts";
import type { OperationInput } from "./policy.ts";

const ReeveOperationSchema = obj({
  name: str(),
  description: str(),
  method: str(),
  path: str(),
  readonly: bool(),
  destructive: bool(),
  inBook: bool(),
  input: AnyJson,
});

export type ReeveOperation = Static<typeof ReeveOperationSchema>;

const CatalogSchema = obj({
  contract: str(),
  web: str(),
  operations: arr(ReeveOperationSchema),
});

export type Catalog = Static<typeof CatalogSchema>;

export { CatalogSchema as Catalog };

export interface Route {
  readonly operation: ReeveOperation;
  readonly path: string;
}

const PARAMETER = /^:(?<name>.+)$/u;

const CLIMBS = new Set(["", ".", ".."]);

const parameterOf = (segment: string) => PARAMETER.exec(segment)?.groups?.name;

const segmentsOf = (path: string) => path.split("/").slice(1);

const decoded = (segment: string) => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return "";
  }
};

const literals = (operation: ReeveOperation) =>
  segmentsOf(operation.path).filter((segment) => parameterOf(segment) === undefined).length;

const fits = (pattern: readonly string[], asked: readonly string[]) =>
  pattern.length === asked.length &&
  pattern.every((segment, at) =>
    parameterOf(segment) === undefined ? segment === asked[at] : !CLIMBS.has(asked[at] ?? ""),
  );

const rebuilt = (segments: readonly string[]) =>
  segments.map((segment) => `/${encodeURIComponent(segment)}`).join("");

export const resolver = (operations: readonly ReeveOperation[]) => {
  const mostExactFirst = operations.toSorted((a, b) => literals(b) - literals(a));
  return (method: string, path: string): Route | undefined => {
    const asked = segmentsOf(path).map(decoded);
    const operation = mostExactFirst.find(
      (each) => each.method === method && fits(segmentsOf(each.path), asked),
    );
    return operation === undefined ? undefined : { operation, path: rebuilt(asked) };
  };
};

const textOf = (value: JsonValue) =>
  value instanceof Object ? JSON.stringify(value) : String(value ?? "");

const queryOf = (input: readonly (readonly [string, JsonValue])[]) =>
  new URLSearchParams(
    input.flatMap(([name, value]) =>
      (Array.isArray(value) ? value : [value]).map((each) => [name, textOf(each)]),
    ),
  );

const DEFAULT_BOOK = "~";

export const requestOf = (operation: ReeveOperation, input: OperationInput) => {
  const inPath = new Set(
    segmentsOf(operation.path).flatMap((segment) => parameterOf(segment) ?? []),
  );
  const path = rebuilt(
    segmentsOf(operation.path).map((segment) => {
      const name = parameterOf(segment);
      return name === undefined
        ? segment
        : textOf(input[name] ?? (name === "book" ? DEFAULT_BOOK : ""));
    }),
  );
  const rest = Object.entries(input).filter(([name]) => !inPath.has(name));
  if (operation.method === "GET") {
    const query = queryOf(rest);
    return { path: query.size === 0 ? path : `${path}?${query}`, body: null };
  }
  return { path, body: rest.length === 0 ? null : JSON.stringify(Object.fromEntries(rest)) };
};
