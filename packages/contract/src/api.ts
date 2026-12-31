import { Array as Arr, Schema, SchemaAST, SchemaTransformation } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { catalog, INPUT_PARSE_OPTIONS, pathParams } from "./catalog.ts";
import type { Operation } from "./catalog.ts";
import { BookChange, wireErrorsOf } from "./domain.ts";
import { Validation } from "./validation.ts";
import type { WireError } from "./domain.ts";

type PathParamNames<Path extends string> = Path extends `${string}:${infer Name}/${infer Rest}`
  ? Name | PathParamNames<`/${Rest}`>
  : Path extends `${string}:${infer Name}`
    ? Name
    : never;

type ParamsOf<Op extends Operation> = [PathParamNames<Op["http"]["path"]>] extends [never]
  ? never
  : Schema.Struct<Readonly<Record<PathParamNames<Op["http"]["path"]>, Schema.String>>>;

type RestOf<Op extends Operation> =
  Omit<Op["input"]["fields"], PathParamNames<Op["http"]["path"]>> extends infer Rest extends
    Schema.Struct.Fields
    ? [keyof Rest] extends [never]
      ? never
      : Schema.Struct<Rest>
    : never;

export type OperationEndpoint<
  Name extends string,
  Op extends Operation,
> = HttpApiEndpoint.HttpApiEndpoint<
  Name,
  Op["http"]["method"],
  Op["http"]["path"],
  ParamsOf<Op>,
  Op["http"]["method"] extends "GET" ? RestOf<Op> : never,
  Op["http"]["method"] extends "GET" ? never : RestOf<Op>,
  never,
  Op["success"] extends Schema.Top ? Op["success"] : HttpApiSchema.StreamUint8Array,
  WireError<Op["error"]>
>;

const isNullable = (ast: SchemaAST.AST) =>
  SchemaAST.isUnion(ast) && ast.types.some((member) => SchemaAST.isNull(member));

const nullAsEmpty = (field: Schema.Constraint): Schema.Constraint => {
  if (!isNullable(field.ast)) {
    return field;
  }
  const optional = field.ast.context?.isOptional === true;
  const inner =
    optional && "schema" in field && Schema.isSchema(field.schema) ? field.schema : field;

  // SAFETY: isNullable checked that the field is a union with null, and query fields are strings, so its encoded side is string | null.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a catalog field is typed Schema.Top, which cannot carry the string | null encoding isNullable checked.
  const value = inner as Schema.Codec<string | null, string | null>;
  const query = Schema.String.pipe(
    Schema.decodeTo(
      value,
      SchemaTransformation.transform({
        decode: (text: string) => (text === "" ? null : text),
        encode: (each: string | null) => each ?? "",
      }),
    ),
  ).annotate(field.ast.annotations ?? {});
  return optional ? Schema.optionalKey(query) : query;
};

interface EndpointOptions {
  readonly params?: Schema.Struct.Fields;
  readonly query?: Schema.Top;
  readonly payload?: Schema.Top;
  readonly success: Schema.Top;
  readonly error: Schema.Top[];
}

type MakeEndpoint = (name: string, path: string, options: EndpointOptions) => HttpApiEndpoint.Top;

const endpointOptions = (operation: Operation, inPath: readonly string[]): EndpointOptions => {
  const entries = Object.entries(operation.input.fields);
  const params = Object.fromEntries(
    entries
      .filter(([key]) => inPath.includes(key))
      .map(([key, field]) => [key, field.ast.context?.isOptional === true ? Schema.String : field]),
  );
  const rest = entries.filter(([key]) => !inPath.includes(key));
  const isGet = operation.http.method === "GET";
  const options: EndpointOptions = {
    success: Schema.isSchema(operation.success)
      ? operation.success
      : HttpApiSchema.StreamUint8Array(),
    error: wireErrorsOf(operation.error),
  };
  const withParams = inPath.length === 0 ? options : { ...options, params };
  if (rest.length === 0) {
    return withParams;
  }
  if (isGet) {
    return {
      ...withParams,
      query: Schema.Struct(
        Object.fromEntries(rest.map(([key, field]) => [key, nullAsEmpty(field)])),
      ),
    };
  }
  return { ...withParams, payload: Schema.Struct(Object.fromEntries(rest)) };
};

const operationEndpoint = (name: string, operation: Operation) => {
  // SAFETY: every catalog operation names an HTTP method and a `/`-rooted path, and endpointOptions builds the options make takes.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- make is generic in each endpoint's literal path and schemas, which a catalog walked at runtime cannot name.
  const make = HttpApiEndpoint.make(operation.http.method) as unknown as MakeEndpoint;
  return make(name, operation.http.path, endpointOptions(operation, pathParams(operation.http)));
};

export type OperationEndpoints<Ops extends Record<string, Operation>> = {
  readonly [Name in keyof Ops & string]: OperationEndpoint<Name, Ops[Name]>;
}[keyof Ops & string];

export const operationsGroup = <const Ops extends Record<string, Operation>>(
  operations: Ops,
): HttpApiGroup.HttpApiGroup<"operations", OperationEndpoints<Ops>> => {
  const endpoints = Object.entries(operations).map(([name, operation]) =>
    operationEndpoint(name, operation),
  );
  if (!Arr.isArrayNonEmpty(endpoints)) {
    throw new RangeError("operationsGroup needs at least one operation");
  }

  // SAFETY: operationEndpoint builds each endpoint from its operation, which is what OperationEndpoint<Name, Op> computes at the type level.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the group is assembled from a catalog walked at runtime, so its endpoint union exists only at the type level.
  return HttpApiGroup.make("operations").add(...endpoints) as never;
};

const CapabilitiesSchema = Schema.Struct({
  operations: Schema.Boolean.annotate({
    description:
      "Every available catalog operation is served at its catalog path under /api. Without it, a client runs the engine in-process.",
  }),
  mcp: Schema.Boolean.annotate({
    description:
      "MCP over streamable HTTP at /mcp. Without it, an agent runs `reeve mcp` over stdio.",
  }),
  openapi: Schema.Boolean.annotate({
    description:
      "The API's OpenAPI document at /api/openapi.json. Without it, a client that is not written in TypeScript has no generated schema.",
  }),
}).annotate({
  description:
    "What a client can rely on this server for. A flag an older server lacks reads as false; each description says what a client does then.",
});

export type Capabilities = typeof CapabilitiesSchema.Type;

export { CapabilitiesSchema as Capabilities };

const HealthSchema = Schema.Struct({
  version: Schema.String.annotate({
    description: "The build of the server, to show and to diagnose with.",
  }),
  contract: Schema.String.annotate({
    description:
      "What the server and a client send each other. A client with another contract does not use the server.",
  }),
  capabilities: CapabilitiesSchema,
});

export type Health = typeof HealthSchema.Type;

export { HealthSchema as Health };

const ChangeEvent = Schema.Struct({
  event: Schema.Literal("change"),
  data: Schema.fromJsonString(BookChange),
});

const PingEvent = Schema.Struct({
  event: Schema.Literal("ping"),
  data: Schema.Literal(""),
}).annotate({
  description:
    "Sent when the stream opens, so the browser sees it open, and every 25 s to keep it open.",
});

const AppGroupDefinition = HttpApiGroup.make("app").add(
  HttpApiEndpoint.get("health", "/health", { success: HealthSchema }),
  HttpApiEndpoint.get("connection", "/connection", {
    success: Schema.Struct({ url: Schema.String, mcpUrl: Schema.String }),
  }),
  HttpApiEndpoint.get("events", "/events", {
    success: HttpApiSchema.StreamSse({ events: Schema.Union([ChangeEvent, PingEvent]) }),
  }),
);

export type AppGroup = typeof AppGroupDefinition;

export { AppGroupDefinition as AppGroup };

export { Validation } from "./validation.ts";

export const makeApi = <const Ops extends Record<string, Operation>>(operations: Ops) =>
  HttpApi.make("reeve")
    .add(operationsGroup(operations))
    .add(AppGroupDefinition)
    .middleware(Validation)
    .annotate(HttpApi.ParseOptions, { errors: "all" })
    .annotate(HttpApi.ParamsParseOptions, INPUT_PARSE_OPTIONS)
    .annotate(HttpApi.QueryParseOptions, INPUT_PARSE_OPTIONS)
    .annotate(HttpApi.PayloadParseOptions, INPUT_PARSE_OPTIONS)
    .prefix("/api");

export type ServedApi<Ops extends Record<string, Operation> = Record<string, Operation>> =
  ReturnType<typeof makeApi<Ops>>;

export class Api extends makeApi(catalog) {}
