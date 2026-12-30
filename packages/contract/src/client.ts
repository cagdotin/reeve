// @effect-diagnostics asyncFunction:off globalFetch:off extendsNativeError:off -- The browser calls operations through TanStack Query, which takes a Promise and matches failures with instanceof ApiError.
import type { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Option, Predicate, Schema } from "effect";
import type { Api } from "./api.ts";
import { InvalidRequest } from "./errors/invalid-request.ts";

type Part<S> = [S] extends [never] ? undefined : S extends { readonly Type: infer T } ? T : never;

type RouteOf<E> =
  E extends HttpApiEndpoint.HttpApiEndpoint<
    infer _Name,
    infer Method,
    infer Path,
    infer Params,
    infer Query,
    infer Payload,
    infer _Headers,
    infer SuccessSchema,
    infer ErrorSchema,
    infer _Middleware,
    infer _MiddlewareServices
  >
    ? {
        readonly key: `${Method} ${Path}`;
        readonly params: Part<Params>;
        readonly query: Part<Query>;
        readonly payload: [Payload] extends [never]
          ? undefined
          : Payload extends HttpApiSchema.StreamUint8Array
            ? Blob | ArrayBuffer | Uint8Array<ArrayBuffer>
            : Part<Payload>;
        readonly success: Part<SuccessSchema>;
        readonly error: Part<ErrorSchema>;
        readonly streams: SuccessSchema extends HttpApiSchema.StreamSchema ? true : false;
      }
    : never;

type Routes<A> =
  A extends HttpApi.HttpApi<infer _Id, infer Groups>
    ? RouteOf<HttpApiGroup.Endpoints<Groups>>
    : never;

type KeyOf<Route> = Route extends { readonly key: infer Key extends string } ? Key : never;

export type RouteKey<A = typeof Api> = KeyOf<Routes<A>>;

export type JsonRouteKey<A = typeof Api> = KeyOf<Extract<Routes<A>, { readonly streams: false }>>;

type RouteFor<K, A> = Extract<Routes<A>, { readonly key: K }>;

type Optional<Name extends string, T> = [T] extends [undefined]
  ? unknown
  : Partial<T> extends T
    ? Readonly<Partial<Record<Name, T>>>
    : Readonly<Record<Name, T>>;

export type Input<K extends RouteKey<A>, A = typeof Api> = Optional<
  "params",
  RouteFor<K, A>["params"]
> &
  Optional<"query", RouteFor<K, A>["query"]> &
  Optional<"payload", RouteFor<K, A>["payload"]>;

export type Success<K extends RouteKey<A>, A = typeof Api> = RouteFor<K, A>["success"];

export type ErrorBody<K extends RouteKey<A>, A = typeof Api> = RouteFor<K, A>["error"];

export class ApiError<Body = unknown> extends Error {
  override readonly name = "ApiError";
  readonly status: number;
  readonly body: Body | undefined;
  constructor(status: number, body: Body | undefined) {
    super(
      Predicate.hasProperty(body, "message") ? String(body.message) : `Request failed (${status})`,
    );
    this.status = status;
    this.body = body;
  }
}

type QueryValue = Schema.Json | undefined;

type RequestBody = Blob | ArrayBuffer | Uint8Array<ArrayBuffer> | Schema.Json;

export interface RequestParts {
  readonly params?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, QueryValue>>;
  readonly payload?: RequestBody;
}

const queryValues = (value: QueryValue): string[] => {
  if (value === undefined) {
    return [];
  }

  if (value === null) {
    return [""];
  }

  if (Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value)) {
    return [String(value)];
  }

  return Array.isArray(value)
    ? value.map((each) => (Predicate.isObject(each) ? JSON.stringify(each) : String(each)))
    : [JSON.stringify(value)];
};

export const pathParamProblem = (name: string, value: string): string | undefined =>
  value === "" || value === "." || value === ".."
    ? `The ${name} cannot be ${JSON.stringify(value)}`
    : undefined;

const isBytes = (payload: RequestBody): payload is Blob | ArrayBuffer | Uint8Array<ArrayBuffer> =>
  payload instanceof Blob || payload instanceof ArrayBuffer || payload instanceof Uint8Array;

const requestInit = (method: string, payload: RequestBody | undefined): RequestInit => {
  if (payload === undefined) {
    return { method };
  }

  if (isBytes(payload)) {
    return { method, body: payload, headers: { "content-type": "application/octet-stream" } };
  }

  return { method, body: JSON.stringify(payload), headers: { "content-type": "application/json" } };
};

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Json));

const invalid = (message: string) => new ApiError(400, new InvalidRequest({ message }));

export const createClient = <A = typeof Api>(baseUrl: string) => {
  const base = baseUrl.replace(/\/$/u, "");

  const partsOf = <K extends RouteKey<A>>(input: Input<K, A>): RequestParts =>
    // SAFETY: Input<K, A> is the intersection of the optional params, query and payload parts that RequestParts names, each typed by the route.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Input<K, A> is a conditional type over a generic route, which TypeScript cannot read fields from.
    input as RequestParts;

  const urlOf = (key: string, { params, query }: RequestParts): string => {
    const path = key
      .slice(key.indexOf(" ") + 1)
      .replaceAll(/:(?<name>\w+)/gu, (_, name: string) => {
        const value = params?.[name];

        if (value === undefined) {
          throw invalid(`Missing ${name}`);
        }

        const problem = pathParamProblem(name, value);

        if (problem !== undefined) {
          throw invalid(problem);
        }

        return encodeURIComponent(value);
      });

    const search = new URLSearchParams();

    for (const [name, value] of Object.entries(query ?? {})) {
      for (const each of queryValues(value)) {
        search.append(name, each);
      }
    }

    const qs = search.toString();

    return `${base}${path}${qs === "" ? "" : `?${qs}`}`;
  };

  const url = <K extends RouteKey<A>>(key: K, input: Input<K, A>): string =>
    urlOf(key, partsOf(input));

  const send = async (key: string, parts: RequestParts): Promise<Schema.Json | undefined> => {
    const response = await fetch(
      urlOf(key, parts),
      requestInit(key.slice(0, key.indexOf(" ")), parts.payload),
    );

    const body =
      response.status === 204 ? undefined : Option.getOrUndefined(parseJson(await response.text()));

    if (!response.ok) {
      throw new ApiError(response.status, body);
    }

    return body;
  };

  const request = async <K extends JsonRouteKey<A>>(
    key: K,
    input: Input<K, A>,
  ): Promise<Success<K, A>> => {
    const body = await send(key, partsOf(input));

    // SAFETY: a successful response carries the route's success body, which the server encodes from the route's success schema.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the body arrives as JSON from the server, typed by the route rather than decoded here.
    return body as Success<K, A>;
  };

  return { url, request, send };
};

export type Client<A = typeof Api> = ReturnType<typeof createClient<A>>;
