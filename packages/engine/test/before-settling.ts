import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";

const FIFTY_YEARS = 500_000;

const moveReceipts = (file: string, by: number) =>
  Effect.sync(() => {
    const client = new DatabaseSync(file);
    client.prepare("UPDATE receipts SET date = date + ?").run(by);
    client.close();
  });

export const beforeSettling = <A, E, R>(file: string, write: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    moveReceipts(file, -FIFTY_YEARS),
    () => write,
    () => moveReceipts(file, FIFTY_YEARS),
  );
