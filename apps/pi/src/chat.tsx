import { Button, IconButton } from "@earendil-works/elanor-react";
import { sessionOf } from "@earendil-works/pi-roam/v1";
import type { ChildRow, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  AddIcon,
  CloseIcon,
  ExpandMoreIcon,
  Menu,
  SettingsIcon,
  useMessages,
  useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { SessionFrame, StartComposer } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { useRef } from "react";
import styles from "./app.module.css";
import { messages } from "./messages.ts";
import { useRowEnd } from "./row-end.ts";

const CHILDREN = ["children"] as const;

const touchedAt = ({ presence }: ChildRow) =>
  presence.kind === "present" ? presence.touchedAt : 0;

const sessionsOf = (rows: readonly ChildRow[]) =>
  rows
    .filter((row) => row.kind === SessionWorkspace.name && row.presence.kind === "present")
    .toSorted((a, b) => touchedAt(b) - touchedAt(a));

const ChatMark = ({ row }: { readonly row: ChildRow }) =>
  row.presence.kind === "present" ? <SessionMark status={markOf(row.presence)} /> : null;

interface ChatProps {
  readonly budget: WorkspaceId;
  readonly session: SessionId | null;
  readonly onChoose: (session: SessionId | null) => void;
  readonly onClose: () => void;
  readonly onSettings: () => void;
}

export const Chat = ({ budget, session, onChoose, onClose, onSettings }: ChatProps) => {
  const { t } = useMessages(messages);
  const bar = useRef<HTMLDivElement>(null);
  useRowEnd(bar);
  const hold = useWorkspace(budget, CHILDREN);
  const sessions = hold.kind === "ready" ? sessionsOf(hold.held.data.children.rows) : undefined;
  const shown = sessions?.find(({ workspace }) => workspace === session);
  return (
    <>
      <div className={styles.chatBar} ref={bar}>
        <Menu.Root>
          <Menu.Trigger render={<Button hierarchy="tertiary" iconEnd={<ExpandMoreIcon />} />}>
            {t("chats")}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="start" sideOffset={4}>
              <Menu.Popup className={styles.chats}>
                {(sessions ?? []).map((row) => (
                  <Menu.Item
                    icon={<ChatMark row={row} />}
                    key={row.workspace}
                    onClick={() => {
                      onChoose(sessionOf(row.workspace));
                    }}
                  >
                    {row.name}
                  </Menu.Item>
                ))}
                <Menu.Item
                  icon={<AddIcon />}
                  onClick={() => {
                    onChoose(null);
                  }}
                >
                  {t("newChat")}
                </Menu.Item>
                <Menu.Item icon={<SettingsIcon />} onClick={onSettings}>
                  {t("settings")}
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <span className={styles.grow} />
        <IconButton
          aria-label={t("newChat")}
          hierarchy="tertiary"
          onClick={() => {
            onChoose(null);
          }}
        >
          <AddIcon />
        </IconButton>
        <IconButton aria-label={t("closeChat")} hierarchy="tertiary" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </div>
      <div className={styles.chatBody}>
        {shown === undefined ? null : <SessionFrame session={sessionOf(shown.workspace)} />}
        {sessions !== undefined && shown === undefined ? (
          <StartComposer onStarted={onChoose} place={budget} />
        ) : null}
      </div>
    </>
  );
};
