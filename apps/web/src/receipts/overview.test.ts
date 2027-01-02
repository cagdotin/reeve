import { describe, expect, it } from "vitest";
import { receiptOverview } from "#testing/fixtures";
import { attentionItems } from "./overview.ts";

const { attention } = receiptOverview();

const format = (amount: number) => (amount / 100).toFixed(2);

const openOf = (counts: Partial<typeof attention>, check: string) =>
  attentionItems({ ...attention, ...counts }, format).find((each) => each.check === check)?.open;

describe("attentionItems", () => {
  it("counts only what a person can act on", () => {
    const items = attentionItems({ ...attention, noLines: 2, noPayment: 5, old: 3 }, format);
    expect(items.every(({ count }) => count === 0)).toBe(true);
  });
  it("speaks of one receipt and of several", () => {
    expect(openOf({ paymentFound: 1 }, "payment_found")).toBe("receipt has a payment to confirm");
    expect(openOf({ paymentFound: 2 }, "payment_found")).toBe("receipts have a payment to confirm");
    expect(openOf({ off: 2, offAmount: 130 }, "off")).toBe("receipts don't add up, by 1.30 in all");
    expect(
      openOf({ uncategorizedLines: 1, uncategorizedLineCount: 3 }, "uncategorized_lines"),
    ).toBe("receipt has 3 lines without a category");
  });
});
