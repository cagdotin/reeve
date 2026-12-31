import type { Transaction } from "@reeve/contract";
import { addDays } from "@reeve/contract/rules";
import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import { Toaster } from "@reeve/ui/toasts";
import { orNoop, orToast } from "#api/operation";
import { ReeveClient } from "#api/services/ReeveClient";
import { bankLines, COPY_DAYS, copyOf, DeletionSchema, deletionOf } from "../deletion.ts";
import type { BankLine } from "../deletion.ts";

const AT_ONCE = 8;

export class InspectDeletion extends Command.Service<InspectDeletion>()(
  "register/InspectDeletion",
  {
    args: { book: Schema.String, ids: Schema.Array(Schema.String) },
    success: orNoop(DeletionSchema),
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* inspectDeletion() {
      const { operations } = yield* ReeveClient;
      const toaster = yield* Toaster;
      const read = (book: string, ids: readonly string[]) =>
        Effect.forEach(ids, (id) => operations.get_transaction({ params: { book, id } }), {
          concurrency: AT_ONCE,
        });

      const nearby = Effect.fnUntraced(function* nearby(book: string, line: BankLine) {
        const { date, id } = line.transaction;
        const { rows } = yield* operations.list_transactions({
          params: { book },
          query: {
            account: line.link.account,
            from: addDays(date, -COPY_DAYS),
            to: addDays(date, COPY_DAYS),
          },
        });

        return yield* read(
          book,
          rows.flatMap(({ amount, transactionId }) =>
            amount === line.amount && transactionId !== id ? [transactionId] : [],
          ),
        );
      });

      const findCopy = Effect.fnUntraced(function* findCopy(
        book: string,
        lines: readonly BankLine[],
        selected: readonly Transaction[],
      ) {
        const [line, ...others] = lines;
        if (line === undefined || others.length > 0) {
          return null;
        }
        return copyOf(line, selected.length === 2 ? selected : yield* nearby(book, line));
      });

      const inspect = Effect.fnUntraced(function* inspect(book: string, ids: readonly string[]) {
        const [transactions, { links }] = yield* Effect.all(
          [read(book, ids), operations.bank_status({ params: { book } })],
          { concurrency: "unbounded" },
        );
        const lines = bankLines(transactions, links);
        return deletionOf(transactions, lines, yield* findCopy(book, lines, transactions));
      });
      return ({ book, ids }) => inspect(book, ids).pipe(orToast(toaster));
    }),
  );
}
