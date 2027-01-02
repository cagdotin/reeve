import { Layer } from "effect";
import { Toaster } from "@reeve/ui/toasts";
import { FetchFromBank } from "#accounts/services/FetchFromBank";
import * as operations from "#api/operations";
import { ReeveClient } from "#api/services/ReeveClient";
import { LastBook } from "#books/queries/LastBook";
import { RefreshBook } from "#connection/services/RefreshBook";
import { SavePreference } from "#preferences/services/SavePreference";
import { FrameSlots } from "#shell/services/FrameSlots";
import { AskHost } from "#host/services/AskHost";
import { StartOver } from "#host/services/StartOver";
import { Notify } from "#toasts/services/Notify";

const operationsLayer = Layer.mergeAll(
  Layer.empty,
  ...Object.values(operations).map(({ layer }) => layer),
);

export const appLayer = Layer.mergeAll(
  operationsLayer,
  AskHost.layer,
  FetchFromBank.layer,
  FrameSlots.layer,
  LastBook.layer,
  Notify.layer,
  RefreshBook.layer,
  SavePreference.layer,
  StartOver.layer,
).pipe(Layer.provideMerge(Layer.mergeAll(ReeveClient.layer, Toaster.layer)));
