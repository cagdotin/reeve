import { Effect } from "effect";
import {
  allocate,
  isPlanApplied,
  lineAmount,
  planSplit,
  receiptTotals,
} from "@reeve/contract/receipts";
import type { SplitPlanInput, SplitReceipt } from "@reeve/contract/receipts";
import * as fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { runsOr, SEED } from "./budget.ts";
import { freezeOnlyDate, isRefusal, openWorld, thawClock } from "./world.ts";
import { checkProperty, present } from "../helpers.ts";

const NEVER = 3_600_000;

const DAY = "2026-06-10";

const pure = { numRuns: runsOr(600), seed: SEED, includeErrorInReport: true };

const throughOperations = { numRuns: runsOr(25), seed: SEED, includeErrorInReport: true };

const sum = (values: readonly number[]) => values.reduce((total, each) => total + each, 0);

const cents = fc.integer({ min: -2_000_000_000, max: 2_000_000_000 });

const smallCents = fc.integer({ min: -100_000, max: 100_000 });

const weights = fc.array(fc.oneof(cents, smallCents, fc.constant(0)), {
  minLength: 1,
  maxLength: 12,
});

const nearlyCancelling = fc
  .record({
    lines: fc.array(cents, { minLength: 1, maxLength: 4 }),
    left: fc.oneof(fc.integer({ min: 1, max: 50 }), fc.integer({ min: -50, max: -1 })),
    thousandths: fc.integer({ min: -1000, max: 1000 }),
  })
  .map(({ lines, left, thousandths }) => {
    const each = [...lines, left - sum(lines)];
    const largest = Math.max(1, ...each.map(Math.abs));
    const most = Math.min(
      2_000_000_000,
      ((Number.MAX_SAFE_INTEGER - 1) / largest) * Math.abs(left),
    );
    return { each, total: Math.trunc((most * thousandths) / 1000) };
  });

const exactSum = (values: readonly number[]) =>
  values.reduce((total, each) => total + BigInt(each), 0n);

const magnitude = (value: bigint) => (value < 0n ? -value : value);

const canHoldEveryShare = (total: number, each: readonly number[]) => {
  const whole = magnitude(BigInt(sum(each)));
  const most = BigInt(Number.MAX_SAFE_INTEGER - 1);
  return (
    whole === 0n ||
    each.every((weight) => magnitude(BigInt(total) * BigInt(weight)) <= most * whole)
  );
};

const category = fc.constantFrom("a", "b", "c", "d");

const claimed = fc.record({
  amount: fc.integer({ min: 1, max: 1_000_000 }),
  lines: fc.array(fc.record({ budgetCategoryId: category, lineTotal: smallCents }), {
    minLength: 1,
    maxLength: 6,
  }),
});

const claims = {
  receipts: fc.array(claimed, { minLength: 1, maxLength: 2 }),
  isRefund: fc.boolean(),
  remainderCategory: fc.option(category, { nil: null }),
  currentCategory: fc.option(fc.option(category, { nil: null }), { nil: undefined }),
};

const planOf = (
  {
    receipts,
    isRefund,
    ...rest
  }: {
    readonly receipts: readonly {
      readonly amount: number;
      readonly lines: SplitReceipt["lines"];
    }[];
    readonly isRefund: boolean;
    readonly remainderCategory: string | null;
    readonly currentCategory: string | null | undefined;
  },
  unclaimed: number,
): SplitPlanInput => {
  const way = isRefund ? -1 : 1;
  return {
    ...rest,
    amount: way * (sum(receipts.map(({ amount }) => amount)) + unclaimed),
    receipts: receipts.map(({ amount, lines }, index) => ({
      id: `r${index}`,
      amount: way * amount,
      lines,
    })),
  };
};

const plan: fc.Arbitrary<SplitPlanInput> = fc
  .record({
    ...claims,
    unclaimed: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 1_000_000 })),
  })
  .map(({ unclaimed, ...drawn }) => planOf(drawn, unclaimed));

const overclaimed: fc.Arbitrary<SplitPlanInput> = fc
  .record({ ...claims, missing: fc.integer({ min: 1, max: 3_000_000 }) })
  .map(({ missing, ...drawn }) => planOf(drawn, -missing));

beforeAll(freezeOnlyDate);

afterAll(thawClock);

describe("receipt arithmetic", () => {
  it("allocate hands out exactly the total, in whole cents", () => {
    fc.assert(
      fc.property(cents, weights, (total, each) => {
        const shares = allocate(total, each);
        expect(shares).toHaveLength(each.length);
        expect(shares.every(Number.isInteger)).toBe(true);
        if (canHoldEveryShare(total, each)) {
          expect(shares.every(Number.isSafeInteger)).toBe(true);
          expect(exactSum(shares)).toBe(BigInt(total));
        }
      }),
      pure,
    );
  });

  it("allocate hands out exactly the total when the lines nearly cancel", () => {
    fc.assert(
      fc.property(nearlyCancelling, ({ total, each }) => {
        expect(exactSum(allocate(total, each))).toBe(BigInt(total));
      }),
      pure,
    );
  });

  it("allocate gives each share within a cent of its exact part", () => {
    fc.assert(
      fc.property(
        cents,
        fc.array(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 1, maxLength: 12 }),
        (total, each) => {
          const whole = BigInt(sum(each));
          for (const [index, share] of allocate(total, each).entries()) {
            const off = BigInt(share) * whole - BigInt(total) * BigInt(present(each[index]));
            expect(magnitude(off) <= whole).toBe(true);
          }
        },
      ),
      pure,
    );
  });

  it("lineAmount is the product of two decimals, rounded half away from zero", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        fc.integer({ min: 0, max: 3 }),
        (quantityDigits, quantityScale, priceDigits, priceScale) => {
          const scale = 10n ** BigInt(quantityScale + priceScale);
          const product = BigInt(quantityDigits) * BigInt(priceDigits);
          const size = product < 0n ? -product : product;
          const rounded = (size * 2n + scale) / (scale * 2n);
          const expected = Number(product < 0n ? -rounded : rounded);
          const [quantity, price] = [
            quantityDigits / 10 ** quantityScale,
            priceDigits / 10 ** priceScale,
          ];
          expect(lineAmount(quantity, price) + 0).toBe(expected + 0);
          expect(lineAmount(price, quantity) + 0).toBe(expected + 0);
        },
      ),
      pure,
    );
  });

  it("lineAmount rounds an exact midpoint away from zero, where floats fall short of it", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 1, max: 1000 }),
        fc.boolean(),
        (thousandths, hundreds, negative) => {
          const digits = (2 * thousandths + 1) * 5;
          const price = (2 * hundreds - 1) * 100;
          const exactTimesTwo = (digits * price) / 500;
          const expected = (exactTimesTwo + 1) / 2;
          const sign = negative ? -1 : 1;
          expect(
            lineAmount((sign * digits) / 1000, price),
            "Five thousandths of an odd count times a multiple of 100 ends in exactly .5.",
          ).toBe(sign * expected);
        },
      ),
      pure,
    );
  });

  it("a receipt's difference is what an adjustment needs to balance it", () => {
    fc.assert(
      fc.property(
        fc.array(smallCents, { maxLength: 8 }),
        fc.array(smallCents, { maxLength: 4 }),
        smallCents,
        (lines, adjustments, total) => {
          const input = {
            lines: lines.map((lineTotal) => ({ lineTotal })),
            adjustments: adjustments.map((amount) => ({ amount })),
            payments: [],
            paidOutside: null,
            total,
          };
          const { expectedTotal, difference } = receiptTotals(input);
          expect(expectedTotal + difference).toBe(total);
          const fixed = receiptTotals({
            ...input,
            adjustments: [...input.adjustments, { amount: difference }],
          });
          expect(fixed.difference).toBe(0);
          expect(fixed.balanced).toBe(true);
        },
      ),
      pure,
    );
  });

  it("a split plan places every cent of the transaction, and reads back as applied", () => {
    fc.assert(
      fc.property(plan, (input) => {
        const result = planSplit(input);
        if (!result.ok) {
          if (input.currentCategory !== undefined) {
            throw new Error(result.reason);
          }
          return;
        }
        const placed = sum(result.splits.map((split) => split.amount));
        expect(placed + (result.remainder?.amount ?? 0)).toBe(input.amount);
        expect(result.splits.every((split) => Number.isSafeInteger(split.amount))).toBe(true);
        const current = new Map<string | null, number>();
        for (const split of result.splits) {
          current.set(split.categoryId, split.amount);
        }
        if (result.remainder !== null) {
          const on = result.remainder.categoryId;
          current.set(on, (current.get(on) ?? 0) + result.remainder.amount);
        }
        expect(isPlanApplied(result, current)).toBe(true);
      }),
      pure,
    );
  });

  it("a split plan is refused when receipts claim more than the transaction, or go the other way", () => {
    fc.assert(
      fc.property(overclaimed, (input) => {
        expect(planSplit(input).ok).toBe(false);
      }),
      pure,
    );
  });
});

const lineDraw = fc.record({
  price: fc.integer({ min: -30_000, max: 30_000 }),
  quantity: fc.constantFrom(1, 2, 3, 0.5, 0.25, 1.337),
  category: fc.nat({ max: 99 }),
});

const adjustmentDraw = fc.record({
  kind: fc.constantFrom("tax", "discount", "tip", "fee", "deposit", "rounding", "coupon"),
  amount: fc.integer({ min: -2000, max: 2000 }),
});

const purchase = fc.record({
  lines: fc.array(lineDraw, { minLength: 1, maxLength: 6 }),
  adjustments: fc.array(adjustmentDraw, { maxLength: 3 }),
  extra: fc.oneof(fc.constant(0), fc.integer({ min: -50_000, max: 50_000 })),
  remainderCategory: fc.option(fc.nat({ max: 99 }), { nil: null, freq: 2 }),
});

describe("a receipt applied to its transaction", () => {
  it.effect(
    "keeps the transaction's amount, puts each category's share on it, and reads as applied",
    () =>
      checkProperty(
        [purchase],
        (drawn) =>
          Effect.gen(function* keepsTheTransactionSAmountPuts() {
            const world = yield* openWorld;
            const account = (yield* world.call("create_account", { name: "Checking" })).id;
            const groups = yield* world.call("list_categories");
            const categories: string[] = groups
              .filter((group) => !group.isIncome)
              .flatMap((group) => group.categories.map((each) => each.id));
            const categoryOf = (index: number) => present(categories[index % categories.length]);
            const lines = drawn.lines.map((line, index) => ({
              text: `Line ${index}`,
              quantity: line.quantity,
              unitPrice: line.price,
              budgetCategoryId: categoryOf(line.category),
            }));

            const made = yield* world.call("create_receipt", {
              date: DAY,
              total: 1,
              lines,
              adjustments: drawn.adjustments,
            });
            const expected = made.receipt.status.expectedTotal;
            if (expected === 0) {
              return;
            }
            yield* world.call("update_receipt", { id: made.receipt.id, total: expected });
            const paid = expected + drawn.extra;
            if (Math.sign(paid) !== Math.sign(expected)) {
              return;
            }
            const { id } = yield* world.call("create_transaction", {
              date: DAY,
              account,
              amount: -paid,
            });

            yield* world.call("link_receipt_payment", {
              receipt: made.receipt.id,
              transaction: id,
              amount: Math.abs(paid) < Math.abs(expected) ? paid : expected,
            });

            const remainder =
              drawn.remainderCategory === null
                ? {}
                : { remainderCategory: categoryOf(drawn.remainderCategory) };

            const planned = yield* world.call("receipt_split_preview", {
              id: made.receipt.id,
              ...remainder,
            });

            const applied = yield* world.call("apply_receipt_to_transaction", {
              id: made.receipt.id,
              ...remainder,
            });
            const tx = yield* world.call("get_transaction", { id });
            const own = tx.postings.find((posting) => posting.accountId === account);
            expect(present(own).amount, "the bank's amount").toBe(-paid);
            expect(applied.receipt.status.applied, "reads as applied").toBe(true);
            const others = tx.postings.filter((posting) => posting !== own);
            expect(sum(others.map((posting) => posting.amount)), "every cent").toBe(paid);
            const ledger = yield* world.call("list_ledger_accounts");
            const uncategorized = ledger.find((each) => each.system === "uncategorized")?.id;
            expect(
              others.map((posting) => ({
                categoryId: posting.accountId === uncategorized ? null : posting.accountId,
                amount: -posting.amount,
              })),
              "what the preview said",
            ).toEqual(
              planned.splits.map((split) => ({
                categoryId: split.categoryId,
                amount: split.amount,
              })),
            );
            yield* world.call("apply_receipt_to_transaction", {
              id: made.receipt.id,
              ...remainder,
            });
            expect(yield* world.call("get_transaction", { id }), "applying it again").toEqual(tx);
          }).pipe(
            Effect.catchIf(isRefusal, (refusal) =>
              Effect.die(new Error(`refused: ${refusal.message}`, { cause: refusal })),
            ),
          ),
        throughOperations,
      ),
    {
      // oxlint-disable-next-line landmines/no-flake-masking-timeout -- REEVE_PROPERTY_RUNS scales this property far past the default budget (pnpm test:properties, the benchmark)
      timeout: NEVER,
    },
  );
});
