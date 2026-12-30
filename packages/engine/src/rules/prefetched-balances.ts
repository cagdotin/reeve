export class PrefetchedBalances {
  private readonly balances: ReadonlyMap<string, number>;

  constructor(balances: Iterable<readonly [string, number]>) {
    this.balances = new Map(balances);
  }

  of(account: string): number {
    return this.balances.get(account) ?? 0;
  }
}
