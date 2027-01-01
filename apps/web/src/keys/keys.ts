import { FEATURES } from "@reeve/contract/features";
import { DESTINATIONS } from "#shell/nav";

interface Press {
  readonly key: string;
  readonly mod?: boolean;
  readonly shift?: boolean;
  readonly whileTyping?: boolean;
  readonly whileModal?: boolean;
}

interface KeyInfo {
  readonly shown: readonly string[];
  readonly label: string;
  readonly presses: readonly Press[];
}

export const KEYS = {
  launcher: {
    shown: ["⌘K", "/"],
    label: "Search and commands",
    presses: [{ key: "k", mod: true, whileTyping: true }, { key: "/" }],
  },
  back: { shown: ["⌘["], label: "Back", presses: [] },
  forward: { shown: ["⌘]"], label: "Forward", presses: [] },
  sidebar: {
    shown: ["⌘B"],
    label: "Fold the sidebar",
    presses: [{ key: "b", mod: true, whileTyping: true }],
  },
  shortcuts: { shown: ["?"], label: "This list", presses: [{ key: "?" }] },
  undo: { shown: ["⌘Z"], label: "Undo", presses: [{ key: "z", mod: true, shift: false }] },
  redo: {
    shown: ["⇧⌘Z"],
    label: "Redo",
    presses: [
      { key: "z", mod: true, shift: true },
      { key: "Z", mod: true, shift: true },
      { key: "y", mod: true },
    ],
  },
  previousMonth: { shown: ["←"], label: "Previous month", presses: [{ key: "ArrowLeft" }] },
  nextMonth: { shown: ["→"], label: "Next month", presses: [{ key: "ArrowRight" }] },
  thisMonth: { shown: ["T"], label: "This month", presses: [{ key: "t" }] },
  addTransaction: { shown: ["N"], label: "Add one", presses: [{ key: "n" }] },
  clearSelection: {
    shown: ["Esc"],
    label: "Clear the selection",
    presses: [{ key: "Escape" }],
  },
} satisfies Readonly<Record<string, KeyInfo>>;

type KeyName = keyof typeof KEYS;

const pressesOf = (name: KeyName): readonly Press[] => KEYS[name].presses;

export const onKey = <M>(name: KeyName, message: M) =>
  pressesOf(name).map((press) => ({ ...press, message }));

interface PlaceKey {
  readonly key: string;
  readonly label: string;
  readonly to: string;
}

export const PLACE_KEYS: readonly PlaceKey[] = DESTINATIONS.flatMap((destination) => [
  { key: destination.hotkey, label: destination.label, to: destination.to },
  ...destination.tabs.flatMap((tab) =>
    tab.hotkey === undefined ? [] : [{ key: tab.hotkey, label: tab.label, to: tab.to }],
  ),
]);

interface KeyGroup {
  readonly label: string;
  readonly rows: readonly { readonly key: string; readonly label: string }[];
}

const rowsOf = (...names: readonly KeyName[]) =>
  names.flatMap((name) => KEYS[name].shown.map((key) => ({ key, label: KEYS[name].label })));

export const searchHotkey = (hostHasSearchKey: boolean) => (hostHasSearchKey ? "/" : "⌘K");

const anywhere = rowsOf("launcher", "back", "forward", "sidebar", "shortcuts", "undo", "redo");

export const keyGroups = (hostHasSearchKey: boolean): readonly KeyGroup[] => [
  {
    label: "Anywhere",
    rows: hostHasSearchKey ? anywhere.filter(({ key }) => key !== "⌘K") : anywhere,
  },
  { label: "Go to", rows: PLACE_KEYS },
  { label: "Budget", rows: rowsOf("previousMonth", "nextMonth", "thisMonth") },
  {
    label: FEATURES.purchases ? "Transactions and receipts" : "Transactions",
    rows: rowsOf("addTransaction", "clearSelection"),
  },
];
