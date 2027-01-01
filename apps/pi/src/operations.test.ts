import { describe, expect, it } from "vitest";
import { requestOf, resolver } from "./operations.ts";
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

const resolve = resolver([LIST, ONE, ACTIVITY, REMOVE]);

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
      requestOf(LIST, { book: "my book", tags: ["a", "b"], closed: true, text: null }),
    ).toEqual({ path: "/books/my%20book/payees?tags=a&tags=b&closed=true&text=", body: null });
    expect(requestOf(REMOVE, { book: "b", id: "p/1" })).toEqual({
      path: "/books/b/payees/p%2F1",
      body: null,
    });
    expect(requestOf(operation("x", "POST", "/books/:book/x"), { book: "b", amount: 5 })).toEqual({
      path: "/books/b/x",
      body: '{"amount":5}',
    });
  });
});
