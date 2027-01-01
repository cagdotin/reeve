import type { OperationName } from "@reeve/contract/catalog";
import { categoryLevels, formatAmount } from "@reeve/contract/rules";
import type { OperationSuccess } from "@reeve/engine";
import { Match } from "effect";

const money = (amount: number) => formatAmount(amount).padStart(14);

const indent = (level: number | undefined) => "  ".repeat(level ?? 0);

type TransactionRow = OperationSuccess<"list_transactions">["rows"][number];

const counterpartText = (counterpart: TransactionRow["counterpart"]): string =>
  Match.value(counterpart).pipe(
    Match.when({ kind: "split" }, ({ count }) => `Split (${count})`),
    Match.when({ kind: "uncategorized" }, () => "Uncategorized"),
    Match.when({ kind: "transfer" }, ({ name }) => `→ ${name}`),
    Match.orElse(({ name }) => name),
  );

const renderers = {
  list_books: (books) =>
    books.length === 0
      ? ["No books"]
      : books.map(
          ({ id, name, problem }) =>
            `${id.padEnd(24)} ${problem === undefined ? name : `cannot be opened: ${problem}`}`,
        ),
  list_accounts: (accounts) =>
    accounts.length === 0
      ? ["No accounts"]
      : accounts.map(
          (account) =>
            `${account.id}  ${account.name.padEnd(28)} ${money(account.balance)}  ${account.onBudget ? "budget" : "off budget"}${account.closed ? "  closed" : ""}`,
        ),
  list_categories: (groups) =>
    groups.flatMap((group) => {
      const levels = categoryLevels(group.categories);
      return [
        `${group.name}${group.isIncome ? " (income)" : ""}${group.hidden ? " (hidden)" : ""}  ${group.id}`,
        ...group.categories.map(
          (category) =>
            `  ${category.id}  ${indent(levels.get(category.id))}${category.name}${category.hidden ? " (hidden)" : ""}`,
        ),
      ];
    }),
  list_payees: (payees) =>
    payees.map((payee) => `${payee.id}  ${payee.name}  (${payee.transactionCount})`),
  list_transactions: ({ rows, total }) => [
    ...rows.map((row) => {
      const other = counterpartText(row.counterpart);
      return `${row.date}  ${(row.payee ?? "").padEnd(24).slice(0, 24)}  ${other.padEnd(22).slice(0, 22)} ${money(row.amount)}${row.balance === null ? "" : money(row.balance)}  ${row.cleared ? "c" : " "}  ${row.transactionId}`;
    }),
    `${rows.length} of ${total}`,
  ],
  get_budget: (view) =>
    view.months.flatMap((month) => {
      const byId = new Map(month.categories.map((category) => [category.id, category]));
      const { summary } = month;
      return [
        `${month.month}  ${
          summary.type === "envelope"
            ? `To Budget ${formatAmount(summary.toBudget)}  (income ${formatAmount(summary.income)}, budgeted ${formatAmount(-summary.totalBudgeted)}, held ${formatAmount(summary.hold)})`
            : `Saved ${formatAmount(summary.saved)} of ${formatAmount(summary.budgetedSaved)} budgeted`
        }`,
        `${"".padEnd(30)} ${"Budgeted".padStart(14)}${"Spent".padStart(14)}${"Balance".padStart(14)}`,
        ...view.groups.flatMap((group) => {
          const levels = categoryLevels(group.categories);
          const parents = new Set(group.categories.map((category) => category.parentId));
          return [
            group.name,
            ...group.categories.flatMap((category) => {
              const row = byId.get(category.id);
              if (row === undefined) {
                return [];
              }
              const pad = indent(levels.get(category.id));
              const name = `${pad}${category.name}`.padEnd(28).slice(0, 28);
              const { total } = row;
              return [
                `  ${name} ${money(row.budgeted)}${money(row.spent)}${money(row.balance)}${row.carryover ? " →" : ""}`,
                ...(parents.has(category.id)
                  ? [
                      `  ${`${pad}  incl. sub`.padEnd(28).slice(0, 28)} ${money(total.budgeted)}${money(total.spent)}${money(total.balance)}`,
                    ]
                  : []),
              ];
            }),
          ];
        }),
        ...(view.uncategorized.count > 0
          ? [
              `${view.uncategorized.count} uncategorized transactions (${formatAmount(view.uncategorized.amount)})`,
            ]
          : []),
        "",
      ];
    }),
  list_receipts: ({ receipts, total }) => [
    ...receipts.map(
      (receipt) =>
        `${receipt.date}  ${(receipt.payee ?? "").padEnd(24).slice(0, 24)} ${money(receipt.total)}  ${receiptFlags(receipt.status)}  ${receipt.id}`,
    ),
    `${receipts.length} of ${total}`,
  ],
  get_receipt: (receipt) => [
    `${receipt.date}${receipt.time === null ? "" : ` ${receipt.time}`}  ${receipt.payee ?? "(no store)"}  ${receipt.id}`,
    ...receipt.lines.map(
      (line) =>
        `  ${String(line.position).padStart(3)}  ${line.text.padEnd(30).slice(0, 30)} ${String(line.quantity).padStart(6)} ${(line.unit ?? "").padEnd(5)}${money(line.lineTotal)}  ${line.product ?? "-"} / ${line.effectiveBudgetCategory ?? "no category"}  ${line.id}`,
    ),
    ...receipt.adjustments.map(
      (adjustment) =>
        `       ${`${adjustment.kind}${adjustment.description === null ? "" : ` ${adjustment.description}`}`.padEnd(43).slice(0, 43)}${money(adjustment.amount)}  ${adjustment.id}`,
    ),
    `       ${"Expected".padEnd(43)}${money(receipt.status.expectedTotal)}`,
    `       ${"Total".padEnd(43)}${money(receipt.total)}`,
    ...receipt.payments.map(
      (payment) =>
        `  paid ${formatAmount(payment.amount)} by ${payment.transactionId} (${payment.date}, ${payment.account ?? "?"})${payment.applied ? " applied" : ""}`,
    ),
    ...receipt.photos.map((photo) => `  photo ${photo.path}  ${photo.id}`),
    `  ${receiptFlags(receipt.status)}`,
    ...receipt.warnings.map((warning) => `  ! ${warning.message}`),
  ],
  get_product: ({ name, id, unit, aliases, kinds, summary, stores, history }) => {
    const price = (value: number | null) =>
      value === null ? "-" : `${formatAmount(Math.round(value))}/${unit}`;
    return [
      `${name}  ${id}`,
      `  ${summary.purchases} purchases, ${formatAmount(summary.spent)}${summary.lastBought === null ? "" : `, last bought ${summary.lastBought}`}`,
      ...kinds.map((kind) => `  kind   ${kind.name}  ${kind.purchases} purchases  ${kind.id}`),
      ...aliases.map(
        (alias) =>
          `  ${alias.rejected ? "not  " : "alias"}  ${alias.text}${alias.code === null ? "" : ` (${alias.code})`}  ${alias.payee ?? "any store"}  ${alias.id}`,
      ),
      ...stores.map(
        (store) => `  store  ${(store.payee ?? "(no store)").padEnd(20)} ${price(store.latest)}`,
      ),
      ...history.map(
        (point) =>
          `${point.date}  ${(point.payee ?? "").padEnd(20).slice(0, 20)} ${String(point.quantity).padStart(7)} ${(point.unit ?? "").padEnd(5)}${money(point.lineTotal)}  ${price(point.pricePerBase)}${point.productId === id ? "" : `  ${point.product}`}`,
      ),
    ];
  },
} satisfies {
  readonly [K in OperationName]?: (result: OperationSuccess<K>) => readonly string[];
};

const RENDERERS: ReadonlyMap<string, (result: never) => readonly string[]> = new Map(
  Object.entries(renderers),
);

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Connection.run answers with the decoded success of an operation picked by name at runtime, so the result arrives typed unknown.
export const renderSuccess = (name: string, result: unknown): readonly string[] | undefined => {
  const render = RENDERERS.get(name);

  // SAFETY: `name` keys both the renderer and the operation that produced `result`, so the result is that renderer's OperationSuccess.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the renderer's parameter type depends on the runtime name.
  return render === undefined ? undefined : render(result as never);
};

const receiptFlags = (status: {
  readonly balanced: boolean;
  readonly matched: boolean;
  readonly categorized: boolean;
  readonly applied: boolean;
}) =>
  [
    status.balanced ? "balanced" : "unbalanced",
    status.matched ? "matched" : "unmatched",
    status.categorized ? "categorized" : "uncategorized",
    ...(status.applied ? ["applied"] : []),
  ].join(", ");
