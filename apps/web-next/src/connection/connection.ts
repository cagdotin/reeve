import { Duration, Schema } from "effect";
import { UiSchema } from "effect/ui";

const statuses = {
  Connecting: "connecting",
  Live: "live",
  Reconnecting: "reconnecting",
  Offline: "offline",
} as const;

const MAX_ATTEMPTS = 6;

const OFFLINE_WAIT = Duration.seconds(30);

export const ConnectionStateSchema = UiSchema.TaggedEnum({
  Connecting: { attempts: Schema.Finite, run: Schema.Finite },
  Live: { run: Schema.Finite },
  Reconnecting: { attempts: Schema.Finite, run: Schema.Finite },
  Offline: { run: Schema.Finite },
});

export type ConnectionState = typeof ConnectionStateSchema.Type;

export const ConnectionStatusSchema = Schema.Literals([
  "connecting",
  "live",
  "reconnecting",
  "offline",
]);

export type ConnectionStatus = typeof ConnectionStatusSchema.Type;

export const statusOf = (state: ConnectionState): ConnectionStatus => statuses[state._tag];

export const isDown = (status: ConnectionStatus) =>
  status === "reconnecting" || status === "offline";

export const FIRST_CONNECTION = ConnectionStateSchema.Connecting({ attempts: 0, run: 0 });

export const opened = (state: ConnectionState): ConnectionState =>
  ConnectionStateSchema.match(state, {
    Connecting: ({ run }) => ConnectionStateSchema.Live({ run }),
    Live: (live) => live,
    Reconnecting: (waiting) => waiting,
    Offline: (offline) => offline,
  });

const failedAfter = (attempts: number, run: number): ConnectionState =>
  attempts >= MAX_ATTEMPTS
    ? ConnectionStateSchema.Offline({ run })
    : ConnectionStateSchema.Reconnecting({ attempts: attempts + 1, run });

export const lost = (state: ConnectionState): ConnectionState =>
  ConnectionStateSchema.match(state, {
    Connecting: ({ attempts, run }) => failedAfter(attempts, run),
    Live: ({ run }) => failedAfter(0, run),
    Reconnecting: (waiting) => waiting,
    Offline: (offline) => offline,
  });

export const wentOffline = ({ run }: ConnectionState): ConnectionState =>
  ConnectionStateSchema.Offline({ run });

export const cameOnline = (state: ConnectionState): ConnectionState =>
  statusOf(state) === "offline" ? retried(state) : state;

export const retried = (state: ConnectionState): ConnectionState =>
  ConnectionStateSchema.match(state, {
    Connecting: (connecting) => connecting,
    Live: (live) => live,
    Reconnecting: ({ attempts, run }) =>
      ConnectionStateSchema.Connecting({ attempts, run: run + 1 }),
    Offline: ({ run }) => ConnectionStateSchema.Connecting({ attempts: 0, run: run + 1 }),
  });

export const waitBeforeRetry = (state: ConnectionState): Duration.Duration | null =>
  ConnectionStateSchema.match(state, {
    Connecting: () => null,
    Live: () => null,
    Reconnecting: ({ attempts }) =>
      Duration.min(OFFLINE_WAIT, Duration.seconds(2 ** (attempts - 1))),
    Offline: () => OFFLINE_WAIT,
  });

export const STATUS_LABELS: Readonly<Record<ConnectionStatus, string>> = {
  connecting: "Connecting…",
  live: "Live: changes from the CLI and agents appear instantly",
  reconnecting: "Reconnecting…",
  offline: "Offline: click to retry",
};

export const STATUS_DOTS: Readonly<Record<ConnectionStatus, string>> = {
  connecting: "bg-sync-pending animate-pulse",
  live: "bg-sync-live",
  reconnecting: "bg-sync-pending animate-pulse",
  offline: "bg-destructive",
};
