// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { obj, str } from "@earendil-works/pi-roam/v1";
import type { Context, JsonValue, RequestId, WithTicks } from "@earendil-works/pi-roam/v1";
import {
  chord,
  hook,
  raiseAsAgents,
  RequestSettled,
  ToolTask,
  withRequestInvocation,
} from "@earendil-works/pi-roam/v1/worker";
import type { ToolExecutionApi } from "@earendil-works/pi-roam/v1/worker";
import { ReeveApproval } from "./contract.ts";
import type { ChangePreview, LedgerKind } from "./contract.ts";
import { JsonRecord, parsed } from "./parsed.ts";
import { reevePlugin } from "./plugin.ts";
import { verdictFor } from "./policy.ts";
import type { OperationInput } from "./policy.ts";

const ASKED = reevePlugin.id("asked");

const WHY = "Pi wants to make a change that reeve asks a person about.";

// oxlint-disable-next-line typescript/consistent-type-definitions -- a memo holds index-signature data, which an interface does not fit.
type Asked = {
  readonly request: RequestId;
  readonly change: string;
  readonly preview: ChangePreview;
};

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

type Ledger = WithTicks<typeof LedgerKind.contract, ["work"]>;

type Memory = Pick<ToolExecutionApi, "memo" | "readSignal">;

const changeOf = (operation: string, input: OperationInput) => JSON.stringify([operation, input]);

const answerTo = async (asked: Asked, api: Memory, context: Context) => {
  const settled = await api.readSignal(RequestSettled, asked.request, context);
  return settled?.kind === "value" ? settled.value : undefined;
};

interface Answer {
  readonly status: string;
  readonly result?: JsonValue | undefined;
}

export const sealOfYes = (
  asked: Pick<Asked, "change" | "preview">,
  answer: Answer | undefined,
  operation: string,
  input: OperationInput,
) =>
  asked.change === changeOf(operation, input) &&
  answer?.status === "resolved" &&
  isYes(answer.result)
    ? asked.preview.seal
    : null;

export const approvedSeal = async (
  operation: string,
  input: OperationInput,
  api: Memory,
  context: Context,
): Promise<string | null> => {
  const asked = await api.memo<Asked>(ASKED, context);
  return asked === undefined
    ? null
    : sealOfYes(asked, await answerTo(asked, api, context), operation, input);
};

export const changeIn = (given: string) => {
  const call = parsed(CallArguments, given);
  return (
    call ?? {
      block: "These arguments cannot be read, so nothing was done. Give operation and input.",
    }
  );
};

const shownToAPerson = async (
  operation: string,
  input: OperationInput,
  ledger: Ledger,
  context: Context,
): Promise<ChangePreview | { readonly why: string }> => {
  try {
    return await chord(async (ctx) => await ledger.preview({ operation, input }, ctx), context);
  } catch (error) {
    return { why: error instanceof Error ? error.message : String(error) };
  }
};

export const approvalGate = (tool: string, ledger: Ledger) =>
  hook(ToolTask, {
    beforeTool: async (call, api, context) => {
      if (call.name !== tool) {
        return PASS;
      }
      const given = changeIn(JSON.stringify(call.arguments));
      if ("block" in given) {
        return given;
      }
      const { operation, input } = given;
      if (verdictFor(operation, input).kind !== "ask") {
        return PASS;
      }
      const asked = await api.memo<Asked>(ASKED, context);
      if (asked !== undefined) {
        if (asked.change !== changeOf(operation, input)) {
          return { block: "The change is not the one a person was asked about." };
        }
        const answer = await answerTo(asked, api, context);
        if (answer !== undefined) {
          return answer.status === "resolved" && isYes(answer.result)
            ? PASS
            : { block: refusalOf(answer.status) };
        }
      }
      const preview = asked?.preview ?? (await shownToAPerson(operation, input, ledger, context));
      if ("why" in preview) {
        return { block: preview.why };
      }
      const receipt = await raiseAsAgents(
        ReeveApproval,
        { input: preview, why: WHY },
        withRequestInvocation(
          { conversationId: api.conversationId, callId: call.id, taskId: api.taskId },
          context,
        ),
      );
      if (asked === undefined) {
        await api.memo<Asked>(
          ASKED,
          {
            request: receipt.request,
            change: changeOf(operation, input),
            preview,
          },
          context,
        );
      }
      return receipt.status === "open" || receipt.status === "resolved"
        ? { sleep: { signals: [RequestSettled.key(receipt.request)] } }
        : { block: refusalOf(receipt.status) };
    },
  });
