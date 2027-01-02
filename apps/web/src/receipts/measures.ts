import type { AdjustmentKind, ItemCategory, ReceiptLine } from "@reeve/contract/catalog";
import type { Unit } from "@reeve/contract/receipts";
import { parseAmount } from "@reeve/contract/rules";
import type { MoneyFormat } from "@reeve/contract/rules";
import type { Choice } from "@reeve/ui/choice";

export const photoUrl = (book: string, photo: string) =>
  `/api/books/${encodeURIComponent(book)}/receipt-photos/${encodeURIComponent(photo)}/file`;

const SHOWN_IMAGES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export const isShownImage = (mimeType: string) => SHOWN_IMAGES.has(mimeType);

const PRICE_SCALE = 10_000;

export const parsePrice = (text: string, money: MoneyFormat): number | null => {
  if (text.trim() === "") {
    return null;
  }
  const scaled = parseAmount(`(${text})*${PRICE_SCALE}`, money);
  return scaled === null ? null : scaled / PRICE_SCALE;
};

export const formatPrice = (amount: number, formatMoney: (amount: number) => string): string => {
  if (Number.isInteger(amount)) {
    return formatMoney(amount);
  }
  const decimal = formatMoney(1).replaceAll(/\d/gu, "").at(-1) ?? ".";
  const text = (amount / 100).toFixed(4).replace(/0+$/u, "");
  return text.replace(".", decimal);
};

export const parseQuantity = (text: string): number | null => {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() === "" || !Number.isFinite(value) ? null : value;
};

export const UNIT_LABELS: Record<Unit, string> = {
  piece: "pc",
  pack: "pack",
  g: "g",
  kg: "kg",
  ml: "ml",
  l: "L",
  oz: "oz",
  lb: "lb",
  fl_oz: "fl oz",
};

interface ShownUnit {
  readonly label: string;
  readonly factor: number;
}

export const displayUnit = (unit: Unit): ShownUnit => {
  if (unit === "g") {
    return { label: "kg", factor: 1000 };
  }
  if (unit === "ml") {
    return { label: "L", factor: 1000 };
  }
  return { label: UNIT_LABELS[unit], factor: 1 };
};

export const itemCategoryItems = (categories: readonly ItemCategory[]): Choice[] =>
  categories.map((category) => ({
    value: category.id,
    label: category.name,
    depth: category.depth,
  }));

export const textOrNull = (text: string) => {
  const trimmed = text.trim();
  return trimmed === "" ? null : trimmed;
};

export const ADJUSTMENT_LABELS: Record<AdjustmentKind, string> = {
  tax: "Tax",
  discount: "Discount",
  coupon: "Coupon",
  tip: "Tip",
  deposit: "Deposit",
  fee: "Fee",
  rounding: "Rounding",
  other: "Other",
};

export const lineName = ({ product, text }: Pick<ReceiptLine, "product" | "text">) => {
  const name = product ?? text;
  return name === "" ? "No text" : name;
};

export const quantityText = (
  { quantity, unit, unitPrice }: Pick<ReceiptLine, "quantity" | "unit" | "unitPrice">,
  formatMoney: (amount: number) => string,
): string => {
  const isOne = quantity === 1 && (unit === null || unit === "piece");
  if (isOne) {
    return "";
  }
  const amount =
    unit === null || unit === "piece" ? String(quantity) : `${quantity} ${UNIT_LABELS[unit]}`;
  return unitPrice === null ? amount : `${amount} × ${formatPrice(unitPrice, formatMoney)}`;
};
