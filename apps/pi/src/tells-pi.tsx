// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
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
import type { Ask, AskAnswer, Do, LedgerId, PageShown } from "./contract.ts";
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

type Open = Extract<Do, { kind: "open" }>;

type Answer = Omit<AskAnswer, "ask">;

type FillAsk = Extract<Do, { kind: "fill" }>;

const answerOf = (outcome: Answer["outcome"], why: string | null = null): Answer => ({
  outcome,
  why,
  seen: null,
});

const BEHIND =
  "reeve is behind the chat or Pi's settings on their screen. Ask them to go back to it.";

const ALL = "/accounts/all";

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
  const [offered, setOffered] = useState<Open | null>(null);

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

  const open = async ({ href, select }: Open) => {
    setOffered(null);
    if (href !== null && href !== view?.href) {
      onOpen(href);
      await reeve.arrived(href);
    }
    if (select.length > 0) {
      reeve.select(select);
    }
  };
  const takeOpen = (ask: Open): Answer => {
    const moves = ask.href !== null && ask.href !== view?.href;
    if (view === null || (ask.href !== null && !isPage(ask.href))) {
      return answerOf("failed");
    }
    if (view.unsaved && moves) {
      setOffered(ask);
      return answerOf("offered");
    }
    void open(ask);
    return answerOf("done");
  };
  const takeFill = async ({ fields, form }: FillAsk): Promise<Answer> => {
    if (view === null || !reeve.inFront) {
      return answerOf("failed", BEHIND);
    }
    const choosesAccount = fields.some(({ field }) => field.toLowerCase() === "account");
    const isThere = view.page === "Register" && (view.account === null || !choosesAccount);
    if (form !== null && !isThere) {
      if (view.unsaved) {
        return answerOf("failed", "They have unsaved edits. Nothing was opened or changed.");
      }
      onOpen(ALL);
      await reeve.arrived(ALL);
    }
    const filled = await reeve.fillIn({ form, fields });
    return answerOf(filled?.done === true ? "done" : "failed", filled?.why);
  };
  const take = async (does: Do): Promise<Answer> => {
    switch (does.kind) {
      case "open": {
        return takeOpen(does);
      }
      case "look": {
        const seen = reeve.look();
        return { outcome: seen === null ? "failed" : "done", why: null, seen };
      }
      case "point": {
        if (!reeve.inFront) {
          return answerOf("failed", BEHIND);
        }
        const pointed = reeve.point(does);
        return answerOf(pointed?.done === true ? "done" : "failed", pointed?.why);
      }
      case "fill": {
        return await takeFill(does);
      }
      default: {
        return answerOf("failed");
      }
    }
  };
  const reply = async ({ ask, does }: Ask) => {
    const answer = await take(does).catch(() =>
      answerOf("failed", "Their page could not do it. Try again, or use read."),
    );
    if (plain !== undefined) {
      await action.overlap((ctx) => plain.answer({ ask, ...answer }, ctx));
    }
  };
  const answerAll = useEffectEvent((waiting: readonly Ask[]) => {
    for (const ask of waiting) {
      if (plain !== undefined && !taken.current.has(ask.ask)) {
        taken.current.add(ask.ask);
        void reply(ask);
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
          void open(offered);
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
