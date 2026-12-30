import { Layer } from "effect";
import { ListCategories } from "#categories/queries/ListCategories";
import { ListPayees } from "#payees/queries/ListPayees";
import { transactionRulesLayer } from "#rules/layers";
import { GetTransaction } from "./queries/GetTransaction.ts";
import { CreateTransaction } from "./services/CreateTransaction.ts";
import { DeleteTransactions } from "./services/DeleteTransactions.ts";
import { InspectDeletion } from "./services/InspectDeletion.ts";
import { MergeTransactions } from "./services/MergeTransactions.ts";
import { UpdateTransaction } from "./services/UpdateTransaction.ts";

export const recordEditorLayer = Layer.mergeAll(
  CreateTransaction.layer,
  DeleteTransactions.layer,
  GetTransaction.layer,
  InspectDeletion.layer,
  ListCategories.layer,
  ListPayees.layer,
  MergeTransactions.layer,
  UpdateTransaction.layer,
  transactionRulesLayer,
);
