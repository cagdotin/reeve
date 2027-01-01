// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { obj, str } from "@earendil-works/pi-roam/v1";
import type { JsonValue, RequestId, WithTicks } from "@earendil-works/pi-roam/v1";
import {
  chord,
  hook,
  raiseAsAgents,
  RequestSettled,
  ToolTask,
  withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import type { RequestSettledValue } from "@earendil-works/pi-roam/v1/worker";
import { ReeveApproval } from "./contract.ts";
import type { LedgerKind } from "./contract.ts";
import { JsonRecord, parsed } from "./parsed.ts";
import { reevePlugin } from "./plugin.ts";
import { verdictFor } from "./policy.ts";

const ASKED = reevePlugin.id("asked");

const WHY = "Pi wants to make a change that reeve asks a person about.";

// oxlint-disable-next-line typescript/consistent-type-definitions -- a memo holds index-signature data, which an interface does not fit.
type Asked = { readonly request: RequestId; readonly arguments: string };

const CallArguments = obj({ operation: str(), input: JsonRecord });

const PASS = undefined;

const isYes = (result: JsonValue | undefined) =>
  result instanceof Object && !Array.isArray(result) && result.allow === true;

const refusalOf = (status: string) => {
  if (status === "expired") {
    return "Nobody approved this in time. Nothing was changed.";
  }
  return status === "closed"
    ? "The approval was closed. Nothing was changed."
    : "A person said no to this. Nothing was changed. Do not try it another way.";
};

const settledAs = ({ status, result }: RequestSettledValue) =>
  status === "resolved" && isYes(result) ? PASS : { block: refusalOf(status) };

type Ledger = WithTicks<typeof LedgerKind.contract, ["work"]>;

export const approvalGate = (tool: string, ledger: Ledger) =>
  hook(ToolTask, {
    beforeTool: async (call, api, context) => {
      if (call.name !== tool) {
        return PASS;
      }
      const given = JSON.stringify(call.arguments);
      const { operation, input } = parsed(CallArguments, given) ?? { operation: "", input: {} };
      if (verdictFor(operation, input).kind !== "ask") {
        return PASS;
      }
      const asked = await api.memo<Asked>(ASKED, context);
      if (asked !== undefined && asked.arguments !== given) {
        return { block: "The change is not the one a person was asked about." };
      }
      const settled =
        asked === undefined
          ? undefined
          : await api.readSignal(RequestSettled, asked.request, context);
      if (settled?.kind === "value") {
        return settledAs(settled.value);
      }
      const { lines } = await chord(
        async (ctx) => await ledger.preview({ operation, input }, ctx),
        context,
      );
      const receipt = await raiseAsAgents(
        ReeveApproval,
        { input: { operation, lines }, why: WHY },
        withRequestInvocation(
          { conversationId: api.conversationId, callId: call.id, taskId: api.taskId },
          context,
        ),
      );
      if (asked === undefined) {
        await api.memo<Asked>(ASKED, { request: receipt.request, arguments: given }, context);
      }
      return receipt.status === "open" || receipt.status === "resolved"
        ? { sleep: { signals: [RequestSettled.key(receipt.request)] } }
        : { block: refusalOf(receipt.status) };
    },
  });
