import { plural } from "#components/plural";

export interface DeleteRow {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly itemCategoryId: string | null;
  readonly totalPurchases: number;
}

export interface DeleteFacts {
  readonly count: number;
  readonly purchases: number;
  readonly kindLines: number;
  readonly kinds: number;
  readonly parent: string | null;
  readonly changes: readonly {
    readonly lines: number;
    readonly from: string;
    readonly to: string | null;
  }[];
}

export const deleteFacts = (
  rows: readonly DeleteRow[],
  ids: readonly string[],
  names: ReadonlyMap<string, string>,
): DeleteFacts => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const going = new Set(ids);

  const above = (row: DeleteRow) => {
    const chain: DeleteRow[] = [];
    const seen = new Set([row.id]);

    for (
      let at = row.parentId === null ? undefined : byId.get(row.parentId);
      at !== undefined && !seen.has(at.id);
      at = at.parentId === null ? undefined : byId.get(at.parentId)
    ) {
      seen.add(at.id);
      chain.push(at);
    }

    return chain;
  };

  const own = (row: DeleteRow) => {
    const parent = row.parentId === null ? undefined : byId.get(row.parentId);

    return row.itemCategoryId === (parent?.itemCategoryId ?? null) ? null : row.itemCategoryId;
  };

  const changes = new Map<string, { lines: number; from: string; to: string | null }>();
  let kindLines = 0;

  for (const row of rows) {
    if (going.has(row.id) || row.totalPurchases === 0) {
      continue;
    }

    const chain = above(row);

    if (!chain.some((each) => going.has(each.id))) {
      continue;
    }

    kindLines += row.totalPurchases;

    const after =
      [row, ...chain].filter((each) => !going.has(each.id)).find((each) => own(each) !== null)
        ?.itemCategoryId ?? null;

    if (row.itemCategoryId === null || row.itemCategoryId === after) {
      continue;
    }

    const key = `${row.itemCategoryId}|${after}`;

    const change = changes.get(key) ?? {
      lines: 0,
      from: names.get(row.itemCategoryId) ?? "",
      to: after === null ? null : (names.get(after) ?? ""),
    };

    change.lines += row.totalPurchases;
    changes.set(key, change);
  }

  const chosen = rows.filter((row) => going.has(row.id));
  const [only] = chosen;

  return {
    count: chosen.length,
    purchases: chosen.reduce((sum, row) => sum + row.totalPurchases, 0),
    kindLines,
    kinds: rows.filter(
      (row) => !going.has(row.id) && row.parentId !== null && going.has(row.parentId),
    ).length,
    parent:
      chosen.length === 1 && only?.parentId !== undefined && only?.parentId !== null
        ? (byId.get(only.parentId)?.name ?? null)
        : null,
    changes: [...changes.values()],
  };
};

const kindLinesSay = ({ count, kindLines, changes }: DeleteFacts, autoApply: boolean): string[] => {
  if (kindLines === 0) {
    return [];
  }

  const lines = [
    `${plural(kindLines, "purchase line")} on ${count === 1 ? "its" : "their"} kinds ${kindLines === 1 ? "stays on its kind" : "stay on those kinds"}.`,
  ];

  const [first] = changes;

  if (first === undefined) {
    return lines;
  }

  const reach = "Any without an item category of its own";

  if (changes.length > 1) {
    lines.push(`${reach} changes category or loses it.`);
  } else if (first.to === null) {
    lines.push(`${reach} loses ${first.from}.`);
  } else {
    lines.push(`${reach} changes from ${first.from} to ${first.to}.`);
  }

  if (changes.some((each) => each.to !== null)) {
    lines.push(
      autoApply
        ? "Auto-apply is on, so where a budget category changes with it, a receipt that was applied, or that this makes ready, is applied again and its transaction's split changes to match."
        : "Where a budget category changes with it, a receipt already applied stops counting as applied until you apply it again. Its transaction stays as it is.",
    );
  }

  if (changes.some((each) => each.to === null)) {
    lines.push(
      "Where a line is left with no budget category, its receipt stops counting as categorized and applied, and its transaction stays as it is.",
    );
  }

  return lines;
};

export const deleteConsequences = (
  facts: DeleteFacts & { readonly aliases: number; readonly autoApply: boolean },
): string[] => {
  const them = facts.count === 1 ? "it" : "them";
  const lines: string[] = [];

  if (facts.purchases > 0) {
    lines.push(
      `${plural(facts.purchases, "purchase line")} ${facts.purchases === 1 ? "stays on its receipt with its amount, and goes" : "stay on their receipts with their amounts, and go"} back to the unassigned lines, so ${facts.count === 1 ? "its" : "their"} price history goes.`,
      "A line that took its budget category through the product loses it, unless it has its own. Its receipt then stops counting as categorized and applied, and its transaction stays as it is.",
    );
  } else if (facts.kindLines === 0) {
    lines.push(`No receipt line uses ${them}.`);
  }

  lines.push(...kindLinesSay(facts, facts.autoApply));

  if (facts.aliases > 0) {
    lines.push(
      `${facts.aliases === 1 ? "1 alias" : `${facts.aliases} aliases`} ${facts.aliases === 1 ? "is" : "are"} deleted.`,
    );
  }

  if (facts.kinds > 0) {
    const go = facts.kinds === 1 ? "moves" : "move";
    lines.push(
      facts.count === 1 && facts.parent !== null
        ? `${plural(facts.kinds, "kind")} under it ${go} up to ${facts.parent}.`
        : `${plural(facts.kinds, "kind")} under ${them} ${go} up a level.`,
    );
  }

  lines.push("You can undo this.");

  return lines;
};
