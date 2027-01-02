import { describe, it } from "@effect/vitest";
import type { Receipt } from "@reeve/contract/catalog";
import { Effect } from "effect";
import { Component, Router } from "effect/ui";
import { Story } from "effect/ui/testing";
import { TryCreateReceipt } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { goToRoute } from "#navigation";
import { Pane, PaneMessage } from "#pane/components/Pane";
import { AppRoute } from "#routes";
import { book, pane } from "#testing/fixtures";
import { fileKey } from "../photos.ts";
import { AttachPhotos } from "../services/AttachPhotos.ts";
import { NewReceiptMessage, NewReceiptNoDeps } from "./NewReceipt.ts";

const source = {
  transactionId: "t1",
  date: "2026-10-10",
  payeeId: "p1",
  payee: "Bakery",
  amount: -820,
};

const receipt: Receipt = {
  id: "r1",
  payeeId: "p1",
  payee: "Bakery",
  printedStore: null,
  date: "2026-10-10",
  time: null,
  total: 820,
  paidOutside: null,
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
    difference: 820,
    balanced: false,
    paidAmount: 820,
    matched: true,
    categorized: false,
    applied: false,
    lineCount: 0,
    unassignedLines: 0,
    uncategorizedLines: 0,
  },
  autoApplied: false,
  warnings: [],
};

describe("NewReceipt", () => {
  it.effect("attaches the photos chosen, then opens the receipt", () =>
    Effect.gen(function* attaches() {
      const front = new File(["a"], "front.heic");
      const wrong = new File(["b"], "wrong.png");
      const story = yield* Story.make(NewReceiptNoDeps, { source });
      story
        .shared(OpenBook, book)
        .shared(Pane, pane)
        .send(NewReceiptMessage.ChoseFiles({ files: [front] }))
        .send(NewReceiptMessage.ChoseFiles({ files: [front, wrong] }))
        .send(NewReceiptMessage.ClickedRemoveFile({ key: fileKey(wrong) }))
        .send(NewReceiptMessage.RequestedSave())
        .sent(Pane, PaneMessage.StartedSave())
        .resolve(TryCreateReceipt, { receipt, created: true, suggestions: [] })
        .expectExact(AttachPhotos.make({ book: "b1", receipt: "r1", files: [front] }))
        .resolve(AttachPhotos, Component.noop)
        .sent(Pane, PaneMessage.SucceededSave())
        .expectExact(goToRoute(AppRoute.Receipt({ params: { receipt: "r1" } })))
        .resolve(Router.Push, "navigated");
    }),
  );

  it.effect("does not open the receipt when saving was asked for to go elsewhere", () =>
    Effect.gen(function* goesElsewhere() {
      const story = yield* Story.make(NewReceiptNoDeps, { source });
      story
        .shared(OpenBook, book)
        .shared(Pane, { ...pane, asking: true })
        .send(NewReceiptMessage.RequestedSave())
        .sent(Pane, PaneMessage.StartedSave())
        .resolve(TryCreateReceipt, { receipt, created: true, suggestions: [] })
        .resolve(AttachPhotos, Component.noop)
        .sent(Pane, PaneMessage.SucceededSave());
    }),
  );
});
