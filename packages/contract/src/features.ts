export interface Features {
  readonly purchases: boolean;
}

export const FEATURES: Features = {
  purchases: false,
};

export const isPurchasesPath = (path: string): boolean =>
  ["/receipts", "/products", "/reports/items"].some(
    (root) => path === root || path.startsWith(`${root}/`),
  );

export const isPageEnabled = (path: string): boolean =>
  FEATURES.purchases || !isPurchasesPath(path);
