// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import {
  NotAvailable,
  useAction,
  useHeld,
  useHost,
  useLinks,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent } from "react";
import { BudgetDoor } from "./contract.ts";
import { messages } from "./messages.ts";
import { mountedOn } from "./mounted.ts";
import { Note, Problem } from "./notes.tsx";
import { pageRoute, reeveRoute } from "./route.ts";

const NO_READ = [] as const;

export const Door = () => {
  const { t } = useMessages(messages);
  const reeve = mountedOn(useHost());
  const links = useLinks();
  const door = useHeld(BudgetDoor, {}, NO_READ);
  const action = useAction();
  const open = door.kind === "ready" ? door.held.plain.open : undefined;
  const enter = useEffectEvent(async () => {
    if (open === undefined) {
      return;
    }
    const opened = await action.run((ctx) => open(ctx));
    if (opened.kind === "done") {
      links.replace(
        { kind: "workspace", workspace: opened.value.workspace },
        { kind: "piece", piece: reeveRoute.format(pageRoute(reeve.href)) },
      );
    }
  });
  useEffect(() => {
    void enter();
  }, [open]);
  if (door.kind === "unavailable") {
    return <NotAvailable />;
  }
  return action.error === undefined ? (
    <Note text={t("loading")} />
  ) : (
    <Problem detail={action.error} title={t("title")} />
  );
};
