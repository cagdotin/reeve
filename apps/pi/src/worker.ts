// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import {
  agentTool,
  contribute,
  defineFacet,
  described,
  arr,
  obj,
  oneOf,
  opt,
  PersonId,
  str,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import type { Reference, SessionId, WithTicks } from "@earendil-works/pi-roam/v1";
import { chord, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { approvalGate, approvedSeal } from "./approval-gate.ts";
import { DescribedOperation, LedgerKind, OpenPage, OperationRow } from "./contract.ts";
import { AnyJson, JsonRecord } from "./parsed.ts";
import { reevePlugin } from "./plugin.ts";
import { BUDGET_PROMPT, screenPrompt } from "./prompt.ts";

type Ledger = WithTicks<typeof LedgerKind.contract, ["work"]>;

const named = (verb: string) => agentTool(LedgerKind.name, verb);

const OPERATION = described(str({ max: 100 }), "An operation's name, as operations gives it");

const INPUT = described(
  JsonRecord,
  "The operation's input, as describe gives it. Name the book by its id",
);

const Result = obj({ result: AnyJson });

const PAGES =
  "/ (Home), /budget?month=2027-01, /accounts/all, /accounts/<account id>?month=…&categories=…&payees=…&check=uncategorized, /payees, /rules, /schedules, /reports, /reports/<net-worth|cash-flow|spending|…>, /settings/general";

const toolsOf = (ledger: Ledger) => [
  defineTool({
    name: named("on_screen"),
    description:
      "What people have open in reeve now: person, book, page, account, selected transactions, unsaved edits.",
    parameters: obj({}),
    structuredOutputSchema: obj({ pages: arr(OpenPage) }),
    replay: "safe",
    execute: async (_input, _api, context) =>
      answered({ pages: await chord(async (ctx) => await ledger.screens(ctx), context) }),
  }),
  defineTool({
    name: named("open"),
    description: `Opens a page of reeve on a person's screen, beside this chat, and marks transactions there. Pages: ${PAGES}. Answers \`outcome\`: opened, offered (they have unsaved edits and choose) or failed, and \`why\`.`,
    parameters: obj({
      href: opt(described(str({ max: 2000 }), "A page's address in reeve. Left out: the one open")),
      select: opt(described(arr(str({ max: 200 })), "Transaction ids to mark in the register")),
      person: opt(
        described(
          PersonId,
          "Whose screen: the person id of their sender block. Left out: who has this chat open",
        ),
      ),
    }),
    structuredOutputSchema: obj({ outcome: oneOf("opened", "offered", "failed"), why: str() }),
    execute: async ({ href, select, person }, _api, context) =>
      answered(
        await chord(
          async (ctx) =>
            await ledger.show(
              { href: href ?? null, select: select ?? [], person: person ?? null },
              ctx,
            ),
          context,
        ),
      ),
  }),
  defineTool({
    name: named("operations"),
    description:
      "Finds reeve's operations by words in their name or description. `use`: free, ask (a person approves first) or refused. `tool`: read or write, the tool that runs it.",
    parameters: obj({ query: opt(described(str({ max: 200 }), "Words, all of which must match")) }),
    structuredOutputSchema: obj({ operations: arr(OperationRow) }),
    replay: "safe",
    execute: async ({ query }, _api, context) =>
      answered({
        operations: await chord(
          async (ctx) => await ledger.operations({ query: query ?? "" }, ctx),
          context,
        ),
      }),
  }),
  defineTool({
    name: named("describe"),
    description: "Gives the input of operations as JSON Schema.",
    parameters: obj({ names: arr(OPERATION) }),
    structuredOutputSchema: obj({ operations: arr(DescribedOperation) }),
    replay: "safe",
    execute: async ({ names }, _api, context) =>
      answered({
        operations: await chord(async (ctx) => await ledger.describe({ names }, ctx), context),
      }),
  }),
  defineTool({
    name: named("read"),
    description: "Runs an operation that only reads. Amounts are whole cents.",
    parameters: obj({ operation: OPERATION, input: INPUT }),
    structuredOutputSchema: Result,
    replay: "safe",
    execute: async ({ operation, input }, _api, context) =>
      answered(
        await chord(
          async (ctx) => await ledger.run({ operation, input, tool: "read", approved: null }, ctx),
          context,
        ),
      ),
  }),
  defineTool({
    name: named("write"),
    description:
      "Runs an operation that changes the budget, as one undo step. One that deletes, merges, reaches a bank or a file waits until a person approved it in this chat.",
    parameters: obj({ operation: OPERATION, input: INPUT }),
    structuredOutputSchema: Result,
    execute: async ({ operation, input }, api, context) => {
      const approved = await approvedSeal(operation, input, api, context);
      return answered(
        await chord(
          async (ctx) => await ledger.run({ operation, input, tool: "write", approved }, ctx),
          context,
        ),
      );
    },
  }),
  defineTool({
    name: named("undo"),
    description:
      "Takes back the latest change in a book, only when this session made it. Otherwise nothing is undone and the answer says so.",
    parameters: obj({ book: described(str({ min: 1, max: 200 }), "The book's id") }),
    structuredOutputSchema: Result,
    execute: async ({ book }, _api, context) =>
      answered(await chord(async (ctx) => await ledger.undo({ book }, ctx), context)),
  }),
];

const workOn = (ref: Reference<typeof LedgerKind.contract>): Ledger | undefined =>
  withTicks(ref, "work");

export default defineFacet((host) => {
  contribute(host, reevePlugin.id("steward"), (self) => {
    const session: SessionId = self.registry(WorkerRuntime).value.session;
    thingHarness(self, LedgerKind, (ledgers) => {
      const nearest = ledgers.at(-1);
      const ledger = nearest === undefined ? undefined : workOn(nearest.ref);
      if (ledger === undefined) {
        return {};
      }
      return {
        description:
          "reeve: the budget beside this chat. Reads and changes accounts, transactions, categories, the monthly budget, rules, schedules and reports, and opens reeve's pages for people.",
        tools: toolsOf(ledger),
        hooks: [approvalGate(named("write"), ledger)],
        prompt: [
          { key: "reeve", render: () => BUDGET_PROMPT },
          {
            key: "reeve-screen",
            render: async (_request, context) =>
              screenPrompt(await chord(async (ctx) => await ledger.screens(ctx), context), session),
          },
        ],
      };
    });
  });
});
