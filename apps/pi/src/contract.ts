import {
  arr,
  bool,
  editor,
  oneOf,
  PersonId,
  SessionId,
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
import { AnyJson, JsonRecord } from "./parsed.ts";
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

const PageId = str({ min: 1, max: 64 });

const ShortText = str({ max: 2000 });

const Named = nullable(obj({ id: ShortText, name: ShortText }));

const PageShownSchema = obj({
  session: nullable(SessionId),
  book: Named,
  href: ShortText,
  page: ShortText,
  title: ShortText,
  account: Named,
  selected: arr(ShortText),
  selectedCount: int(),
  pane: nullable(obj({ kind: ShortText, id: nullable(ShortText) })),
  search: nullable(ShortText),
  unsaved: bool(),
});

export type PageShown = Static<typeof PageShownSchema>;

const OpenPageSchema = obj({ page: PageId, person: PersonId, name: str(), shown: PageShownSchema });

export type OpenPage = Static<typeof OpenPageSchema>;

const DoSchema = union([
  obj({ kind: lit("open"), href: nullable(ShortText), select: arr(ShortText) }),
  obj({ kind: lit("look") }),
  obj({ kind: lit("point"), ref: nullable(ShortText), transaction: nullable(ShortText) }),
  obj({
    kind: lit("fill"),
    form: nullable(ShortText),
    fields: arr(obj({ field: ShortText, value: ShortText })),
  }),
]);

export type Do = Static<typeof DoSchema>;

const AskSchema = obj({ ask: str(), does: DoSchema });

export type Ask = Static<typeof AskSchema>;

const AskOutcomeSchema = oneOf("done", "offered", "failed");

export type AskOutcome = Static<typeof AskOutcomeSchema>;

const ANSWER = {
  outcome: AskOutcomeSchema,
  why: nullable(str({ max: 4000 })),
  seen: nullable(str({ max: 40_000 })),
};

const AskAnswerSchema = obj({ ask: str(), ...ANSWER });

export type AskAnswer = Static<typeof AskAnswerSchema>;

const ShownSchema = obj({
  outcome: AskOutcomeSchema,
  why: str(),
  seen: nullable(str()),
  open: nullable(OpenPageSchema),
});

export type Shown = Static<typeof ShownSchema>;

export { AskAnswerSchema as AskAnswer, ShownSchema as Shown };

export { AskSchema as Ask, AskOutcomeSchema as AskOutcome, OpenPageSchema as OpenPage };
export { PageShownSchema as PageShown };

const OperationRowSchema = obj({
  name: str(),
  description: str(),
  use: oneOf("free", "ask", "refused"),
  tool: oneOf("read", "write"),
});

const DescribedOperationSchema = obj({
  name: str(),
  description: str(),
  use: oneOf("free", "ask", "refused"),
  input: AnyJson,
});

export { DescribedOperationSchema as DescribedOperation, OperationRowSchema as OperationRow };

const ChangePreviewSchema = obj({ title: str(), details: arr(str()), seal: str() });

export type ChangePreview = Static<typeof ChangePreviewSchema>;

const OPERATION_CALL = { operation: str({ max: 100 }), input: JsonRecord };

export const SHOW_FIELDS = {
  does: DoSchema,
  person: nullable(PersonId),
};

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
    startAgain: method(),
    screens: method(undefined, arr(OpenPageSchema)),
    operations: method(obj({ query: str({ max: 200 }) }), arr(OperationRowSchema)),
    describe: method(obj({ names: arr(str({ max: 100 })) }), arr(DescribedOperationSchema)),
    run: method(
      obj({ ...OPERATION_CALL, tool: oneOf("read", "write"), approved: nullable(str()) }),
      obj({ result: AnyJson }),
    ),
    preview: method(obj(OPERATION_CALL), ChangePreviewSchema),
    undo: method(obj({ book: str({ max: 200 }) }), obj({ result: AnyJson })),
    show: method(obj(SHOW_FIELDS), ShownSchema),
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
      gives: ["read", "startAgain"],
      atLeast: participant,
    },
    work: {
      label: messages.message("tickWork"),
      for: "agents",
      gives: ["screens", "operations", "describe", "run", "preview", "undo", "show"],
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

const LedgerIdSchema = str<LedgerId>();

export { LedgerIdSchema as LedgerId };

const EverySchema = oneOf("off", "weekly", "monthly");

export type Every = Static<typeof EverySchema>;

export { EverySchema as Every };

export const ReviewKind = reevePlugin.thing("review", {
  version: 1,
  state: { every: EverySchema, ranAt: int() },
  methods: { setEvery: method(obj({ every: EverySchema })) },
  ticks: {
    read: { label: messages.message("tickRead"), gives: ["every", "ranAt"], atLeast: viewer },
    edit: {
      label: messages.message("tickReview"),
      for: "people",
      gives: ["read", "setEvery"],
      atLeast: editor,
    },
  },
  input: obj({}),
});

export type ReviewId = IdOf<typeof ReviewKind>;

const ReviewIdSchema = str<ReviewId>();

export { ReviewIdSchema as ReviewId };

export const ReevePage = reevePlugin.remote("page", {
  version: 1,
  params: { budget: WorkspaceId, ledger: LedgerIdSchema, page: PageId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: { asks: arr(AskSchema) },
  methods: {
    shows: method(nullable(PageShownSchema)),
    answer: method(AskAnswerSchema),
  },
});

export const ReeveApproval = reevePlugin.request("approval", {
  version: 1,
  input: ChangePreviewSchema,
  answer: obj({ allow: bool() }),
  answeredBy: { atLeast: participant },
  raisedBy: "agents",
  workerRaise: true,
  notice: false,
  title: messages.message("approvalTitle"),
  describe: ({ title }) => title,
  waiting: "Waiting for a person to approve this change to the budget",
});
