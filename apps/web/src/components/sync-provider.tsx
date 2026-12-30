import { useQueryClient } from "@tanstack/react-query";
import { useActor } from "@xstate/react";
import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { api, bookKey } from "@/lib/api";
import { syncMachine } from "@/machines/sync";
import type { SyncStatus } from "@/machines/sync";

interface SyncState {
  status: SyncStatus;
  retry: () => void;
}

const SyncContext = createContext<SyncState>({
  status: "connecting",
  retry: (): void => undefined,
});

export const useSync = () => useContext(SyncContext);

export const SyncProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useQueryClient();

  const [snapshot, send] = useActor(syncMachine, {
    input: {
      url: api.url("GET /api/events", {}),
      onChange: (book) => {
        if (book === null) {
          void queryClient.invalidateQueries();
        } else {
          void queryClient.invalidateQueries({ queryKey: bookKey(book) });
        }
      },
    },
  });

  const status: SyncStatus = snapshot.matches({ connected: "live" })
    ? "live"
    : snapshot.matches("reconnecting")
      ? "reconnecting"
      : snapshot.matches("offline")
        ? "offline"
        : "connecting";

  const value = useMemo(
    () => ({
      status,
      retry: () => {
        send({ type: "RETRY" });
      },
    }),
    [status, send],
  );

  return <SyncContext value={value}>{children}</SyncContext>;
};
