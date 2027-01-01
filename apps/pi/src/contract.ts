import {
  bytes,
  int,
  lit,
  method,
  nullable,
  obj,
  participant,
  Server,
  str,
  union,
  viewer,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { IdOf, Static } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { reevePlugin } from "./plugin.ts";

export const ReeveApp = reevePlugin.app("app");

export const Budget = reevePlugin.workspace("budget", { leaf: false, input: obj({}) });

export const BudgetDoor = reevePlugin.remote("door", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { open: method(undefined, obj({ workspace: WorkspaceId })) },
});

const ServerStatusSchema = union([
  obj({ kind: lit("idle") }),
  obj({ kind: lit("starting") }),
  obj({ kind: lit("ready"), run: int() }),
  obj({
    kind: lit("problem"),
    title: str(),
    detail: str(),
    retry: nullable(str()),
  }),
]);

export type ServerStatus = Static<typeof ServerStatusSchema>;

export { ServerStatusSchema as ServerStatus };

export const PIECE_BYTES = 512 * 1024;

const Piece = bytes({ max: PIECE_BYTES });

const TransferId = str({ min: 1, max: 64 });

const CallArgsSchema = obj({
  method: str({ max: 10 }),
  path: str({ max: 20_000 }),
  type: nullable(str({ max: 200 })),
  body: nullable(Piece),
  upload: nullable(TransferId),
});

export type CallArgs = Static<typeof CallArgsSchema>;

export { CallArgsSchema as CallArgs };

const CallAnswerSchema = obj({
  status: int(),
  type: nullable(str()),
  disposition: nullable(str()),
  body: Piece,
  rest: nullable(TransferId),
});

export type CallAnswer = Static<typeof CallAnswerSchema>;

export { CallAnswerSchema as CallAnswer };

export const LedgerKind = reevePlugin.thing("ledger", {
  version: 1,
  state: {
    server: ServerStatusSchema,
    web: str(),
  },
  methods: {
    wake: method(),
    call: method(CallArgsSchema, CallAnswerSchema),
    upload: method(obj({ id: TransferId, piece: Piece })),
    rest: method(obj({ id: TransferId }), obj({ body: Piece, more: nullable(TransferId) })),
  },
  events: { changed: obj({ book: str() }) },
  ticks: {
    read: {
      label: messages.message("tickRead"),
      for: "people",
      gives: ["server", "web", "wake", "call", "upload", "rest", "changed"],
      atLeast: viewer,
    },
    write: {
      label: messages.message("tickWrite"),
      for: "people",
      gives: ["read"],
      atLeast: participant,
    },
    manage: {
      label: messages.message("tickManage"),
      for: "people",
      gives: ["write"],
    },
  },
  input: obj({}),
});

export type LedgerId = IdOf<typeof LedgerKind>;
