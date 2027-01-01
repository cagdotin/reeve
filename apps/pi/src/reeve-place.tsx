import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useHost, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import type { Access, ViewRoute } from "@earendil-works/pi-roam/v1/web";
import { useEffectEvent, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import styles from "./app.module.css";
import { LedgerKind } from "./contract.ts";
import type { LedgerId, ServerStatus } from "./contract.ts";
import { messages } from "./messages.ts";
import { mountedOn } from "./mounted.ts";
import { Note, Problem } from "./notes.tsx";
import type { ReeveHost } from "./reeve-page.d.ts";
import { useRowEnd } from "./row-end.ts";
import { pageRoute } from "./route.ts";
import type { ReeveRoute } from "./route.ts";

const SERVER = ["server"] as const;

type Retry = Access<typeof LedgerKind.contract, "write">["startAgain"];

interface ServerNoticeProps {
  readonly status: ServerStatus;
  readonly retry: Retry | undefined;
}

const ServerNotice = ({ status, retry }: ServerNoticeProps) => {
  const { t } = useMessages(messages);
  const reeve = mountedOn(useHost());
  const action = useAction();
  const state = useSyncExternalStore(reeve.watch, reeve.state);
  if (status.kind === "problem") {
    return (
      <Problem detail={status.detail} title={status.title}>
        {retry === undefined || status.retry === null ? null : (
          <Button
            onClick={() => {
              void action.run((ctx) => retry(ctx));
            }}
            pending={action.pending}
          >
            {status.retry}
          </Button>
        )}
      </Problem>
    );
  }
  if (state === "failed") {
    return <Problem detail={t("pageFailedWhy")} title={t("pageFailed")} />;
  }
  return state === "on" ? null : <Note text={t("starting")} />;
};

interface ReevePlaceProps {
  readonly budget: WorkspaceId;
  readonly ledger: LedgerId;
  readonly route: ViewRoute<ReeveRoute>;
  readonly onAsk: ReeveHost["onAsk"];
}

export const ReevePlace = ({ budget, ledger, route, onAsk }: ReevePlaceProps) => {
  const reeve = mountedOn(useHost());
  const place = useRef<HTMLDivElement>(null);
  useRowEnd(place);
  const hold = useThing(LedgerKind, budget, ledger, SERVER);
  const href = route.value.kind === "page" ? route.value.href : null;

  const navigated = useEffectEvent<ReeveHost["onNavigate"]>((at) => {
    const next = pageRoute(at.href);
    if (at.replace) {
      route.replace(next);
    } else {
      route.go(next);
    }
  });
  const asked = useEffectEvent(onAsk);
  useLayoutEffect(() => {
    place.current?.append(reeve.element);
    const deafen = reeve.hear({
      onNavigate: (at) => {
        navigated(at);
      },
      onGo: (delta) => {
        history.go(delta);
      },
      onAsk: (ask) => {
        asked(ask);
      },
    });
    return () => {
      deafen();
      reeve.element.remove();
    };
  }, [reeve]);
  useLayoutEffect(() => {
    if (href !== null) {
      reeve.show(href);
    }
  }, [reeve, href]);
  return (
    <div className={styles.place} hidden={href === null}>
      <div className={styles.reeve} ref={place} />
      {hold.kind === "ready" ? (
        <ServerNotice
          retry={hold.held.can.write?.startAgain}
          status={hold.held.data.server ?? { kind: "idle" }}
        />
      ) : null}
    </div>
  );
};
