import { Schema } from "effect";

export const PREFERENCE_KEYS = {
  book: "reeve:book",
  theme: "reeve:theme",
  budgetMonths: "reeve:budget-months",
  collapsedGroups: "reeve:collapsed-groups",
  collapsedCategories: "reeve:collapsed-categories",
  sidebarCollapsed: "reeve:sidebar-collapsed",
  launcherRecent: "reeve:launcher-recent",
  paneWidth: "reeve:split-panel-width",
} as const;

export type PreferenceName = keyof typeof PREFERENCE_KEYS;

const isPreferenceName = (name: string): name is PreferenceName =>
  Object.hasOwn(PREFERENCE_KEYS, name);

export const PreferenceNameSchema = Schema.String.pipe(
  Schema.refine(isPreferenceName, { identifier: "PreferenceName" }),
);

export const BOOK_PREFERENCE_KEYS = { dismissedSchedules: "schedules:dismissed" } as const;

export type BookPreferenceName = keyof typeof BOOK_PREFERENCE_KEYS;

export const bookPreferenceKey = (name: BookPreferenceName, book: string) =>
  `reeve:${book}:${BOOK_PREFERENCE_KEYS[name]}`;
