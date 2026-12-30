import { Layer } from "effect";
import { Toaster } from "@reeve/ui-next/toasts";
import { BankStatus } from "#accounts/queries/BankStatus";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { CreateAccount } from "#accounts/services/CreateAccount";
import { FetchFromBank } from "#accounts/services/FetchFromBank";
import { ReeveClient } from "#api/services/ReeveClient";
import { LastBook } from "#books/queries/LastBook";
import { ListBooks } from "#books/queries/ListBooks";
import { CreateBook } from "#books/services/CreateBook";
import { SwitchBook } from "#books/services/SwitchBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { SavePreference } from "#preferences/services/SavePreference";
import { ListDashboards } from "#reports/queries/ListDashboards";
import { ListSavedReports } from "#reports/queries/ListSavedReports";
import { FrameSlots } from "#shell/services/FrameSlots";
import { Notify } from "#toasts/services/Notify";
import { Redo } from "#undo/services/Redo";
import { Undo } from "#undo/services/Undo";

const queries = Layer.mergeAll(
  BankStatus.layer,
  LastBook.layer,
  ListAccounts.layer,
  ListBooks.layer,
  ListDashboards.layer,
  ListSavedReports.layer,
);

const commands = Layer.mergeAll(
  CreateAccount.layer,
  CreateBook.layer,
  FetchFromBank.layer,
  Notify.layer,
  Redo.layer,
  RefreshBook.layer,
  SavePreference.layer,
  SwitchBook.layerBrowser,
  Undo.layer,
);

export const appLayer = Layer.mergeAll(queries, commands, FrameSlots.layer).pipe(
  Layer.provideMerge(Layer.mergeAll(ReeveClient.layer, Toaster.layer)),
);
