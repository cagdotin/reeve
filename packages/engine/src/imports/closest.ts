import { addDays } from "@reeve/contract/rules";

interface Matchable {
  readonly date: string;
  readonly payeeId: string | null;
  readonly notes: string | null;
}

interface Reach<Row, Candidate> {
  readonly days: number;
  readonly fits: (row: Row, candidate: Candidate) => boolean;
}

export const pairClosest = <Row extends Matchable, Candidate extends Matchable>(
  rows: readonly Row[],
  candidates: readonly Candidate[],
  { days, fits }: Reach<Row, Candidate>,
): ReadonlyMap<Row, Candidate> => {
  const places = new Map(candidates.map((candidate, place) => [candidate, place]));
  const placeOf = (candidate: Candidate) => places.get(candidate) ?? 0;
  const byDay = Map.groupBy(candidates, (candidate) => candidate.date);
  const pairs = new Map<Row, Candidate>();
  const claim = (away: number, isAlike: (row: Row, candidate: Candidate) => boolean) => {
    for (const row of rows.filter((each) => !pairs.has(each))) {
      const [found] = [addDays(row.date, -away), addDays(row.date, away)]
        .flatMap((day) => {
          const nearest = byDay.get(day)?.find((each) => isAlike(row, each) && fits(row, each));
          return nearest ?? [];
        })
        .toSorted((a, b) => placeOf(a) - placeOf(b));
      if (found !== undefined) {
        pairs.set(row, found);
        const day = byDay.get(found.date) ?? [];
        day.splice(day.indexOf(found), 1);
      }
    }
  };
  const isOfPayee = (row: Row, candidate: Candidate) => row.payeeId === candidate.payeeId;
  for (const isWanted of [isOfPayee, () => true]) {
    for (let away = 0; away <= days; away += 1) {
      claim(away, (row, each) => isWanted(row, each) && row.notes === each.notes);
      claim(away, isWanted);
    }
  }
  return pairs;
};
