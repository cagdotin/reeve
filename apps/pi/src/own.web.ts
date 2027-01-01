import { bool, nullable, num, SessionId } from "@earendil-works/pi-roam/v1";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { LedgerId } from "./contract.ts";
import { reevePlugin } from "./plugin.ts";

const web = plugin(reevePlugin.name);

// oxlint-disable-next-line typescript/consistent-type-definitions -- a page slot holds index-signature data, which an interface does not fit.
export type OpenedLedger = { readonly workspace: WorkspaceId; readonly ledger: LedgerId };

export const Opened = web.pageSlot<OpenedLedger | null>("opened", { initial: null });

export const ChatShown = web.pageSlot<boolean | null>("chat-shown", {
  initial: null,
  stored: { version: 1, schema: nullable(bool()) },
});

export const AskedText = web.pageSlot<string | null>("asked-text", { initial: null });

export const ChatWidth = web.pageSlot<number | null>("chat-width", {
  initial: null,
  stored: { version: 1, schema: nullable(num()) },
});

export const LastChat = web.pageSlot<SessionId | null>("last-chat", {
  initial: null,
  stored: { version: 1, schema: nullable(SessionId) },
});
