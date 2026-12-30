import { normalizeText } from "@reeve/contract/receipts";

export interface LineLike {
  readonly id: string;
  readonly text: string;
  readonly code: string | null;
  readonly date: string;
  readonly lineTotal: number;
  readonly payeeId: string | null;
  readonly payee: string | null;
  readonly suggestions: readonly { readonly score: number }[];
}

export interface LineGroup<Line extends LineLike> {
  readonly key: string;
  readonly line: Line;
  readonly lines: number;
  readonly total: number;
}

export const groupLines = <Line extends LineLike>(lines: readonly Line[]): LineGroup<Line>[] => {
  const groups = new Map<string, { key: string; line: Line; lines: number; total: number }>();

  for (const line of lines) {
    const key = `${line.payeeId}|${normalizeText(line.text)}`;
    const group = groups.get(key);

    if (group === undefined) {
      groups.set(key, { key, line, lines: 1, total: line.lineTotal });
    } else {
      group.lines += 1;
      group.total += line.lineTotal;
    }
  }

  return [...groups.values()];
};

export const matchesLine = (line: LineLike, query: string) => {
  const q = query.trim().toLowerCase();

  return (
    q === "" ||
    line.text.toLowerCase().includes(q) ||
    (line.payee ?? "").toLowerCase().includes(q) ||
    (line.code ?? "").toLowerCase().includes(q)
  );
};
