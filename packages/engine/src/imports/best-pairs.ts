export interface Pair<Row, Candidate> {
  readonly row: Row;
  readonly candidate: Candidate;
  readonly marks: readonly boolean[];
}

interface Weighed<Row, Candidate> {
  readonly row: Row;
  readonly candidate: Candidate;
  readonly weight: bigint;
}

const weighed = <Row, Candidate>(pairs: readonly Pair<Row, Candidate>[]) => {
  const byRow = new Map<Row, Weighed<Row, Candidate>[]>(pairs.map(({ row }) => [row, []]));
  const base = BigInt(byRow.size + 1);
  for (const { candidate, marks, row } of pairs) {
    const weight = marks.reduce((sum, mark) => sum * base + (mark ? 1n : 0n), 0n);
    byRow.get(row)?.push({ row, candidate, weight });
  }
  return byRow;
};

interface Move<Row, Candidate> {
  readonly gain: bigint;
  readonly pair: Weighed<Row, Candidate> | undefined;
}

const bestMove = <Row, Candidate>(
  first: Row,
  byRow: ReadonlyMap<Row, readonly Weighed<Row, Candidate>[]>,
  taken: ReadonlyMap<Candidate, Weighed<Row, Candidate>>,
) => {
  const reached = new Map<Candidate, Move<Row, Candidate>>();
  const waiting = [{ row: first, gain: 0n }];
  let best: Move<Row, Candidate> = { gain: 0n, pair: undefined };
  for (const { gain: before, row } of waiting) {
    for (const pair of byRow.get(row) ?? []) {
      const holder = taken.get(pair.candidate);
      const step = { gain: before + pair.weight - (holder?.weight ?? 0n), pair };
      const known = reached.get(pair.candidate);
      if (holder?.row === row || (known !== undefined && known.gain >= step.gain)) {
        continue;
      }
      reached.set(pair.candidate, step);
      best = step.gain > best.gain ? step : best;
      if (holder !== undefined) {
        waiting.push({ row: holder.row, gain: step.gain });
      }
    }
  }
  return { last: best.pair, reached };
};

export const bestPairs = <Row, Candidate>(
  pairs: readonly Pair<Row, Candidate>[],
): ReadonlyMap<Row, Candidate> => {
  const byRow = weighed(pairs);
  const taken = new Map<Candidate, Weighed<Row, Candidate>>();
  const held = new Map<Row, Candidate>();
  for (const first of byRow.keys()) {
    const { last, reached } = bestMove(first, byRow, taken);
    const dropped = last === undefined ? undefined : taken.get(last.candidate);
    if (dropped !== undefined) {
      held.delete(dropped.row);
    }
    let pair = last;
    while (pair !== undefined) {
      const left = held.get(pair.row);
      taken.set(pair.candidate, pair);
      held.set(pair.row, pair.candidate);
      pair = left === undefined ? undefined : reached.get(left)?.pair;
    }
  }
  return held;
};
