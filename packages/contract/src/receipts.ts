import { formatAmount } from "./rules.ts";

export const RECEIPT_TOLERANCE = 1;

const decimal = (value: number): { readonly digits: bigint; readonly scale: number } => {
  const [mantissa = "0", exponent = "0"] = String(value).toLowerCase().split("e");
  const [whole = "0", fraction = ""] = mantissa.split(".");
  const scale = fraction.length - Number(exponent);
  const digits = BigInt(`${whole}${fraction}`);
  return scale >= 0 ? { digits, scale } : { digits: digits * 10n ** BigInt(-scale), scale: 0 };
};

export const lineAmount = (quantity: number, unitPrice: number): number => {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) {
    return Number.NaN;
  }
  const a = decimal(quantity);
  const b = decimal(unitPrice);
  const product = a.digits * b.digits;
  const scale = 10n ** BigInt(a.scale + b.scale);
  const negative = product < 0n;
  const magnitude = negative ? -product : product;
  const rounded = (magnitude * 2n + scale) / (scale * 2n);
  return Number(negative ? -rounded : rounded);
};

export interface LineAmounts {
  readonly quantity: number;
  readonly unitPrice: number | null;
  readonly lineTotal: number;
}

export const computedLineTotal = (line: Omit<LineAmounts, "lineTotal">): number | null =>
  line.unitPrice === null ? null : lineAmount(line.quantity, line.unitPrice);

export const lineMismatch = (line: LineAmounts): number | null => {
  const computed = computedLineTotal(line);
  if (computed === null) {
    return null;
  }
  const difference = line.lineTotal - computed;
  return Math.abs(difference) > RECEIPT_TOLERANCE ? difference : null;
};

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export interface ReceiptTotalsInput {
  readonly lines: readonly { readonly lineTotal: number }[];
  readonly adjustments: readonly { readonly amount: number }[];
  readonly payments: readonly { readonly amount: number }[];
  readonly total: number;
}

export interface ReceiptTotals {
  readonly itemsTotal: number;
  readonly adjustmentsTotal: number;
  readonly expectedTotal: number;
  readonly difference: number;
  readonly balanced: boolean;
  readonly paidAmount: number;
  readonly matched: boolean;
}

export const receiptTotals = (input: ReceiptTotalsInput): ReceiptTotals => {
  const itemsTotal = sum(input.lines.map((line) => line.lineTotal));
  const adjustmentsTotal = sum(input.adjustments.map((adjustment) => adjustment.amount));
  const expectedTotal = itemsTotal + adjustmentsTotal;
  const paidAmount = sum(input.payments.map((payment) => payment.amount));
  const difference = input.total - expectedTotal;
  return {
    itemsTotal,
    adjustmentsTotal,
    expectedTotal,
    difference,
    balanced: Math.abs(difference) <= RECEIPT_TOLERANCE,
    paidAmount,
    matched: input.payments.length > 0 && paidAmount === input.total,
  };
};

export const RECEIPT_STAGES = ["balance", "match", "categorize", "apply", "finished"] as const;

export type ReceiptStage = (typeof RECEIPT_STAGES)[number];

export const receiptStage = (status: {
  readonly balanced: boolean;
  readonly matched: boolean;
  readonly categorized: boolean;
  readonly applied: boolean;
}): ReceiptStage => {
  if (!status.balanced) {
    return "balance";
  }
  if (!status.matched) {
    return "match";
  }
  if (!status.categorized) {
    return "categorize";
  }
  return status.applied ? "finished" : "apply";
};

export const allocate = (given: number, givenWeights: readonly number[]): number[] => {
  const total = Math.round(given);
  const weights = givenWeights.map(Math.round);
  if (weights.length === 0) {
    return [];
  }
  let basis = weights;
  if (sum(basis) === 0) {
    basis = weights.map(Math.abs);
  }
  const whole = sum(basis);
  if (whole === 0) {
    return weights.map((_, index) => (index === 0 ? total : 0));
  }
  const divisor = BigInt(Math.abs(whole));
  const exact = basis.map((weight, index) => {
    const product = BigInt(total) * BigInt(weight) * BigInt(Math.sign(whole));
    const remainder = ((product % divisor) + divisor) % divisor;
    return { index, share: (product - remainder) / divisor, remainder };
  });
  const shares = exact.map(({ share }) => Number(share));
  const left = exact.reduce((sumSoFar, { remainder }) => sumSoFar + remainder, 0n) / divisor;
  const order = exact.toSorted((a, b) => Number(b.remainder - a.remainder) || a.index - b.index);
  for (const { index } of order.slice(0, Number(left))) {
    shares[index] = (shares[index] ?? 0) + 1;
  }
  return shares;
};

export const UNITS = ["piece", "pack", "g", "kg", "ml", "l", "oz", "lb", "fl_oz"] as const;

export type Unit = (typeof UNITS)[number];

export type Dimension = "count" | "mass" | "volume";

export const UNIT_INFO: Readonly<
  Record<Unit, { readonly dimension: Dimension; readonly factor: number }>
> = {
  piece: { dimension: "count", factor: 1 },
  pack: { dimension: "count", factor: 1 },
  g: { dimension: "mass", factor: 1 },
  kg: { dimension: "mass", factor: 1000 },
  oz: { dimension: "mass", factor: 28.349523125 },
  lb: { dimension: "mass", factor: 453.59237 },
  ml: { dimension: "volume", factor: 1 },
  l: { dimension: "volume", factor: 1000 },
  fl_oz: { dimension: "volume", factor: 29.5735295625 },
};

export const isUnit = (value: string): value is Unit => Object.hasOwn(UNIT_INFO, value);

export const dimensionOf = (unit: Unit): Dimension => UNIT_INFO[unit].dimension;

export const convertQuantity = (quantity: number, from: Unit, to: Unit): number | null => {
  const a = UNIT_INFO[from];
  const b = UNIT_INFO[to];
  return a.dimension === b.dimension ? (quantity * a.factor) / b.factor : null;
};

export interface PricedLine {
  readonly quantity: number;
  readonly unit: Unit | null;
  readonly lineTotal: number;
  readonly packSize: number | null;
}

export interface ProductMeasure {
  readonly unit: Unit;
  readonly size: number | null;
  readonly sizeUnit: Unit | null;
}

export const baseQuantity = (line: PricedLine, product: ProductMeasure): number | null => {
  const productDimension = dimensionOf(product.unit);
  const lineUnit = line.unit ?? "piece";
  const pieces = (dimensionOf(lineUnit) === "count" ? line.quantity : 0) * (line.packSize ?? 1);
  if (dimensionOf(lineUnit) !== "count") {
    return convertQuantity(line.quantity, lineUnit, product.unit);
  }
  if (productDimension === "count") {
    return pieces;
  }
  if (product.size === null || product.sizeUnit === null) {
    return null;
  }
  const perPiece = convertQuantity(product.size, product.sizeUnit, product.unit);
  return perPiece === null ? null : pieces * perPiece;
};

export const pricePerBase = (line: PricedLine, product: ProductMeasure): number | null => {
  const quantity = baseQuantity(line, product);
  if (quantity === null || quantity <= 0) {
    return null;
  }
  return Math.round((line.lineTotal / quantity) * 10_000) / 10_000;
};

export const normalizeText = (text: string): string =>
  text.normalize("NFKC").trim().replaceAll(/\s+/gu, " ").toLowerCase();

export const words = (text: string): string[] =>
  normalizeText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");

export const wordOverlap = (a: string, b: string): number => {
  const left = new Set(words(a));
  const right = new Set(words(b));
  if (left.size === 0 || right.size === 0) {
    return 0;
  }
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / Math.max(left.size, right.size);
};

const trigrams = (text: string): Set<string> => {
  const padded = `  ${words(text).join(" ")} `;
  const grams = new Set<string>();
  for (let at = 0; at + 3 <= padded.length; at += 1) {
    grams.add(padded.slice(at, at + 3));
  }
  return grams;
};

export const nameSimilarity = (a: string, b: string): number => {
  const left = words(a).join(" ");
  const right = words(b).join(" ");
  if (left === "" || right === "") {
    return 0;
  }
  if (left === right) {
    return 1;
  }
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  if (short.length >= 3 && ` ${long} `.includes(` ${short} `)) {
    return 0.8;
  }
  if (short.length >= 3 && long.replaceAll(" ", "").includes(short.replaceAll(" ", ""))) {
    return 0.8;
  }
  const x = trigrams(left);
  const y = trigrams(right);
  const shared = [...x].filter((gram) => y.has(gram)).length;
  return Math.round(((2 * shared) / (x.size + y.size)) * 1000) / 1000;
};

export const MATCH_WINDOW = { before: 3, after: 10 } as const;

export const AUTO_MATCH_DAYS = 3;

export const TIP_RATIO = 0.3;

export const SIMILAR_PAYEE = 0.5;

export interface MatchInput {
  readonly amount: number;
  readonly date: string;
  readonly payeeId: string | null;
  readonly payeeName: string | null;
}

export interface MatchCandidateInput {
  readonly amount: number;
  readonly claimed: number;
  readonly days: number;
  readonly payeeId: string | null;
  readonly payeeNames: readonly string[];
}

export interface MatchScore {
  readonly score: number;
  readonly amount: "exact" | "tip";
  readonly payee: number;
  readonly reasons: string[];
}

export const scoreMatch = (
  receipt: MatchInput,
  candidate: MatchCandidateInput,
): MatchScore | null => {
  if (candidate.days < -MATCH_WINDOW.before || candidate.days > MATCH_WINDOW.after) {
    return null;
  }
  const free = candidate.amount - candidate.claimed;
  if (receipt.amount === 0 || Math.sign(free) !== Math.sign(receipt.amount)) {
    return null;
  }
  const reasons: string[] = [];
  let amountScore: number;
  let amount: MatchScore["amount"];
  if (free === receipt.amount) {
    amount = "exact";
    amountScore = 1;
    reasons.push(
      candidate.claimed === 0 ? "same amount" : "same amount as what other receipts leave",
    );
  } else {
    const over = (free - receipt.amount) / receipt.amount;
    if (over <= 0 || over > TIP_RATIO) {
      return null;
    }
    amount = "tip";
    amountScore = 0.6 - over;
    reasons.push(`${Math.round(over * 100)}% more than the receipt: a tip?`);
  }
  const distance = Math.abs(candidate.days);
  const dateScore =
    candidate.days < 0
      ? 1 - distance / (MATCH_WINDOW.before + 1)
      : 1 - distance / (MATCH_WINDOW.after + 1);

  reasons.push(
    distance === 0
      ? "same day"
      : `${distance} day${distance === 1 ? "" : "s"} ${candidate.days < 0 ? "before" : "after"}`,
  );
  let payee = 0;
  if (receipt.payeeId !== null && candidate.payeeId === receipt.payeeId) {
    payee = 1;
    reasons.push("same payee");
  } else if (receipt.payeeName !== null) {
    const { payeeName } = receipt;
    payee = Math.max(0, ...candidate.payeeNames.map((name) => nameSimilarity(payeeName, name)));
    if (payee >= SIMILAR_PAYEE) {
      reasons.push("similar payee");
    }
  }
  const score = Math.round((0.5 * amountScore + 0.25 * dateScore + 0.25 * payee) * 1000) / 1000;
  return { score, amount, payee, reasons };
};

export const isSureMatch = (match: MatchScore, days: number): boolean =>
  match.amount === "exact" && Math.abs(days) <= AUTO_MATCH_DAYS && match.payee >= SIMILAR_PAYEE;

export interface SplitReceipt {
  readonly id: string;
  readonly amount: number;
  readonly lines: readonly {
    readonly budgetCategoryId: string | null;
    readonly lineTotal: number;
  }[];
}

export interface SplitPlanInput {
  readonly amount: number;
  readonly receipts: readonly SplitReceipt[];
  readonly remainderCategory: string | null;
  readonly currentCategory: string | null | undefined;
}

export type SplitPlan =
  | {
      readonly ok: true;
      readonly splits: readonly { readonly categoryId: string; readonly amount: number }[];
      readonly remainder: { readonly amount: number; readonly categoryId: string | null } | null;
      readonly spread: boolean;
    }
  | { readonly ok: false; readonly reason: string };

export const claimProblem = (amount: number, claims: readonly number[]): string | null => {
  const claimed = sum(claims);
  const fits =
    claims.every((claim) => Math.sign(claim) === Math.sign(amount)) &&
    Math.abs(claimed) <= Math.abs(amount);
  return fits
    ? null
    : `Receipts claim ${formatAmount(claimed)} of a transaction of ${formatAmount(amount)}: correct the transaction or unlink a receipt`;
};

const isTip = ({ receipts, remainderCategory }: SplitPlanInput, unclaimed: number): boolean => {
  const [only] = receipts;
  return (
    remainderCategory === null &&
    unclaimed !== 0 &&
    receipts.length === 1 &&
    only !== undefined &&
    Math.abs(unclaimed) <= Math.abs(only.amount) * TIP_RATIO
  );
};

export const planSplit = (input: SplitPlanInput): SplitPlan => {
  const claims = input.receipts.map((receipt) => receipt.amount);
  const problem = claimProblem(input.amount, claims);
  if (problem !== null) {
    return { ok: false, reason: problem };
  }
  const unclaimed = input.amount - sum(claims);
  const spread = isTip(input, unclaimed);
  const totals = new Map<string, number>();
  for (const receipt of input.receipts) {
    const unresolved = receipt.lines.filter((line) => line.budgetCategoryId === null).length;
    if (unresolved > 0) {
      return {
        ok: false,
        reason: `Receipt ${receipt.id} has ${unresolved} line(s) without a budget category`,
      };
    }
    if (receipt.lines.length === 0) {
      return { ok: false, reason: `Receipt ${receipt.id} has no lines` };
    }
    const byCategory = new Map<string, number>();
    for (const { budgetCategoryId, lineTotal } of receipt.lines) {
      if (budgetCategoryId !== null) {
        byCategory.set(budgetCategoryId, (byCategory.get(budgetCategoryId) ?? 0) + lineTotal);
      }
    }
    const share = spread ? input.amount : receipt.amount;
    const ids = [...byCategory.keys()];
    const amounts = allocate(share, [...byCategory.values()]);
    for (const [index, id] of ids.entries()) {
      totals.set(id, (totals.get(id) ?? 0) + (amounts[index] ?? 0));
    }
  }
  let remainder: { readonly amount: number; readonly categoryId: string | null } | null = null;
  if (unclaimed !== 0 && !spread) {
    const categoryId = input.remainderCategory ?? input.currentCategory;
    if (categoryId === undefined) {
      return {
        ok: false,
        reason: `${unclaimed} of the transaction is on no receipt and it has no single category to keep it on: give remainderCategory`,
      };
    }
    remainder = { amount: unclaimed, categoryId };
  }

  return {
    ok: true,
    splits: [...totals].map(([categoryId, amount]) => ({ categoryId, amount })),
    remainder,
    spread,
  };
};

export const isPlanApplied = (
  plan: Extract<SplitPlan, { ok: true }>,
  current: ReadonlyMap<string | null, number>,
): boolean => {
  const expected = new Map<string | null, number>(
    plan.splits.map((split) => [split.categoryId, split.amount]),
  );
  const keys = new Set([...expected.keys(), ...current.keys()]);
  const differences = [...keys].flatMap((key) => {
    const difference = (current.get(key) ?? 0) - (expected.get(key) ?? 0);
    return difference === 0 ? [] : [difference];
  });
  return plan.remainder === null
    ? differences.length === 0
    : differences.length === 1 && differences[0] === plan.remainder.amount;
};

export const nearestInTree = <A>(
  id: string | null,
  parentOf: (id: string) => string | null | undefined,
  value: (id: string) => A | null | undefined,
): A | null => {
  const seen = new Set<string>();
  for (
    let at: string | null | undefined = id;
    at !== null && at !== undefined && !seen.has(at);
    at = parentOf(at)
  ) {
    seen.add(at);
    const found = value(at);
    if (found !== null && found !== undefined) {
      return found;
    }
  }
  return null;
};
