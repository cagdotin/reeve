import type { AccountScope } from "@reeve/contract/catalog";
import { createContext } from "react";

export interface WidgetTarget {
  readonly to: string;
  readonly search?: Record<string, unknown> | undefined;
  readonly params?: Record<string, string> | undefined;
  readonly label: string;
}

export const WidgetHostContext = createContext<AccountScope | undefined>(undefined);

export const WidgetTargetContext = createContext<WidgetTarget | null>(null);

export interface WidgetQueryResult<T> {
  readonly data: T | undefined;
  readonly error: Error | null;
}

export type WidgetState<T> =
  | { readonly state: "loading" }
  | { readonly state: "failed"; readonly error: Error }
  | { readonly state: "empty" | "ready"; readonly data: T; readonly refreshError: Error | null };

export const widgetState = <T>(
  query: WidgetQueryResult<T>,
  isEmpty: (data: T) => boolean = () => false,
): WidgetState<T> => {
  if (query.data === undefined) {
    return query.error === null ? { state: "loading" } : { state: "failed", error: query.error };
  }

  return {
    state: isEmpty(query.data) ? "empty" : "ready",
    data: query.data,
    refreshError: query.error,
  };
};
