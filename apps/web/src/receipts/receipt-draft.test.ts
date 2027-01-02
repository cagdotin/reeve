import { describe, expect, it } from "vitest";
import { book } from "#testing/fixtures";
import { isReceiptEdited, receiptChanges, receiptProblem } from "./receipt-draft.ts";

const opened = {
  store: "REWE Markt GmbH",
  payeeId: "p1",
  date: "2026-10-10",
  time: "",
  total: "10.00",
  notes: "",
};

describe("a receipt's draft", () => {
  it("saves only what was changed", () => {
    expect(isReceiptEdited(opened, opened)).toBe(false);
    expect(receiptChanges(book, opened, opened)).toEqual({});
    expect(
      receiptChanges(book, { ...opened, time: "18:04", total: "12.50", notes: " party " }, opened),
    ).toEqual({ time: "18:04", total: 1250, notes: "party" });
  });
  it("names a picked payee by id, and a typed one by name", () => {
    expect(receiptChanges(book, { ...opened, store: "REWE", payeeId: "p2" }, opened)).toEqual({
      payeeId: "p2",
    });
    expect(receiptChanges(book, { ...opened, store: "Billa", payeeId: null }, opened)).toEqual({
      payee: "Billa",
    });
    expect(receiptChanges(book, { ...opened, store: "", payeeId: null }, opened)).toEqual({
      payee: null,
    });
  });
  it("needs a day and a total that is not zero", () => {
    expect(receiptProblem(book, opened)).toBeNull();
    expect(receiptProblem(book, { ...opened, total: "0" })).not.toBeNull();
    expect(receiptProblem(book, { ...opened, date: "" })).not.toBeNull();
  });
});
