import {
  homePath,
  PiMark,
  useHost,
  useLinkHref,
  useMessages,
  useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { HostKeepsSignIn, TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import styles from "./app.module.css";
import { messages } from "./messages.ts";
import { mountedOn } from "./mounted.ts";

const INSIDE_REEVE = { display: "flex", padding: "2px", cursor: "pointer" } as const;

export const WayHome = ({ narrow }: { readonly narrow: boolean }) => {
  const { t } = useMessages(messages);
  const reeve = mountedOn(useHost());
  const foot = useSyncExternalStore(reeve.watch, reeve.foot);
  const link = useRef<HTMLAnchorElement>(null);
  const href = useLinkHref()(homePath([]));
  const hostHasHome = useRegistry(HostKeepsSignIn);
  return (
    <>
      <a className={styles.unseen} href={href} ref={link} tabIndex={-1}>
        {t("home")}
      </a>
      {foot === null
        ? null
        : createPortal(
            <button
              aria-label={t("home")}
              onClick={() => {
                link.current?.click();
              }}
              style={INSIDE_REEVE}
              title={t("home")}
              type="button"
            >
              <PiMark size={20} />
            </button>,
            foot,
          )}
      {narrow && hostHasHome !== true ? (
        <TitleBarItem id="cagin.reeve.home">
          <a aria-label={t("home")} className={styles.home} href={href}>
            <PiMark size={20} />
          </a>
        </TitleBarItem>
      ) : null}
    </>
  );
};
