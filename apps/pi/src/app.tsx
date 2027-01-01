import { Button, IconButton } from "@earendil-works/elanor-react";
import { idOf, sessionOf } from "@earendil-works/pi-roam/v1";
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  AppCannotShow,
  ArrowBackIcon,
  ChatBubbleIcon,
  ErrorLine,
  NotAvailable,
  Settings,
  useHost,
  useLinks,
  useMessages,
  useNarrowViewport,
  usePageSlot,
  useThings,
  useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { AppProps, SettingsTarget, Target } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useEffect } from "react";
import styles from "./app.module.css";
import { Chat } from "./chat.tsx";
import { LedgerKind, ReeveApp } from "./contract.ts";
import type { LedgerId } from "./contract.ts";
import { Door } from "./door.tsx";
import { messages } from "./messages.ts";
import { mountedOn } from "./mounted.ts";
import { Note } from "./notes.tsx";
import { AskedText, ChatShown, LastChat, Opened } from "./own.web.ts";
import { ReevePlace } from "./reeve-place.tsx";
import { pageRoute, reeveRoute, SETTINGS_ROUTE } from "./route.ts";
import type { ReeveRoute } from "./route.ts";
import { useSidePanel } from "./side-panel.ts";
import { TellsPi } from "./tells-pi.tsx";
import { WayHome } from "./way-home.tsx";

const INFO = ["info"] as const;

const useFocusedSession = (focus: Target | null, budget: WorkspaceId): SessionId | undefined => {
  const workspace =
    focus?.kind === "workspace" && focus.workspace !== budget ? focus.workspace : undefined;
  const hold = useWorkspace(workspace, INFO);
  return workspace !== undefined &&
    hold.kind === "ready" &&
    hold.held.data.info.kind === SessionWorkspace.name
    ? sessionOf(workspace)
    : undefined;
};

const settingsOf = (focus: Target | null, budget: WorkspaceId): SettingsTarget =>
  focus?.kind === "workspace" || focus?.kind === "thing"
    ? focus
    : { kind: "workspace", workspace: budget };

interface ChatPanelProps {
  readonly budget: WorkspaceId;
  readonly session: SessionId | null;
  readonly narrow: boolean;
  readonly onChoose: (session: SessionId | null) => void;
  readonly onClose: () => void;
  readonly onSettings: () => void;
}

const ChatPanel = ({ narrow, ...chat }: ChatPanelProps) => {
  const { t } = useMessages(messages);
  const panel = useSidePanel();
  return (
    <>
      {narrow ? null : <div {...panel.splitter} className={styles.splitter} />}
      <aside
        aria-label={t("chat")}
        className={styles.chat}
        style={narrow ? undefined : { inlineSize: panel.width }}
      >
        <Chat {...chat} />
      </aside>
    </>
  );
};

type OpenBudgetProps = Pick<AppProps<ReeveRoute>, "focus" | "route"> & {
  readonly budget: WorkspaceId;
  readonly ledger: LedgerId;
};

const OpenBudget = ({ budget, ledger, focus, route }: OpenBudgetProps) => {
  const { t } = useMessages(messages);
  const narrow = useNarrowViewport();
  const links = useLinks();
  const reeve = mountedOn(useHost());
  const [, setOpened] = usePageSlot(Opened);
  const [, setAsked] = usePageSlot(AskedText);
  const [chatChoice, setChat] = usePageSlot(ChatShown);
  const [lastChat, setLastChat] = usePageSlot(LastChat);
  const focused = useFocusedSession(focus, budget);
  const chatShown = chatChoice ?? !narrow;

  useEffect(() => {
    setOpened({ workspace: budget, ledger });
  }, [setOpened, budget, ledger]);
  useEffect(() => {
    if (focused !== undefined) {
      setLastChat(focused);
      setChat(true);
    }
  }, [focused, setLastChat, setChat]);

  const choose = (session: SessionId | null) => {
    setLastChat(session);
    links.open(
      { kind: "workspace", workspace: session ?? budget },
      { kind: "piece", piece: reeveRoute.format(route.value) },
    );
  };
  const toggle = () => {
    setChat(!chatShown);
  };
  return (
    <div className={styles.app} data-narrow={narrow ? "" : undefined}>
      <WayHome narrow={narrow} />
      <TitleBarItem id="cagin.reeve.chat">
        <IconButton
          aria-label={t("chat")}
          aria-pressed={chatShown}
          hierarchy="tertiary"
          onClick={toggle}
        >
          <ChatBubbleIcon />
        </IconButton>
      </TitleBarItem>
      <main className={styles.page} hidden={narrow && chatShown}>
        {route.value.kind === "settings" ? (
          <div className={styles.settings}>
            <Button
              hierarchy="tertiary"
              iconStart={<ArrowBackIcon />}
              onClick={() => {
                route.go(pageRoute(reeve.href));
              }}
            >
              {t("backToReeve")}
            </Button>
            <Settings target={settingsOf(focus, budget)} />
          </div>
        ) : null}
        <ReevePlace
          budget={budget}
          ledger={ledger}
          onAsk={({ text }) => {
            setChat(true);
            setAsked(text);
          }}
          route={route}
        />
        <TellsPi
          budget={budget}
          ledger={ledger}
          onOpen={(href) => {
            reeve.moved("push");
            route.go(pageRoute(href));
          }}
          session={chatShown ? (focused ?? lastChat) : null}
        />
      </main>
      {chatShown ? (
        <ChatPanel
          budget={budget}
          narrow={narrow}
          onChoose={choose}
          onClose={toggle}
          onSettings={() => {
            route.go(SETTINGS_ROUTE);
            setChat(!narrow);
          }}
          session={focused ?? lastChat}
        />
      ) : null}
    </div>
  );
};

type BudgetProps = Omit<OpenBudgetProps, "ledger">;

const Budget = (props: BudgetProps) => {
  const { t } = useMessages(messages);
  const ledgers = useThings(props.budget, { kind: LedgerKind });
  if (ledgers.kind === "unavailable") {
    return <NotAvailable />;
  }
  if (ledgers.kind === "failed") {
    return <ErrorLine text={ledgers.error} />;
  }
  const [row] = ledgers.kind === "ready" ? ledgers.rows : [];
  const ledger = row === undefined ? undefined : idOf(LedgerKind, row);
  return ledger === undefined ? (
    <Note text={t("loading")} />
  ) : (
    <OpenBudget {...props} ledger={ledger} />
  );
};

export const ReeveAppView = ({ root, focus, route }: AppProps<ReeveRoute>) => {
  if (root !== null) {
    return <Budget budget={root} focus={focus} route={route} />;
  }
  return focus === null ? <Door /> : <AppCannotShow app={ReeveApp} target={focus} />;
};
