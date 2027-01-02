import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  customFrom,
  emptyTable,
  inCustomRange,
  inRange,
  listInput,
  narrowBy,
  NO_STORE,
  OPENING,
  PAGE_SIZE,
  searchesPastRange,
  sortBy,
  storeGroup,
  toggleCheck,
  toggleStore,
} from "./list.ts";
import type { ReceiptList } from "./list.ts";

const TODAY = "2026-11-01";

const base: ReceiptList = inRange(OPENING, 3);

describe("listInput", () => {
  it("opens on every receipt", () => {
    expect(listInput(OPENING, TODAY)).toEqual({ sort: "date", descending: true, limit: 50 });
  });
  it("asks for the range, sorted and limited", () => {
    expect(listInput(base, TODAY)).toEqual({
      from: "2026-08-01",
      sort: "date",
      descending: true,
      limit: 50,
    });
  });
  it("searches all time, whatever the range", () => {
    const input = listInput({ ...base, query: "milk" }, TODAY);
    expect(input).toMatchObject({ query: "milk" });
    expect(input).not.toHaveProperty("from");
    expect(listInput({ ...base, query: "   " }, TODAY)).toHaveProperty("from");
  });
  it("keeps filters in the range", () => {
    expect(listInput({ ...base, filters: { missing: ["unmatched"] } }, TODAY)).toHaveProperty(
      "from",
    );
  });
  it("carries the status flags, stores and search", () => {
    const input = listInput(
      {
        ...base,
        query: "  milk ",
        filters: { missing: ["unmatched", "unapplied"], store: ["p1", NO_STORE] },
      },
      TODAY,
    );

    expect(input).toMatchObject({
      query: "milk",
      unmatched: true,
      unapplied: true,
      payeeIds: ["p1"],
      noStore: true,
    });
    expect(input).not.toHaveProperty("unbalanced");
  });
  it("carries a check", () => {
    expect(listInput({ ...base, check: "old" }, TODAY)).toMatchObject({ check: "old" });
  });
});

describe("narrowing the list", () => {
  const steps: readonly ((list: ReceiptList) => ReceiptList)[] = [
    (list) => inRange(list, 6),
    (list) => inCustomRange(list, { from: "2026-02-01", to: "2026-02-28" }),
    (list) => customFrom(list, TODAY),
    (list) => toggleCheck(list, "old"),
    (list) => toggleStore(list, "hofer"),
    (list) => sortBy(list, "total"),
    (list) => narrowBy(list, { query: "tea" }),
  ];

  it("starts at the first page again, whatever narrowed it", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...steps), { minLength: 1 }), (picked) => {
        let list: ReceiptList = { ...base, limit: 200 };
        for (const step of picked) {
          list = step(list);
        }
        expect(list.limit).toBe(PAGE_SIZE);
      }),
    );
  });
  it("turns each choice off by choosing it again", () => {
    expect(toggleCheck(toggleCheck(OPENING, "off"), "off")).toEqual(OPENING);
    expect(toggleStore(toggleStore(base, null), null).filters).toEqual({ store: [] });
    expect(listInput(toggleStore(base, null), TODAY)).toMatchObject({ noStore: true });
  });
  it("opens a check across the book, with nothing else narrowing it", () => {
    const list = toggleCheck({ ...base, query: "tea", filters: { store: ["a"] } }, "old");
    expect(list).toMatchObject({ months: null, query: "", filters: {} });
    expect(listInput(list, TODAY)).toEqual({
      check: "old",
      sort: "date",
      descending: true,
      limit: PAGE_SIZE,
    });
  });
  it("starts custom dates from the range shown", () => {
    expect(customFrom(base, TODAY).custom).toEqual({ from: "2026-08-01", to: TODAY });
    expect(inRange(customFrom(base, TODAY), 6)).toMatchObject({ custom: null, months: 6 });
  });
  it("sorts money and dates high first, text low first", () => {
    expect(sortBy(base, "total").sort.descending).toBe(true);
    expect(sortBy(base, "store").sort.descending).toBe(false);
  });
  it("offers no store only when a receipt has none", () => {
    const choices = [{ id: "p", name: "Hofer" }];
    expect(storeGroup(choices, false).options).toHaveLength(1);
    expect(storeGroup(choices, true).options.at(-1)?.value).toBe(NO_STORE);
  });
});

describe("searching past the range", () => {
  it("says so only while it does", () => {
    expect(searchesPastRange({ ...base, query: "milk" })).toBe(true);
    expect(searchesPastRange(base)).toBe(false);
    expect(searchesPastRange({ ...base, query: "milk", months: null })).toBe(false);
  });
});

describe("emptyTable", () => {
  it("tells a search of all time from a range", () => {
    expect(emptyTable({ ...base, query: "milk" }, true)).toEqual({
      text: "No receipt matches, in all time.",
      offerAllTime: false,
    });
  });
  it("offers all time when filters find nothing in the range", () => {
    expect(emptyTable({ ...base, check: "off" }, true)).toEqual({
      text: "No receipt matches in this range.",
      offerAllTime: true,
    });
    expect(emptyTable(base, true)).toEqual({
      text: "No receipt in this range.",
      offerAllTime: true,
    });
  });
  it("offers nothing with all time on, or no receipts at all", () => {
    expect(emptyTable(inRange(base, null), true).offerAllTime).toBe(false);
    expect(emptyTable(base, false).offerAllTime).toBe(false);
  });
});
