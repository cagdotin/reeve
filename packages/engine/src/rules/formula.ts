import { Predicate } from "effect";
import {
  CellError,
  DetailedCellError,
  ErrorType,
  FunctionArgumentType,
  FunctionPlugin,
  HyperFormula,
} from "hyperformula";
import type { NoErrorCellValue } from "hyperformula";
import enUS from "hyperformula/i18n/languages/enUS";
import { currentDay } from "./dates.ts";
import { defined } from "../defined.ts";
import { PrefetchedBalances } from "./prefetched-balances.ts";
import type { RuleField, RuleTransaction } from "./value.ts";

export interface FormulaPreferences {
  readonly currencySymbol: string;
  readonly decimalPlaces: number;
  readonly thousandsSeparator: string;
  readonly decimalSeparator: string;
  readonly currencySymbolPosition: "before" | "after";
  readonly currencySpaceBetweenAmountAndSymbol: boolean;
}

export const DEFAULT_FORMULA_PREFERENCES: FormulaPreferences = {
  currencySymbol: "$",
  decimalPlaces: 2,
  thousandsSeparator: ",",
  decimalSeparator: ".",
  currencySymbolPosition: "before",
  currencySpaceBetweenAmountAndSymbol: false,
};

// oxlint-disable-next-line rat-stack-patterns/no-module-level-mutable-state -- HyperFormula functions registered once per process read these, and each run sets them for its own book first, synchronously.
let preferences: FormulaPreferences = DEFAULT_FORMULA_PREFERENCES;

export const setFormulaPreferences = (next: FormulaPreferences) => {
  preferences = next;
};

const SEPARATORS = new Map<string, readonly [string, string]>([
  ["comma-dot", [",", "."]],
  ["dot-comma", [".", ","]],
  ["space-comma", ["\u00A0", ","]],
  ["apostrophe-dot", ["\u2019", "."]],
  ["comma-dot-in", [",", "."]],
]);

const symbolOf = (currency: string): string => {
  if (currency === "") {
    return "";
  }

  try {
    const parts = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);

    return parts.find((part) => part.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
};

const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "HUF", "TWD", "UGX", "PYG"]);

export const formulaPreferencesFor = (
  currency: string,
  numberFormat: string,
): FormulaPreferences => {
  const [thousandsSeparator, decimalSeparator] = SEPARATORS.get(numberFormat) ?? [",", "."];

  return {
    ...DEFAULT_FORMULA_PREFERENCES,
    currencySymbol: symbolOf(currency),
    decimalPlaces: ZERO_DECIMAL.has(currency) ? 0 : 2,
    thousandsSeparator,
    decimalSeparator,
  };
};

const groupThousands = (value: number, decimals: number, thousands: string, decimal: string) => {
  const [integerPart = "", decimalPart] = Math.abs(value).toFixed(decimals).split(".");
  const grouped = integerPart.replaceAll(/\B(?=(?:\d{3})+(?!\d))/gu, thousands);

  return decimals > 0 && decimalPart !== undefined && decimalPart !== ""
    ? `${grouped}${decimal}${decimalPart}`
    : grouped;
};

export const integerToAmount = (value: number, decimals = 2): number =>
  Number((value / 10 ** decimals).toFixed(decimals));

export const amountToInteger = (value: number, decimals = 2): number =>
  Math.round(value * 10 ** decimals);

type EvaluationState = Parameters<FunctionPlugin["runFunction"]>[1];

interface Procedure {
  readonly args: Parameters<FunctionPlugin["runFunction"]>[0];
}

const sided = (text: string, currency: string, gap: string, after: boolean) =>
  after ? `${text}${gap}${currency}` : `${currency}${gap}${text}`;

class CustomFunctionsPlugin extends FunctionPlugin {
  static override implementedFunctions = {
    BALANCE_OF: {
      method: "balanceOf",
      parameters: [{ argumentType: FunctionArgumentType.STRING }],
    },
    FIXED: {
      method: "fixed",
      parameters: [
        { argumentType: FunctionArgumentType.NUMBER },
        { argumentType: FunctionArgumentType.NUMBER, optionalArg: true, defaultValue: 0 },
      ],
    },
    INTEGER_TO_AMOUNT: {
      method: "integerToAmount",
      parameters: [
        { argumentType: FunctionArgumentType.NUMBER },
        { argumentType: FunctionArgumentType.NUMBER, optionalArg: true, defaultValue: 2 },
      ],
    },
    FORMATNUMBER: {
      method: "formatNumber",
      parameters: [
        { argumentType: FunctionArgumentType.NUMBER },
        { argumentType: FunctionArgumentType.NUMBER, optionalArg: true, defaultValue: 2 },
        { argumentType: FunctionArgumentType.STRING, optionalArg: true, defaultValue: "," },
        { argumentType: FunctionArgumentType.STRING, optionalArg: true, defaultValue: "." },
      ],
    },
    FORMATCURRENCY: {
      method: "formatCurrency",
      parameters: [
        { argumentType: FunctionArgumentType.NUMBER },
        { argumentType: FunctionArgumentType.STRING, optionalArg: true, defaultValue: "$" },
        { argumentType: FunctionArgumentType.NUMBER, optionalArg: true, defaultValue: 2 },
        { argumentType: FunctionArgumentType.STRING, optionalArg: true, defaultValue: "," },
        { argumentType: FunctionArgumentType.STRING, optionalArg: true, defaultValue: "." },
        { argumentType: FunctionArgumentType.STRING, optionalArg: true, defaultValue: "before" },
        { argumentType: FunctionArgumentType.BOOLEAN, optionalArg: true, defaultValue: false },
      ],
    },
  };

  balanceOf(ast: Procedure, state: EvaluationState) {
    return this.runFunction(ast.args, state, this.metadata("BALANCE_OF"), (key: string) => {
      const { context } = this.config;

      return context instanceof PrefetchedBalances ? context.of(key) : 0;
    });
  }

  fixed(ast: Procedure, state: EvaluationState) {
    return this.runFunction(
      ast.args,
      state,
      this.metadata("FIXED"),
      (number: number, decimals?: number) => number.toFixed(decimals),
    );
  }

  integerToAmount(ast: Procedure, state: EvaluationState) {
    return this.runFunction(
      ast.args,
      state,
      this.metadata("INTEGER_TO_AMOUNT"),
      (value: number, decimals?: number) => integerToAmount(value, decimals),
    );
  }

  formatNumber(ast: Procedure, state: EvaluationState) {
    const count = ast.args.length;

    return this.runFunction(
      ast.args,
      state,
      this.metadata("FORMATNUMBER"),
      (number: number, decimals?: number, thousands?: string, decimal?: string) => {
        if (Number.isNaN(number)) {
          return new CellError(ErrorType.VALUE);
        }

        const places = count > 1 ? (decimals ?? 2) : preferences.decimalPlaces;

        const text = groupThousands(
          number,
          places,
          count > 2 && thousands !== undefined ? thousands : preferences.thousandsSeparator,
          count > 3 && decimal !== undefined ? decimal : preferences.decimalSeparator,
        );

        return number < 0 ? `-${text}` : text;
      },
    );
  }

  formatCurrency(ast: Procedure, state: EvaluationState) {
    const count = ast.args.length;

    return this.runFunction(
      ast.args,
      state,
      this.metadata("FORMATCURRENCY"),
      (
        number: number,
        symbol?: string,
        decimals?: number,
        thousands?: string,
        decimal?: string,
        position?: string,
        space?: boolean,
      ) => {
        if (Number.isNaN(number)) {
          return new CellError(ErrorType.VALUE);
        }

        const amount = groupThousands(
          number,
          count > 2 ? (decimals ?? 2) : preferences.decimalPlaces,
          count > 3 && thousands !== undefined ? thousands : preferences.thousandsSeparator,
          count > 4 && decimal !== undefined ? decimal : preferences.decimalSeparator,
        );

        const currency = count > 1 ? (symbol ?? "") : preferences.currencySymbol;

        const after =
          count > 5 && (position === "before" || position === "after")
            ? position === "after"
            : preferences.currencySymbolPosition === "after";

        const gap = (
          count > 6 && space !== undefined ? space : preferences.currencySpaceBetweenAmountAndSymbol
        )
          ? " "
          : "";

        const text = sided(amount, currency, gap, after);

        return number < 0 ? `-${text}` : text;
      },
    );
  }
}

if (!HyperFormula.getRegisteredLanguagesCodes().includes("enUS")) {
  HyperFormula.registerLanguage("enUS", enUS);
}

HyperFormula.registerFunctionPlugin(CustomFunctionsPlugin, {
  enUS: {
    BALANCE_OF: "BALANCE_OF",
    FIXED: "FIXED",
    INTEGER_TO_AMOUNT: "INTEGER_TO_AMOUNT",
    FORMATNUMBER: "FORMATNUMBER",
    FORMATCURRENCY: "FORMATCURRENCY",
  },
});

const MONETARY = new Set(["amount", "balance", "parent_amount"]);

export type FormulaResult = NoErrorCellValue;

type Cell = string | number | boolean;

const cellOf = (key: string, raw: RuleField): Cell => {
  if (Predicate.isNumber(raw)) {
    return MONETARY.has(key) ? integerToAmount(raw) : raw;
  }

  if (Predicate.isBoolean(raw)) {
    return raw;
  }

  const text = Predicate.isString(raw) ? raw : "";

  return key.startsWith("parent_") ? `'${text}` : text;
};

const balancesOf = (transaction: RuleTransaction) =>
  new PrefetchedBalances(
    [...(transaction._balanceOfPrefetched ?? [])].map(([key, value]) => [
      key,
      integerToAmount(value),
    ]),
  );

export const executeFormula = (formula: string, transaction: RuleTransaction): FormulaResult => {
  if (!formula.startsWith("=")) {
    throw new Error("Formula must start with =");
  }

  const hf = HyperFormula.buildEmpty({
    licenseKey: "gpl-v3",
    language: "enUS",
    dateFormats: ["DD/MM/YYYY", "YYYY-MM-DD", "YYYY/MM/DD"],
    context: balancesOf(transaction),
  });

  try {
    const sheet = hf.getSheetId(hf.addSheet("Sheet1"));

    if (sheet === undefined) {
      throw new Error("Failed to create sheet");
    }

    const values: RuleTransaction = {
      ...transaction,
      today: currentDay(),
      account_name: transaction._account_name ?? "",
      category_name: transaction._category_name ?? "",
    };

    for (const [key, raw] of Object.entries(values)) {
      if (!key.startsWith("_")) {
        hf.addNamedExpression(key, cellOf(key, raw));
      }
    }

    hf.setCellContents({ sheet, col: 0, row: 0 }, [[formula]]);
    const value = hf.getCellValue({ sheet, col: 0, row: 0 });

    if (value instanceof DetailedCellError) {
      throw new TypeError(`Formula error: ${value.message}`);
    }

    return value;
  } finally {
    hf.destroy();
  }
};

export const extractBalanceOfLiterals = (formula: string): string[] => {
  const found: string[] = [];

  for (const match of formula.matchAll(/BALANCE_OF\s*\(\s*"(?<name>(?:[^"\\]|\\.)*)"\s*\)/giu)) {
    const decoded = defined(match.groups?.name).replaceAll('\\"', '"').replaceAll("\\\\", "\\");

    if (!found.includes(decoded)) {
      found.push(decoded);
    }
  }

  return found;
};
