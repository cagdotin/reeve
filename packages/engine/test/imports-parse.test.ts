import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { looselyParseAmount, ofxAmountReader } from "../src/imports/amounts.ts";
import { parseDate } from "../src/imports/fields.ts";
import { html2Plain } from "../src/imports/parse/ofx.ts";
import { titleCase } from "../src/imports/title.ts";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";
import actualSnapshots from "./fixtures/actual-snapshots.json" with { type: "json" };

const fixture = (name: string) => `${import.meta.dirname}/fixtures/${name}`;

let s: Scratch;

let book: string;

let account: string;

const openAccount = Effect.fnUntraced(function* openAccount() {
  s = yield* scratch;
  book = (yield* s.call("create_book", { name: "Test" })).id;
  account = (yield* s.call("create_account", { book, name: "Checking" })).id;
});

const preview = (input: Partial<BookInput<"preview_import">>) =>
  s.call("preview_import", { book, ...input });

const importFile = Effect.fnUntraced(function* importFile(
  name: string,
  options: Partial<BookInput<"import_transactions">> = {},
) {
  yield* s.call("import_transactions", {
    book,
    account,
    path: fixture(name),
    derivePayees: false,
    ...options,
  });
  const page = yield* s.call("list_transactions", { book, account });
  return yield* Effect.forEach(
    page.rows,
    Effect.fnUntraced(function* importedRow(row) {
      const tx = yield* s.call("get_transaction", { book, id: row.transactionId });
      return {
        date: row.date,
        amount: row.amount,
        importedId: present(tx.postings.find((posting) => posting.accountId === account))
          .importedId,
        importedPayee: tx.importedPayee,
        notes: tx.notes,
      };
    }),
    { concurrency: "unbounded" },
  );
});

interface ImportedRow {
  readonly date: string;
  readonly amount: number;
  readonly importedId: string | null;
  readonly importedPayee: string | null;
  readonly notes: string | null;
}

const snapshots = new Map<string, readonly ImportedRow[]>(Object.entries(actualSnapshots));

const byKey = (rows: readonly ImportedRow[]) =>
  rows.toSorted((a, b) =>
    JSON.stringify([a.date, a.amount, a.importedId, a.importedPayee]).localeCompare(
      JSON.stringify([b.date, b.amount, b.importedId, b.importedPayee]),
    ),
  );

const actual = (name: string) => byKey(present(snapshots.get(name)));

describe("html2Plain", () => {
  it("leaves regular text", () => {
    expect(html2Plain("Hello, world!")).toBe("Hello, world!");
    expect(html2Plain("Hello, <b>world</b>!")).toBe("Hello, <b>world</b>!");
  });
  it("unescapes brackets", () => {
    expect(html2Plain("Hello, &lt;world&gt;!")).toBe("Hello, <world>!");
  });
  it("unescapes apostrophes", () => {
    expect(html2Plain("Hello, &#39;world&#39;!")).toBe("Hello, 'world'!");
  });
  it("unescapes quotes", () => {
    expect(html2Plain("Hello, &quot;world&quot;!")).toBe('Hello, "world"!');
  });
  it("unescapes ampersands", () => {
    expect(html2Plain("Hello, &amp;world&amp;!")).toBe("Hello, &world&!");
    expect(html2Plain("Hello, &#038;world&#038;!")).toBe("Hello, &world&!");
  });
  it("does not unescape twice", () => {
    expect(html2Plain("Hello, &amp;#038;world&amp;#038;!")).toBe("Hello, &#038;world&#038;!");
    expect(html2Plain("Hello, &#038;amp;world&#038;amp;!")).toBe("Hello, &amp;world&amp;!");
    expect(html2Plain("Hello, &amp;quot;world&amp;quot;!")).toBe("Hello, &quot;world&quot;!");
  });
});

describe("date parsing", () => {
  const invalidInputs: [unknown, Parameters<typeof parseDate>[1]][] = [
    ["", "yyyy mm dd"],
    [null, "yyyy mm dd"],
    [42, "yyyy mm dd"],
    [{}, "yyyy mm dd"],
    [[], "yyyy mm dd"],
    ["Decimal 24 2020", "mm dd yyyy"],
    ["24 aDec 2020", "dd mm yyyy"],
    ["invalid", "yyyy mm dd"],
    ["12 24 20", "mm dd yyyy"],
    ["20 12 24", "yyyy mm dd"],
    ["2020 12 24", "yy mm dd"],
    ["12 24 2020", "mm dd yy"],
    ["12 00 2020", "mm dd yyyy"],
    ["12 32 2020", "mm dd yyyy"],
    ["13 24 2020", "mm dd yyyy"],
    ["00 24 2020", "mm dd yyyy"],
    ["02 30 2020", "mm dd yyyy"],
    ["04 31 2020", "mm dd yyyy"],
    ["06 31 2020", "mm dd yyyy"],
    ["09 31 2020", "mm dd yyyy"],
    ["11 31 2020", "mm dd yyyy"],
    ["2046 31 2020", "mm dd yyyy"],
    ["2011 31 2020", "mm dd yy"],
    ["2020", "mm dd yy"],
    ["6 Dec 2020", "mm dd yyyy"],
    ["Dec 6, 2020", "dd mm yyyy"],
    ["20110112", "dd mm yyyy"],
  ];
  it.each(invalidInputs)("does not parse %j as %s", (value, order) => {
    expect(parseDate(value, order)).toBe(null);
  });
  const validInputs: [Parameters<typeof parseDate>[1], [string, string][]][] = [
    [
      "yyyy mm dd",
      [
        ["2020 Dec 24", "2020-12-24"],
        ["2020 Dec. 24", "2020-12-24"],
        ["2020 December 24", "2020-12-24"],
        ["20201224", "2020-12-24"],
        ["2020 12 24", "2020-12-24"],
        ["2020-1-2", "2020-01-02"],
        ["2020-12-24", "2020-12-24"],
        ["2020/12/24", "2020-12-24"],
        [" 2020 / 12 / 24", "2020-12-24"],
        ["2020/12/24 ", "2020-12-24"],
        ["2020 12-24 ", "2020-12-24"],
        ["2023-01-19T02:36:52", "2023-01-19"],
      ],
    ],
    [
      "yy mm dd",
      [
        ["20 Dec 24", "2020-12-24"],
        ["20 Dec. 24", "2020-12-24"],
        ["20 December 24", "2020-12-24"],
        ["201224", "2020-12-24"],
        ["20 12 24", "2020-12-24"],
        ["20-12-24", "2020-12-24"],
        ["20/12/24", "2020-12-24"],
        ["20/12/24 ", "2020-12-24"],
        ["20/1/2 ", "2020-01-02"],
        ["20 12-24 ", "2020-12-24"],
      ],
    ],
    [
      "mm dd yyyy",
      [
        ["Dec 24, 2020", "2020-12-24"],
        ["Dec. 24, 2020", "2020-12-24"],
        ["December 24, 2020", "2020-12-24"],
        ["Sept 6, 2026", "2026-09-06"],
        ["12242020", "2020-12-24"],
        ["1 24 2020", "2020-01-24"],
        ["01 24 2020", "2020-01-24"],
        ["12 24 2020 ", "2020-12-24"],
        ["12-24-2020", "2020-12-24"],
        ["12/24/2020", "2020-12-24"],
        [" 12/24/2020", "2020-12-24"],
        ["12 24-2020", "2020-12-24"],
      ],
    ],
    [
      "mm dd yy",
      [
        ["Dec 24, 20", "2020-12-24"],
        ["Dec. 24, 20", "2020-12-24"],
        ["December 24, 20", "2020-12-24"],
        ["122420", "2020-12-24"],
        ["12 24 20 ", "2020-12-24"],
        ["12-24-20", "2020-12-24"],
        ["1-24-20", "2020-01-24"],
        ["01-24-20", "2020-01-24"],
        ["12/24/20", "2020-12-24"],
        [" 12/24/20", "2020-12-24"],
        ["1/24/20", "2020-01-24"],
        ["12 24-20", "2020-12-24"],
      ],
    ],
    [
      "dd mm yyyy",
      [
        ["24 Dec 2020", "2020-12-24"],
        ["24 Dec. 2020", "2020-12-24"],
        ["24 December 2020", "2020-12-24"],
        ["6 Sept 2026", "2026-09-06"],
        ["24122020", "2020-12-24"],
        ["24 12 2020 ", "2020-12-24"],
        ["2 12 2020", "2020-12-02"],
        ["02 12 2020 ", "2020-12-02"],
        ["24-12-2020", "2020-12-24"],
        ["02-12-2020", "2020-12-02"],
        ["24/12/2020", "2020-12-24"],
        [" 24/12/2020", "2020-12-24"],
        ["24/12/2020 ", "2020-12-24"],
        ["2/12/2020 ", "2020-12-02"],
        ["24-12 2020", "2020-12-24"],
      ],
    ],
    [
      "dd mm yy",
      [
        ["24 Dec 20", "2020-12-24"],
        ["24 Dec. 20", "2020-12-24"],
        ["24 December 20", "2020-12-24"],
        ["06 Sept 26", "2026-09-06"],
        ["06 Sept. 26", "2026-09-06"],
        ["241220", "2020-12-24"],
        ["2412 20 ", "2020-12-24"],
        ["24-12-20", "2020-12-24"],
        ["2-12-20", "2020-12-02"],
        ["02-12-20", "2020-12-02"],
        ["24/12/20", "2020-12-24"],
        [" 24/12/20", "2020-12-24"],
        ["24/12/20 ", "2020-12-24"],
        ["2/12/20", "2020-12-02"],
        ["02/12/20", "2020-12-02"],
        ["24 12-20 ", "2020-12-24"],
      ],
    ],
  ];

  describe.each(validInputs)("with order %s", (order, cases) => {
    it.each(cases)("parses %j as %j", (value, expected) => {
      expect(parseDate(value, order)).toBe(expected);
    });
  });
});

describe("looselyParseAmount", () => {
  it("reads basic numbers", () => {
    expect(looselyParseAmount("3")).toBe(3);
    expect(looselyParseAmount("3.4")).toBe(3.4);
    expect(looselyParseAmount("3.45")).toBe(3.45);
    expect(looselyParseAmount("3.456")).toBe(3456);
    expect(looselyParseAmount("3.4500")).toBe(3.45);
    expect(looselyParseAmount("3.450000000")).toBe(3.45);
  });
  it("reads other formats", () => {
    expect(looselyParseAmount("3,45")).toBe(3.45);
    expect(looselyParseAmount("3,456")).toBe(3456);
    expect(looselyParseAmount("3,4500")).toBe(3.45);
    expect(looselyParseAmount("3'456.78")).toBe(3456.78);
    expect(looselyParseAmount("1,00,000.99")).toBe(100_000.99);
  });
  it("reads leading decimal markers", () => {
    expect(looselyParseAmount(".45")).toBe(0.45);
    expect(looselyParseAmount(",45")).toBe(0.45);
  });
  it("reads negative numbers and parentheses", () => {
    expect(looselyParseAmount("-3,45")).toBe(-3.45);
    expect(looselyParseAmount("−3.45")).toBe(-3.45);
    expect(looselyParseAmount("(3.45)")).toBe(-3.45);
    expect(looselyParseAmount("(−3)")).toBe(-3);
  });
  it("ignores other characters and currency suffixes", () => {
    expect(looselyParseAmount("3_45_23.10")).toBe(34_523.1);
    expect(looselyParseAmount("(1 500.99)")).toBe(-1500.99);
    expect(looselyParseAmount(" $1,055.00 ")).toBe(1055);
    expect(looselyParseAmount("3.45 €")).toBe(3.45);
    expect(looselyParseAmount("1.234,5 kr")).toBe(1234.5);
    expect(looselyParseAmount("(3.4 €)")).toBe(-3.4);
    expect(looselyParseAmount("1.500 €")).toBe(1500);
  });
  it.each([
    ["12.50-", -12.5],
    ["12,50 -", -12.5],
    ["1.234,56-", -1234.56],
    ["–12,50", -12.5],
    ["-$5.00", -5],
    ["€ -5", -5],
    ["+12.50", 12.5],
    ["(-3)", -3],
    ["(3.45) €", -3.45],
    ["$(3.45)", -3.45],
    ["-0.00", 0],
  ])("reads the sign of %j wherever the bank writes it", (text, amount) => {
    expect(looselyParseAmount(text)).toBe(amount);
  });
  it.each([
    ["0.125", 0.125],
    ["1234.567", 1234.567],
    ["1,234.567", 1234.567],
    ["12.340000000000001", 12.340000000000002],
    ["1,234,567", 1_234_567],
    ["1 234 567,8", 1_234_567.8],
    ["Rs.50", 50],
    ["Fr. 12.50", 12.5],
    ["S$12.50", 12.5],
    ["-C$12.50", -12.5],
    ["12.50 C$", 12.5],
    ["12.50 (EUR)", 12.5],
    ["(12.50) (EUR)", -12.5],
    ["(€) 12.50", 12.5],
    ["\u200E-12.50\u200F", -12.5],
    ["\u202A1.234,56\u202C €", 1234.56],
  ])("reads %j the one way it can be read", (text, amount) => {
    expect(looselyParseAmount(text)).toBe(amount);
  });
  it.each([
    "",
    " ",
    "-",
    "n/a",
    "#REF!",
    "1e3",
    "1.5E+05",
    "--5",
    "-5-",
    "12-50",
    "(5",
    "5)",
    "5.-",
    "5,–",
    "50%",
    "12.50 DR",
    "12.50 CR",
    "12.50 (DR)",
    "12.50 Dr EUR",
    "EUR DR 12.50",
    "minus 12.50",
    "12,50 Lastschrift",
    "Belastung 12.50",
    "S 12,50",
    "2024-01-02",
    "01/02/2024",
    "01.02.2024",
    "1.234 567",
    "1,23,45",
    "12 50",
    "9".repeat(20),
  ])("does not guess what %j is", (text) => {
    expect(looselyParseAmount(text)).toBe(null);
  });
});

describe("ofxAmountReader", () => {
  it.each([
    ["-30.000", -30],
    ["-3.77000", -3.77],
    ["-19,78", -19.78],
    ["1,234.56", 1234.56],
    ["1.234,56", 1234.56],
    ["12.50-", -12.5],
    ["(30.00)", -30],
    ["$30.00", 30],
  ])("reads %j, where one mark is always the decimal mark", (text, amount) => {
    expect(ofxAmountReader([text])(text)).toBe(amount);
  });
  it.each(["", "n/a", "1e3", "1.2.3"])("does not guess what %j is", (text) => {
    expect(ofxAmountReader([text])(text)).toBe(null);
  });
});

describe("titleCase", () => {
  it("title-cases payees as Actual does", () => {
    expect(titleCase("Nintendo Store New York NY")).toBe("Nintendo Store New York Ny");
    expect(titleCase("bakkerij")).toBe("Bakkerij");
    expect(titleCase("the bank of america")).toBe("The Bank of America");
  });
});

describe("file import", () => {
  beforeEach(() => openAccount());

  it.effect("imports a QIF file", () =>
    Effect.gen(function* importsAQifFile() {
      expect(byKey(yield* importFile("data.qif", { dateFormat: "mm dd yy" }))).toEqual(
        actual("qif import works"),
      );
    }),
  );

  it.effect("detects the QIF date format", () =>
    Effect.gen(function* detectsTheQifDateFormat() {
      const result = yield* preview({ path: fixture("data.qif") });
      expect(result.dateFormat).toBe("mm dd yy");
      expect(present(result.rows.at(-1)).date).toBe("2018-12-19");
    }),
  );

  it.effect("keeps QIF categories", () =>
    Effect.gen(function* keepsQifCategories() {
      const result = yield* preview({ path: fixture("qif-category.qif") });
      expect(result.rows).toMatchObject([
        { payee: "Outlet", categoryName: "Shopping" },
        { payee: "GroceriesYou", categoryName: "Groceries" },
      ]);
    }),
  );

  it.effect("imports an OFX file", () =>
    Effect.gen(function* importsAnOfxFile() {
      expect(byKey(yield* importFile("data.ofx"))).toEqual(actual("ofx import works"));
    }),
  );

  it.effect("imports a credit card OFX file", () =>
    Effect.gen(function* importsACreditCardOfxFile() {
      expect(byKey(yield* importFile("credit-card.ofx"))).toEqual(
        actual("ofx import works (credit card)"),
      );
    }),
  );

  it.effect("imports a QFX file", () =>
    Effect.gen(function* importsAQfxFile() {
      expect(byKey(yield* importFile("data.qfx"))).toEqual(actual("qfx import works"));
    }),
  );

  it.effect("respects importNotes", () =>
    Effect.gen(function* respectsImportnotes() {
      expect(byKey(yield* importFile("data.ofx"))).toEqual(
        actual("import notes are respected when importing > transactions with notes"),
      );
      const result = yield* preview({ path: fixture("html-vals.qfx"), importNotes: false });
      expect(result.rows.every((row) => row.notes === null)).toBe(true);
    }),
  );

  it.effect("tells file types by extension, whatever their case", () =>
    Effect.gen(function* tellsFileTypesByExtensionWhatever() {
      expect((yield* preview({ path: fixture("best.data-ever$.QFX") })).fileType).toBe("ofx");
      expect((yield* preview({ path: fixture("big.data.QiF") })).fileType).toBe("qif");
      const error = yield* s.fails("preview_import", { book, content: "x", fileName: "foo.txt" });
      expect(error.message).toBe("Invalid file type");
    }),
  );

  it.effect("handles non-ASCII characters", () =>
    Effect.gen(function* handlesNonAsciiCharacters() {
      expect(byKey(yield* importFile("8859-1.qfx"))).toEqual(
        actual("handles non-ASCII characters"),
      );
    }),
  );

  it.effect("handles the windows-1252 charset", () =>
    Effect.gen(function* handlesTheWindows1252Charset() {
      expect(byKey(yield* importFile("1252.qfx"))).toEqual(actual("handles windows-1252 charset"));
    }),
  );

  it.effect("handles UTF-8", () =>
    Effect.gen(function* handlesUtf8() {
      expect(byKey(yield* importFile("utf-8.qfx"))).toEqual(actual("handles UTF-8 encoding"));
    }),
  );

  it.effect("handles html escaped plaintext", () =>
    Effect.gen(function* handlesHtmlEscapedPlaintext() {
      expect(byKey(yield* importFile("html-vals.qfx"))).toEqual(
        actual("handles html escaped plaintext"),
      );
    }),
  );

  it.effect("imports CAMT.053", () =>
    Effect.gen(function* importsCamt053() {
      expect(byKey(yield* importFile("camt/camt.053.xml"))).toEqual(
        actual("CAMT.053 import works"),
      );
    }),
  );

  it.effect("reads CAMT in ISO-8859-1", () =>
    Effect.gen(function* readsCamtInIso88591() {
      const result = yield* preview({ path: fixture("camt/camt.latin1.xml") });
      expect(result.rows.map((row) => present(row.notes)).toSorted()).toEqual([
        "M-Überschusssparen",
        "Restaurant Schrödingers Katze und Café Ünique",
      ]);
      expect(result.rows.map((row) => row.payee)).toContain("Grüße aus München");
    }),
  );

  const hungarian = {
    "Könyvelés dátuma": "2025.12.04",
    Összeg: "100",
    Devizanem: "HUF",
  };

  it.effect.each(["utf-16le.csv", "utf-16be.csv", "utf-8-bom.csv"])("reads CSV %s", (name) =>
    Effect.gen(function* readsCsv() {
      const result = yield* preview({ path: fixture(name), dateField: "Könyvelés dátuma" });
      expect(result.rows).toHaveLength(2);
      expect(result.columns).toEqual(expect.arrayContaining(Object.keys(hungarian)));
      expect(result.rows.map((row) => row.amount)).toEqual([10_000, 10_000]);
      expect(result.dateFormat).toBe("yyyy mm dd");
    }),
  );

  it.effect("skips start lines of a UTF-16 CSV", () =>
    Effect.gen(function* skipsStartLinesOfAUtf() {
      const result = yield* preview({
        path: fixture("utf-16le.csv"),
        hasHeaderRow: false,
        skipStartLines: 1,
        dateField: "2",
        payeeField: "0",
        amountField: "3",
      });
      expect(result.columns[0]).toBe("0");
      expect(result.rows.length + result.errors.length).toBe(2);
    }),
  );

  it.effect("takes an encoding for a CSV", () =>
    Effect.gen(function* takesAnEncodingForACsv() {
      const result = yield* preview({
        path: fixture("windows-1252.csv"),
        encoding: "windows-1252",
      });

      expect(result.rows).toMatchObject([
        { date: "2025-12-05", payee: "Boulangerie Müller", amount: -4210 },
        { date: "2025-12-04", payee: "Café Rémy", amount: 10_025 },
      ]);
    }),
  );

  it.effect("reads iso-8859-1 as windows-1252", () =>
    Effect.gen(function* readsIso88591AsWindows() {
      const result = yield* preview({
        path: fixture("windows-1252-euro.csv"),
        encoding: "iso-8859-1",
      });
      expect(result.rows).toMatchObject([{ payee: "Café €Rémy", amount: 10_025 }]);
    }),
  );

  it.effect("treats auto encoding as detection", () =>
    Effect.gen(function* treatsAutoEncodingAsDetection() {
      const result = yield* preview({ path: fixture("utf-16le.csv"), encoding: "auto" });
      expect(result.columns).toContain("Könyvelés dátuma");
    }),
  );

  it.effect("refuses an unknown encoding", () =>
    Effect.gen(function* refusesAnUnknownEncoding() {
      const error = yield* s.fails("preview_import", {
        book,
        path: fixture("utf-8-bom.csv"),
        encoding: "not-an-encoding",
      });
      expect(error.message).toContain("Failed parsing");
    }),
  );

  it.effect("swaps payee and memo, and falls back to the memo", () =>
    Effect.gen(function* swapsPayeeAndMemoAndFalls() {
      const swapped = yield* preview({
        path: fixture("data-payee-memo.qif"),
        swapPayeeAndMemo: true,
      });

      expect(swapped.rows.map((row) => [row.payee, row.notes])).toEqual([
        ["Note Text", "Payee Name"],
        ["Payee Name Only", null],
        ["Note Only Text", null],
        [null, null],
      ]);
      const ofx = yield* preview({ path: fixture("data-payee-memo.ofx") });
      const noFallback = yield* preview({
        path: fixture("data-payee-memo.ofx"),
        fallbackMissingPayeeToMemo: false,
      });
      expect(ofx.rows.filter((row) => row.payee === null).length).toBeLessThan(
        noFallback.rows.filter((row) => row.payee === null).length,
      );
    }),
  );

  it.effect("reads OFX amounts with several decimals", () =>
    Effect.gen(function* readsOfxAmountsWithSeveralDecimals() {
      const result = yield* preview({ path: fixture("data-multi-decimal.ofx") });
      expect(result.rows.map((row) => present(row.amount)).toSorted((a, b) => a - b)).toEqual([
        -3000, -377,
      ]);
    }),
  );
});

describe("three places after a comma in an OFX file", () => {
  beforeEach(() => openAccount());

  it.effect.each([
    { beside: [], amount: "1,000", read: null },
    { beside: ["1,234.56", "19,78"], amount: "1,000", read: null },
    { beside: ["-19,78"], amount: "1,000", read: 100 },
    { beside: ["12.50"], amount: "1,000", read: 100_000 },
    { beside: ["1,234,567"], amount: "-1,000", read: -100_000 },
    { beside: [], amount: "1.000", read: 100 },
    { beside: ["12.50"], amount: "1.000", read: 100 },
    { beside: ["-19,78"], amount: "1.000", read: 100_000 },
    { beside: [], amount: "0,125", read: 13 },
  ])("reads $amount beside $beside as $read", ({ amount, beside, read }) =>
    Effect.gen(function* readsAmountBesideBeside() {
      const { errors, rows } = yield* preview(ofxFile([amount, ...beside]));
      expect(rows.find((row) => row.index === 0)?.amount ?? null).toBe(read);
      expect(errors.map((error) => error.message)).toEqual(
        read === null ? [`Unable to read the amount ${amount}`] : [],
      );
    }),
  );

  it.effect("takes the file's balance as a sign of its decimal mark", () =>
    Effect.gen(function* takesTheFileSBalanceAs() {
      const { rows } = yield* preview(ofxFile(["1,000"], "5321.75"));
      expect(rows.map((row) => row.amount)).toEqual([100_000]);
    }),
  );
});

const ofxEntry = (day: string, amount: string) =>
  `<STMTTRN><DTPOSTED>${day}</DTPOSTED><TRNAMT>${amount}</TRNAMT><NAME>A</NAME></STMTTRN>`;

const ofxFile = (amounts: readonly string[], balance?: string) => ({
  fileName: "bank.ofx",
  content: `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>${amounts
    .map((amount) => ofxEntry("20260601", amount))
    .join("")}</BANKTRANLIST>${
    balance === undefined ? "" : `<LEDGERBAL><BALAMT>${balance}</BALAMT></LEDGERBAL>`
  }</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`,
});

const dated = (...dates: readonly string[]) => ({
  content: ["Date;Payee;Amount", ...dates.map((date) => `${date};A;10`)].join("\n"),
  fileType: "csv" as const,
  delimiter: ";",
});

const camt = (...entries: readonly string[]) => ({
  fileName: "bank.xml",
  content: `<?xml version="1.0"?><Document><BkToCstmrStmt><Stmt>${entries
    .map((entry) => `<Ntry>${entry}</Ntry>`)
    .join("")}</Stmt></BkToCstmrStmt></Document>`,
});

const amt = (amount: string) => `<Amt Ccy="EUR">${amount}</Amt>`;

const DEBIT = "<CdtDbtInd>DBIT</CdtDbtInd>";

const VALUED = "<ValDt><Dt>2026-06-01</Dt></ValDt>";

const BOOKED = "<BookgDt><Dt>2026-06-02</Dt></BookgDt>";

const INFO = "<AddtlNtryInf>Fee</AddtlNtryInf>";

const batch = (total: string, ...parts: readonly string[]) =>
  camt(
    `${total}${DEBIT}${VALUED}${INFO}<NtryDtls>${parts.map((part) => `<TxDtls><Refs/>${part}</TxDtls>`).join("")}</NtryDtls>`,
  );

describe("CAMT entries", () => {
  beforeEach(() => openAccount());

  it.effect.each([
    { value: "<ValDt/>", why: "empty" },
    { value: "<ValDt><Dt/></ValDt>", why: "without a day" },
    { value: "<ValDt><Dt>2026-13-99</Dt></ValDt>", why: "no real day" },
    { value: "<ValDt>soon</ValDt>", why: "bare text" },
    { value: "", why: "missing" },
  ])("takes the booking date when the value date is $why", ({ value }) =>
    Effect.gen(function* takesTheBookingDateWhenThe() {
      const { errors, rows } = yield* preview(
        camt(`${amt("5.00")}${DEBIT}${value}${BOOKED}${INFO}`),
      );
      expect(errors).toEqual([]);
      expect(rows.map((row) => [row.date, row.amount])).toEqual([["2026-06-02", -500]]);
    }),
  );

  it.effect("reports an entry it cannot read by name, and reads the others", () =>
    Effect.gen(function* reportsAnEntryItCannotRead() {
      const { errors, rows } = yield* preview(
        camt(
          `${amt("5.00")}${DEBIT}<ValDt/>${INFO}`,
          `${DEBIT}${VALUED}${INFO}<AcctSvcrRef>R1</AcctSvcrRef>`,
          `${amt("7.00")}${VALUED}${INFO}`,
          `${amt("8.00")}${DEBIT}${VALUED}${INFO}`,
          "",
        ),
      );
      expect(rows.map((row) => row.amount)).toEqual([-800]);
      expect(errors.map((error) => error.message)).toEqual([
        "The entry (5, Fee) does not say its day",
        "The entry (2026-06-01, Fee, R1) does not say its amount",
        "The entry (2026-06-01, 7, Fee) does not say whether it is a credit or a debit",
        "The entry (empty) does not say its day or whether it is a credit or a debit or its amount",
      ]);
    }),
  );

  it.effect.each([
    { file: batch(amt("30.00"), amt("10.00"), amt("20.00")), amounts: [-1000, -2000] },
    { file: batch("", amt("10.00"), amt("20.00")), amounts: [-1000, -2000] },
    { file: batch(amt("30.00"), amt("10.00"), ""), amounts: [-3000] },
    { file: batch(amt("30.00"), amt("11.00"), amt("22.00")), amounts: [-3000] },
  ])("splits a batch only into parts that make up its total: $amounts", ({ amounts, file }) =>
    Effect.gen(function* splitsABatchOnlyIntoParts() {
      const { errors, rows } = yield* preview(file);
      expect(errors).toEqual([]);
      expect(rows.map((row) => row.amount)).toEqual(amounts);
    }),
  );
});

describe("CSV options", () => {
  beforeEach(() => openAccount());

  const csv = [
    "Date,Payee,Notes,Amount,Category",
    "01/15/2024,Grocer,Weekly,-42.50,Food",
    "03/01/2024,Employer,,1000.00,Salary",
    "02/10/2024,Utility,,-80,Missing category",
  ].join("\n");

  it.effect("guesses the mapping and the date format, and finds categories by name", () =>
    Effect.gen(function* guessesTheMappingAndTheDate() {
      const result = yield* preview({ content: csv, fileType: "csv" });
      expect(result.mapping).toMatchObject({
        date: "Date",
        payee: "Payee",
        notes: "Notes",
        amount: "Amount",
        category: "Category",
      });
      expect(result.dateFormat).toBe("mm dd yyyy");
      const groups = yield* s.call("list_categories", { book });
      const food = present(groups[0]).categories.find((c) => c.name === "Food");
      expect(result.rows).toMatchObject([
        { date: "2024-03-01", payee: "Employer", amount: 100_000, category: null },
        { date: "2024-02-10", payee: "Utility", amount: -8000, categoryName: "Missing category" },
        {
          date: "2024-01-15",
          payee: "Grocer",
          notes: "Weekly",
          amount: -4250,
          category: present(food).id,
        },
      ]);
    }),
  );

  it.effect("filters by a start date", () =>
    Effect.gen(function* filtersByAStartDate() {
      const result = yield* preview({ content: csv, fileType: "csv", startDate: "2024-02-01" });
      expect(result.rows.map((row) => row.date)).toEqual(["2024-03-01", "2024-02-10"]);
    }),
  );

  it.effect("flips and multiplies amounts", () =>
    Effect.gen(function* flipsAndMultipliesAmounts() {
      const result = yield* preview({
        content: csv,
        fileType: "csv",
        flipAmount: true,
        multiplier: 2,
      });
      expect(result.rows.map((row) => row.amount)).toEqual([-200_000, 16_000, 8500]);
    }),
  );

  it.effect("reads separate inflow and outflow columns", () =>
    Effect.gen(function* readsSeparateInflowAndOutflowColumns() {
      const content = ["Date;Payee;In;Out", "2024-01-02;A;;12,50", "2024-01-03;B;100;"].join("\n");
      const result = yield* preview({
        content,
        fileName: "bank.csv",
        delimiter: ";",
        inflowField: "In",
        outflowField: "Out",
      });
      expect(result.dateFormat).toBe("yyyy mm dd");
      expect(result.rows.map((row) => [row.payee, row.amount])).toEqual([
        ["B", 10_000],
        ["A", -1250],
      ]);
    }),
  );

  it.effect("reads an in/out column", () =>
    Effect.gen(function* readsAnInOutColumn() {
      const content = ["Date,Payee,Amount,Type", "2024-01-02,A,10,DR", "2024-01-03,B,20,CR"].join(
        "\n",
      );
      const result = yield* preview({
        content,
        fileType: "csv",
        inOutField: "Type",
        outValue: "DR",
      });
      expect(result.rows.map((row) => row.amount)).toEqual([2000, -1000]);
    }),
  );

  it.effect("maps columns by index without a header row", () =>
    Effect.gen(function* mapsColumnsByIndexWithoutA() {
      const content = ["24.12.2020;Shop;-5,00", "25.12.2020;Gift;20,00"].join("\n");
      const result = yield* preview({
        content,
        fileType: "csv",
        delimiter: ";",
        hasHeaderRow: false,
        dateField: "0",
        payeeField: "1",
        amountField: "2",
        dateFormat: "dd mm yyyy",
      });
      expect(result.columns).toEqual(["0", "1", "2"]);
      expect(result.rows.map((row) => [row.date, row.payee, row.amount])).toEqual([
        ["2020-12-25", "Gift", 2000],
        ["2020-12-24", "Shop", -500],
      ]);
    }),
  );

  it.effect("reports rows whose date it cannot read, and refuses to import them", () =>
    Effect.gen(function* reportsRowsWhoseDateItCannot() {
      const content = ["Date,Payee,Amount", "2024-01-02,A,10", "nope,B,20"].join("\n");
      const result = yield* preview({ content, fileType: "csv" });
      expect(result.rows).toHaveLength(1);
      expect(result.errors).toEqual([
        { index: 1, message: "Unable to parse date nope with given date format" },
      ]);
      const error = yield* s.fails("import_transactions", {
        book,
        account,
        content,
        fileType: "csv",
      });
      expect(error.message).toContain("Unable to parse date nope");
    }),
  );

  const amounts = Effect.fnUntraced(function* amounts(
    lines: readonly string[],
    input: Partial<BookInput<"preview_import">> = {},
  ) {
    const { errors, rows } = yield* preview({
      content: lines.join("\n"),
      fileType: "csv",
      ...input,
    });
    return { errors, amounts: rows.map((row) => row.amount) };
  });

  it.effect("reports rows whose amount it cannot read, and imports none of the file", () =>
    Effect.gen(function* reportsRowsWhoseAmountItCannot() {
      const lines = [
        "Date,Payee,Amount",
        "2024-01-05,A,n/a",
        "2024-01-04,B,",
        "2024-01-03,C,1e3",
        "2024-01-02,D,12.50-",
      ];
      expect(yield* amounts(lines)).toEqual({
        amounts: [-1250],
        errors: [
          { index: 0, message: "Unable to read the amount n/a" },
          { index: 1, message: "Unable to read the amount (empty)" },
          { index: 2, message: "Unable to read the amount 1e3" },
        ],
      });
      const error = yield* s.fails("import_transactions", {
        book,
        account,
        content: lines.join("\n"),
        fileType: "csv",
      });
      expect(error.message).toContain("Row 1: Unable to read the amount n/a (and 2 more)");
      expect((yield* s.call("list_transactions", { book, account })).rows).toEqual([]);
    }),
  );

  it.effect("asks for one of the inflow and outflow columns, not both and not neither", () =>
    Effect.gen(function* asksForOneOfTheInflow() {
      const lines = [
        "Date,In,Out",
        "2024-01-06,10.00,-",
        "2024-01-05,0.00,12.50",
        "2024-01-04,,-3.00",
        "2024-01-03,,",
        "2024-01-02,10.00,12.50",
        "2024-01-01,n/a,12.50",
      ];
      expect(yield* amounts(lines, { inflowField: "In", outflowField: "Out" })).toEqual({
        amounts: [1000, -1250, -300],
        errors: [
          { index: 3, message: "Unable to read the amount (empty)" },
          { index: 4, message: "Unable to read the amount 10.00 and 12.50" },
          { index: 5, message: "Unable to read the amount n/a and 12.50" },
        ],
      });
    }),
  );

  it.effect(
    "reports OFX and QIF entries without a readable amount or day, and reads the rest",
    () =>
      Effect.gen(function* reportsOfxAndQifEntriesWithout() {
        const ofx = yield* preview({
          fileName: "bank.ofx",
          content: `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>${[
            ofxEntry("20240102", "-19,78"),
            ofxEntry("20240103", "n/a"),
            ofxEntry("20241399", "5.00"),
          ].join("")}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`,
        });
        expect(ofx.rows.map((row) => [row.date, row.amount])).toEqual([["2024-01-02", -1978]]);
        expect(ofx.errors).toEqual([
          { index: 1, message: "Unable to read the amount n/a" },
          { index: 2, message: "Unable to parse date 2024-13-99 with given date format" },
        ]);
        const qif = yield* preview({
          fileName: "bank.qif",
          content: "!Type:Bank\nD2024-01-02\nT5.00-\n^\nD2024-01-03\nTn/a\n^\nT1.00\n^\n^\n",
        });
        expect(qif.rows.map((row) => [row.date, row.amount])).toEqual([["2024-01-02", -500]]);
        expect(qif.errors).toEqual([
          { index: 1, message: "Unable to read the amount n/a" },
          { index: 2, message: "Unable to parse date (empty) with given date format" },
        ]);
      }),
  );

  it.effect.each([
    { dates: ["12/01/26"], choices: ["yy mm dd", "mm dd yy", "dd mm yy"] },
    { dates: ["03/04/2026", "05/06/2026"], choices: ["mm dd yyyy", "dd mm yyyy"] },
  ])("asks which order $dates are in", ({ choices, dates }) =>
    Effect.gen(function* asksWhichOrderDatesAreIn() {
      const result = yield* preview(dated(...dates));
      expect(result).toMatchObject({ dateFormat: null, rows: [], errors: [] });
      expect(result.dateFormatChoices).toEqual(choices);
      const error = yield* s.fails("import_transactions", { book, account, ...dated(...dates) });
      expect(error.message).toContain(`give dateFormat, one of ${choices.join(", ")}`);
      const given = yield* preview({
        ...dated(...dates),
        dateFormat: present(result.dateFormatChoices.at(-1)),
      });
      expect(given.dateFormatChoices).toEqual([]);
      expect(given.rows).toHaveLength(dates.length);
    }),
  );

  it.effect.each([
    { dates: ["03/04/2026", "25/04/2026"], day: "2026-04-03" },
    { dates: ["03/04/2026", "Total", "04/25/2026"], day: "2026-03-04" },
    { dates: ["05/05/2026"], day: "2026-05-05" },
    { dates: ["6 Dec 2026"], day: "2026-12-06" },
    { dates: ["Dec 6, 2026"], day: "2026-12-06" },
    { dates: ["12/01/2026", "31/01/2026"], day: "2026-01-12" },
  ])("reads the order of $dates from every row", ({ dates, day }) =>
    Effect.gen(function* readsTheOrderOfDatesFrom() {
      const result = yield* preview(dated(...dates));
      expect(result.dateFormatChoices).toEqual([]);
      expect(present(result.rows.find((row) => row.index === 0)).date).toBe(day);
    }),
  );

  it.effect("reports a row whose year is no bank's, and reads the others", () =>
    Effect.gen(function* reportsARowWhoseYearIs() {
      const { errors, rows } = yield* preview(dated("0001-01-01", "2026-01-02", "3026-01-02"));
      expect(rows.map((row) => row.date)).toEqual(["2026-01-02"]);
      expect(errors.map((error) => error.index)).toEqual([0, 2]);
    }),
  );

  it.effect("skips lines at the end", () =>
    Effect.gen(function* skipsLinesAtTheEnd() {
      const content = ["Date,Payee,Amount", "2024-01-02,A,10", "Total,,10"].join("\n");
      const result = yield* preview({ content, fileType: "csv", skipEndLines: 1 });
      expect(result.rows).toHaveLength(1);
      expect(result.errors).toEqual([]);
    }),
  );
});

describe("payees from card text", () => {
  beforeEach(() => openAccount());

  const cardFiles = ["erste-card.csv", "camt/camt.053.erste-card.xml"];
  const imported = Effect.fnUntraced(function* imported(
    into: string,
    name: string,
    options: Partial<BookInput<"import_transactions">> = {},
  ) {
    yield* s.call("import_transactions", { book, account: into, path: fixture(name), ...options });
    const page = yield* s.call("list_transactions", { book, account: into });
    return yield* Effect.forEach(
      page.rows,
      Effect.fnUntraced(function* importedRow(row) {
        const tx = yield* s.call("get_transaction", { book, id: row.transactionId });
        return { payee: row.payee, importedPayee: tx.importedPayee, notes: tx.notes };
      }),
      { concurrency: "unbounded" },
    );
  });
  const payeeNames = Effect.fnUntraced(function* payeeNames() {
    return (yield* s.call("list_payees", { book })).map((payee) => payee.name);
  });
  it.effect.each(cardFiles)("%s gives every purchase at one shop one payee", (name) =>
    Effect.gen(function* givesEveryPurchaseAtOneShop() {
      const rows = yield* imported(account, name);
      expect(yield* payeeNames(), "one payee per shop, not per purchase").toHaveLength(3);
      expect(yield* payeeNames()).toEqual(expect.arrayContaining(["Billa Dankt", "Tabak Trafik"]));
      const tabak = rows.filter((row) => row.importedPayee === "TABAK TRAFIK");
      const notes = tabak.map((row) => String(row.notes)).toSorted((a, b) => a.localeCompare(b));
      expect(notes, "the card text stays in the notes").toEqual([
        "TABAK TRAFIK 3219  K2   01.11. 22:26",
        "TABAK TRAFIK 3219  K2   03.11. 09:45",
      ]);
    }),
  );

  it.effect.each(cardFiles)("%s keeps each payee as written without derivePayees", (name) =>
    Effect.gen(function* keepsEachPayeeAsWrittenWithout() {
      const rows = yield* imported(account, name, { derivePayees: false });
      expect(yield* payeeNames()).toHaveLength(5);
      expect(rows.every((row) => row.notes === null || row.notes === "Jahreskarte 2026")).toBe(
        true,
      );
    }),
  );

  it.effect("previews the derived payee", () =>
    Effect.gen(function* previewsTheDerivedPayee() {
      const result = yield* preview({ path: fixture("erste-card.csv"), account });
      expect(new Set(result.rows.map((row) => row.payee))).toEqual(
        new Set(["TABAK TRAFIK", "BILLA DANKT", "Wiener Linien GmbH & Co KG"]),
      );
    }),
  );

  it.effect("lets a rename hold for the shop's later files", () =>
    Effect.gen(function* letsARenameHoldForThe() {
      yield* imported(account, "erste-card.csv");
      const payee = (yield* s.call("list_payees", { book })).find(
        (found) => found.name === "Tabak Trafik",
      );
      yield* s.call("update_payee", {
        book,
        id: present(payee).id,
        name: "Tabak Trafik Mila",
        renameImports: true,
      });
      const savings = (yield* s.call("create_account", { book, name: "Savings" })).id;
      const rows = yield* imported(savings, "camt/camt.053.erste-card.xml");
      expect(
        rows.filter((row) => row.importedPayee === "TABAK TRAFIK").map((row) => row.payee),
      ).toEqual(["Tabak Trafik Mila", "Tabak Trafik Mila"]);
    }),
  );
});
