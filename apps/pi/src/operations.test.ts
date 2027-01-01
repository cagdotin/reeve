import { describe, expect, it } from "vitest";
import { availableCatalog, pathParams } from "@reeve/contract/catalog";
import { requestOf, resolver, UnsafeRequestError } from "./operations.ts";
import type { ReeveOperation } from "./operations.ts";

const operation = (name: string, method: string, path: string): ReeveOperation => ({
  name,
  method,
  path,
  description: "",
  readonly: method === "GET",
  destructive: false,
  inBook: path.includes(":book"),
  input: {},
});

const LIST = operation("list_payees", "GET", "/books/:book/payees");

const ACTIVITY = operation("payee_activity", "GET", "/books/:book/payees/activity");

const ONE = operation("get_payee", "GET", "/books/:book/payees/:id");

const REMOVE = operation("delete_payee", "DELETE", "/books/:book/payees/:id");

const ADD = operation("create_payee", "POST", "/books/:book/payees");

const resolve = resolver([LIST, ONE, ACTIVITY, REMOVE, ADD]);

const nameAt = (method: string, path: string) => resolve(method, path)?.operation.name;

describe("the operation a request asks for", () => {
  it("is told by method and path, the exact path before one with an id", () => {
    expect(nameAt("GET", "/books/home/payees")).toBe("list_payees");
    expect(nameAt("GET", "/books/home/payees/activity")).toBe("payee_activity");
    expect(nameAt("GET", "/books/home/payees/p1")).toBe("get_payee");
    expect(nameAt("DELETE", "/books/home/payees/p1")).toBe("delete_payee");
  });

  it.each([
    ["an unknown path", "/books/home/secrets"],
    ["a path that climbs", "/books/home/payees/.."],
    ["a path that climbs in code", "/books/home/payees/%2E%2E"],
    ["an empty part", "/books//payees"],
    ["a malformed code", "/books/%E0%A4%A/payees"],
  ])("is nothing for %s", (_name, path) => {
    expect(resolve("GET", path)).toBeUndefined();
  });

  it("is asked at the path it was judged by", () => {
    expect(resolve("GET", "/books/home/payees/a%2Fb%3Fc")?.path).toBe(
      "/books/home/payees/a%2Fb%3Fc",
    );
  });
});

describe("the request an agent's input makes", () => {
  it("puts ids in the path and the rest in the query or the body", () => {
    expect(
      requestOf(LIST, { book: "my book", tags: ["a", "b"], closed: true, text: null }, resolve),
    ).toEqual({ path: "/books/my%20book/payees?tags=a&tags=b&closed=true&text=", body: null });
    expect(requestOf(REMOVE, { book: "b", id: "p/1" }, resolve)).toEqual({
      path: "/books/b/payees/p%2F1",
      body: null,
    });
    expect(requestOf(ADD, { book: "b", amount: 5 }, resolve)).toEqual({
      path: "/books/b/payees",
      body: '{"amount":5}',
    });
  });
});

const inputFor = (each: ReeveOperation, name: string, value: string) => ({
  ...Object.fromEntries(
    pathParams({ method: "GET", path: `/${each.path.slice(1)}` }).map((other) => [other, "x1"]),
  ),
  [name]: value,
});

describe("an id an agent makes up", () => {
  const offered = Object.entries(availableCatalog()).map(([name, { http }]) =>
    operation(name, http.method, http.path),
  );
  const real = resolver(offered);
  const aimed = offered.flatMap((each) =>
    pathParams({ method: "GET", path: `/${each.path.slice(1)}` }).map((name) => ({ each, name })),
  );
  it.each(["", ".", ".."])("is refused in every path when it is %j", (value) => {
    expect(aimed.length).toBeGreaterThan(150);
    for (const { each, name } of aimed) {
      expect(
        () => requestOf(each, inputFor(each, name, value), real),
        `${each.name} ${name}`,
      ).toThrow(UnsafeRequestError);
    }
  });

  it.each(["a/b", "%2e%2e", "..%2F..", "a?b#c", "\\..\\.."])(
    "reaches the operation asked for and no other when it is %j",
    (value) => {
      for (const { each, name } of aimed) {
        const { path } = requestOf(each, inputFor(each, name, value), real);
        const { pathname } = new URL(path, "http://127.0.0.1:1/api");
        expect(real(each.method, pathname)?.operation.name, `${each.name} ${name}`).toBe(each.name);
      }
    },
  );

  it("cannot climb from one operation into another", () => {
    const restore = offered.find(({ name }) => name === "restore_schedule");
    const reset = offered.find(({ name }) => name === "reset_hold");
    expect(() => restore && requestOf(restore, { book: ".", id: ".." }, real)).toThrow(
      UnsafeRequestError,
    );
    expect(() => reset && requestOf(reset, { book: ".", month: ".." }, real)).toThrow(
      UnsafeRequestError,
    );
  });
});
