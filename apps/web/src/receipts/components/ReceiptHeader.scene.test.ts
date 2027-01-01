import { describe, it } from "@effect/vitest";
import type { Receipt } from "@reeve/contract/catalog";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { writeAt } from "#api/book-data";
import { UpdateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { book } from "#testing/fixtures";
import { ReceiptHeader } from "./ReceiptHeader.ts";
import { StorePicker, StorePickerEvents } from "./StorePicker.ts";

const receipt: Receipt = {
  id: "r1",
  payeeId: "p1",
  payee: "REWE Markt GmbH",
  printedStore: "REWE Markt GmbH",
  date: "2026-10-10",
  time: null,
  total: 1000,
  notes: null,
  externalId: null,
  createdAt: 0,
  duplicates: [],
  lines: [],
  adjustments: [],
  payments: [],
  photos: [],
  status: {
    itemsTotal: 0,
    adjustmentsTotal: 0,
    expectedTotal: 0,
    difference: 1000,
    balanced: false,
    paidAmount: 0,
    matched: false,
    categorized: false,
    applied: false,
    lineCount: 0,
    unassignedLines: 0,
    uncategorizedLines: 0,
  },
  autoApplied: false,
  warnings: [],
};

describe("ReceiptHeader", () => {
  it.effect("gives the receipt the payee picked, which leaves its printed store alone", () =>
    Effect.gen(function* picks() {
      const scene = yield* HtmlScene.make(ReceiptHeader, { receipt });
      scene
        .shared(OpenBook, book)
        .childEmit(StorePicker, StorePickerEvents.Updated({ text: "REWE", payeeId: "p2" }))
        .expectExact(UpdateReceipt.make(writeAt(book, "r1", { payeeId: "p2" })))
        .resolve(UpdateReceipt, Component.noop);
    }),
  );
});
