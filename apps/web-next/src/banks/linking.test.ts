import { assert, describe, it } from "@effect/vitest";
import { feedTargets, linkRequests } from "./linking.ts";
import { connection, link } from "./testing/fixtures.ts";

const choice = { target: "new", name: "Rainy day", onBudget: false, historyStart: "" };

describe("linking a consent's accounts", () => {
  it("asks for nothing until an account has a place to go", () => {
    assert.deepStrictEqual(linkRequests(connection, [], {}), []);
  });

  it("creates a new account by name, and links an existing one by id", () => {
    assert.deepStrictEqual(
      linkRequests(connection, [], {
        giro: { ...choice, target: "a9", historyStart: "2026-10-01" },
        savings: choice,
      }),
      [
        {
          connection: "c1",
          providerAccount: "giro",
          account: "a9",
          historyStart: "2026-10-01",
        },
        { connection: "c1", providerAccount: "savings", name: "Rainy day", onBudget: false },
      ],
    );
  });

  it("never links an account twice", () => {
    assert.deepStrictEqual(linkRequests(connection, [link], { giro: choice }), []);
  });

  it("offers open accounts no bank feeds yet", () => {
    const accounts = [
      { id: "a1", name: "Everyday", closed: false },
      { id: "a2", name: "Cash", closed: false },
      { id: "a3", name: "Old", closed: true },
    ];

    assert.deepStrictEqual(
      feedTargets(accounts, [link]).map(({ label }) => label),
      ["Leave out", "A new account", "Cash"],
    );
  });
});
