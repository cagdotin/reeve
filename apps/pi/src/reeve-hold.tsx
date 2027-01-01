import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import {
  PageConnection,
  useEvents,
  useHost,
  usePageSlot,
  useRegistry,
  useThing,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { LedgerKind } from "./contract.ts";
import { mountedOn, unmountFrom } from "./mounted.ts";
import { Opened } from "./own.web.ts";
import type { OpenedLedger } from "./own.web.ts";
import { useScheme } from "./scheme.ts";

const LEDGER_READ = ["server", "web"] as const;

const KeepsReeve = ({ workspace, ledger }: OpenedLedger) => {
  const reeve = mountedOn(useHost());
  const scheme = useScheme();
  const connected = useRegistry(PageConnection) === "connected";
  const hold = useThing(LedgerKind, workspace, ledger, LEDGER_READ);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const read = held?.can.read;
  const run = held?.data.server?.kind === "ready" ? held.data.server.run : null;
  const web = held?.data.web;

  useEvents(read?.changed, ({ value }) => {
    reeve.calls.changed(value.book);
  });
  useEffect(() => {
    reeve.calls.reached(read);
    void read?.wake(BACKGROUND_CONTEXT);
  }, [reeve, read]);
  useEffect(() => {
    reeve.calls.feedIs(connected && run !== null);
    return () => {
      reeve.calls.feedIs(false);
    };
  }, [reeve, connected, run]);
  useEffect(() => {
    if (web !== undefined && run !== null) {
      void reeve.start(web, scheme);
    }
  }, [reeve, web, run, scheme]);
  useEffect(() => {
    reeve.paint(scheme);
  }, [reeve, scheme]);
  return null;
};

export const ReeveHold = () => {
  const host = useHost();
  const [opened] = usePageSlot(Opened);
  useEffect(
    () => () => {
      void unmountFrom(host);
    },
    [host],
  );
  return opened === null ? null : <KeepsReeve {...opened} />;
};
