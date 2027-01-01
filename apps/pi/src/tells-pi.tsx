import { Button, Text } from "@earendil-works/elanor-react";
import { uuidv7 } from "@earendil-works/pi-roam/v1";
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
  PageConnection,
  useAction,
  useHeld,
  useHost,
  useMessages,
  useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import styles from "./app.module.css";
import { ReevePage } from "./contract.ts";
import type { Ask, AskOutcome, LedgerId, PageShown } from "./contract.ts";
import { messages } from "./messages.ts";
import { mountedOn } from "./mounted.ts";
import type { ReeveView } from "./reeve-page.d.ts";

const ASKS = ["asks"] as const;

const MOST_IDS_TOLD = 200;

const NO_ASKS: readonly Ask[] = [];

const shownOf = (view: ReeveView, session: SessionId | null): PageShown => ({
  session,
  book: view.book,
  href: view.href,
  page: view.page,
  title: view.title,
  account: view.account,
  selected: view.selected.slice(0, MOST_IDS_TOLD),
  selectedCount: view.selected.length,
  pane: view.pane,
  search: view.search,
  unsaved: view.unsaved,
});

interface TellsPiProps {
  readonly budget: WorkspaceId;
  readonly ledger: LedgerId;
  readonly session: SessionId | null;
  readonly onOpen: (href: string) => void;
}

const isPage = (href: string) => /^\/(?!\/)/u.test(href);

export const TellsPi = ({ budget, ledger, session, onOpen }: TellsPiProps) => {
  const { t } = useMessages(messages);
  const reeve = mountedOn(useHost());
  const view = useSyncExternalStore(reeve.watch, reeve.view);
  const page = useMemo(() => uuidv7(), []);
  const params = useMemo(() => ({ budget, ledger, page }), [budget, ledger, page]);
  const hold = useHeld(ReevePage, params, ASKS);
  const plain = hold.kind === "ready" ? hold.held.plain : undefined;
  const asks = hold.kind === "ready" ? hold.held.data.asks : NO_ASKS;
  const connected = useRegistry(PageConnection) === "connected";
  const action = useAction();
  const taken = useRef(new Set<string>());
  const [offered, setOffered] = useState<Ask | null>(null);

  const tell = useEffectEvent((shown: PageShown | null) => {
    if (plain !== undefined) {
      void action.overlap((ctx) => plain.shows(shown, ctx));
    }
  });
  useEffect(() => {
    if (connected && view !== null) {
      tell(shownOf(view, session));
    }
  }, [plain, connected, view, session]);
  useEffect(
    () => () => {
      tell(null);
    },
    [],
  );

  const open = ({ href, select }: Ask) => {
    setOffered(null);
    if (href !== null && href !== view?.href) {
      onOpen(href);
    }
    if (select.length > 0) {
      reeve.select(select);
    }
  };
  const take = (ask: Ask): AskOutcome => {
    const moves = ask.href !== null && ask.href !== view?.href;
    if (view === null || (ask.href !== null && !isPage(ask.href))) {
      return "failed";
    }
    if (view.unsaved && moves) {
      setOffered(ask);
      return "offered";
    }
    open(ask);
    return "opened";
  };
  const answerAll = useEffectEvent((waiting: readonly Ask[]) => {
    for (const ask of waiting) {
      if (plain !== undefined && !taken.current.has(ask.ask)) {
        taken.current.add(ask.ask);
        const outcome = take(ask);
        void action.overlap((ctx) => plain.answer({ ask: ask.ask, outcome }, ctx));
      }
    }
  });
  useEffect(() => {
    answerAll(asks);
  }, [asks]);

  return offered === null ? null : (
    <div className={styles.offer} role="status">
      <Text>{t("offered")}</Text>
      <Button
        onClick={() => {
          open(offered);
        }}
      >
        {t("show")}
      </Button>
      <Button
        hierarchy="tertiary"
        onClick={() => {
          setOffered(null);
        }}
      >
        {t("dismiss")}
      </Button>
    </div>
  );
};
