import * as fc from "fast-check";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { AppRoute } from "#routes";
import { inCustomRange, inRange, narrowBy, OPENING, toggleCheck, toggleStore } from "./list.ts";
import type { ReceiptList } from "./list.ts";
import { listFrom, receiptsAt } from "./search.ts";

const printed = (list: ReceiptList) => decodeURIComponent(AppRoute.print(receiptsAt(list)));

const isReceipts = AppRoute.isAnyOf(["Receipts"]);

const readBack = (list: ReceiptList) =>
  Option.map(AppRoute.parse(AppRoute.print(receiptsAt(list))), (route) =>
    isReceipts(route) ? listFrom(route.search, list) : null,
  );

const steps: readonly ((list: ReceiptList) => ReceiptList)[] = [
  (list) => inRange(list, 6),
  (list) => inRange(list, 3),
  (list) => inRange(list, null),
  (list) => inCustomRange(list, { from: "2026-02-01", to: "2026-02-28" }),
  (list) => inCustomRange(list, { from: "", to: "" }),
  (list) => toggleCheck(list, "old"),
  (list) => toggleStore(list, "p1"),
  (list) => toggleStore(list, null),
  (list) => narrowBy(list, { filters: { missing: ["unmatched"] } }),
];

const settled = (list: ReceiptList) => ({
  ...list,
  months: list.custom === null ? list.months : OPENING.months,
  filters: Object.fromEntries(Object.entries(list.filters).filter(([, ids]) => ids.length > 0)),
});

describe("the receipts' address", () => {
  it("is plain when nothing narrows the list", () => {
    expect(printed(OPENING)).toBe("/receipts");
  });
  it("names a check across the book", () => {
    expect(printed(toggleCheck(OPENING, "possible_duplicate"))).toBe(
      "/receipts?check=possible_duplicate",
    );
  });
  it("keeps what is typed or sorted out", () => {
    expect(printed({ ...OPENING, query: "milk", limit: 200 })).toBe("/receipts");
  });
  it("gives back the list it was made from, whatever narrowed it", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...steps)), (picked) => {
        let list = OPENING;
        for (const step of picked) {
          list = step(list);
        }
        expect(readBack(list)).toEqual(Option.some(settled(list)));
      }),
    );
  });
  it("drops what does not read", () => {
    expect(
      Option.map(AppRoute.parse("/receipts?check=nonsense&range=soon&from=x"), (route) =>
        isReceipts(route) ? receiptsAt(listFrom(route.search, OPENING)) : null,
      ),
    ).toEqual(Option.some(receiptsAt(OPENING)));
  });
});
