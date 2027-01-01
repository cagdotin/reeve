import type { ImportPreview } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import {
  columnOf,
  dateOrders,
  duplicatesIn,
  errorWords,
  IMPORT_FIELDS,
  importedToast,
  rowsToImport,
  withColumn,
} from "./import-file.ts";

const line = (
  index: number,
  status: ImportPreview["rows"][number]["status"],
): ImportPreview["rows"][number] => ({
  index,
  status,
  date: "2026-11-02",
  amount: -100 * index,
  payee: "Spar",
  importedPayee: "SPAR 1",
  notes: null,
  category: null,
  categoryName: null,
  importedId: null,
  cleared: true,
  match: null,
  mayBeHere: false,
});

const preview = (fields: Partial<ImportPreview> = {}): ImportPreview => ({
  fileType: "csv",
  columns: ["When", "Who"],
  mapping: null,
  dateFormat: null,
  dateFormatChoices: [],
  rows: [line(1, "new"), line(2, "duplicate"), line(3, "update")],
  errors: [],
  ...fields,
});

const offeredOrders = (fields: Partial<ImportPreview>) =>
  dateOrders(preview(fields)).map(({ value }) => value);

describe("importing a bank file", () => {
  it("leaves out what is already there until a person says otherwise", () => {
    const skipped = duplicatesIn(preview());
    assert.deepStrictEqual(skipped, [2]);
    assert.deepStrictEqual(
      rowsToImport(preview(), skipped).map(({ amount, skip }) => [amount, skip]),
      [
        [-100, false],
        [-200, true],
        [-300, false],
      ],
    );
    assert.notProperty(rowsToImport(preview(), skipped)[0], "status");
  });

  it("shows a chosen column over the detected one, and forgets it again", () => {
    const [date] = IMPORT_FIELDS;
    const chosen = withColumn({ flipAmount: true }, "dateField", "When");
    assert.isDefined(date);
    if (date !== undefined) {
      assert.strictEqual(columnOf(chosen, preview(), date), "When");
      assert.strictEqual(columnOf({}, preview(), date), "__none__");
    }
    assert.deepStrictEqual(withColumn(chosen, "dateField", "__none__"), { flipAmount: true });
  });

  it("offers only the date orders the file fits when it asks for one", () => {
    assert.deepStrictEqual(offeredOrders({ dateFormatChoices: ["mm dd yyyy", "dd mm yyyy"] }), [
      "mm dd yyyy",
      "dd mm yyyy",
    ]);
    assert.lengthOf(offeredOrders({ dateFormat: "yyyy mm dd" }), 6);
  });

  it("names the first three rows it could not read", () => {
    const errors = [0, 1, 2, 3].map((index) => ({ index, message: "no date" }));
    assert.isNull(errorWords(preview()));
    assert.strictEqual(
      errorWords(preview({ errors })),
      "4 rows could not be read: row 1: no date; row 2: no date; row 3: no date",
    );
  });
});

describe("the word after an import", () => {
  it("is a warning that names the rows which may already be here", () => {
    assert.deepStrictEqual(importedToast(2, 0, "2 new rows may already be here"), {
      type: "warning",
      title: "Imported 2 new, updated 0",
      description: "2 new rows may already be here",
    });
    assert.strictEqual(importedToast(1, 0, null).type, "success");
  });
});
