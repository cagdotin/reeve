// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import { kindNameOf } from "@earendil-works/pi-roam/v1";
import type { Ctx, PiRoamPrincipal, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MessagesKind } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { PORTS_SWITCHES, PortsKind } from "@earendil-works/pi-roam/v1/ports";
import { AgentsFilesKind, InstructionsKind, SkillsKind } from "@earendil-works/pi-roam/v1/prompt";
import type { WorkspaceThing } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { TERMINAL_SWITCHES, TerminalToolsKind } from "@earendil-works/pi-roam/v1/terminals";
import { CODING_SWITCHES, CodingToolsKind } from "@earendil-works/pi-roam/v1/tools";
import { LedgerKind, ReviewKind } from "./contract.ts";
import { STEWARD_INSTRUCTIONS } from "./steward.ts";

const A_NEW_SCRATCH_FOLDER = null;

const mcpJson = (): WorkspaceThing["kind"] => {
  const name = kindNameOf("pi.mcp.files");
  if (name === undefined) {
    throw new Error("cagin.reeve: pi.mcp.files is no kind's name");
  }
  return { kind: "thing", name };
};

const NO_MESSAGING = ["list", "send", "answer", "stop"] as const;

export const stewardsThings = async (
  parent: WorkspaceId,
  ctx: Ctx<PiRoamPrincipal>,
): Promise<readonly WorkspaceThing[]> => {
  const { model, shared } = await nearestDefaults(parent, ctx);
  const defaults = { model, shared, location: A_NEW_SCRATCH_FOLDER, opensWith: null };
  return [
    { kind: LedgerKind, name: "Money", input: {}, fixed: true },
    { kind: ReviewKind, name: "Budget review", input: {}, fixed: true },
    { kind: SessionDefaultsKind, name: "Session defaults", input: { defaults }, fixed: true },
    {
      kind: InstructionsKind,
      name: "Steward",
      input: { text: STEWARD_INSTRUCTIONS },
      fixed: false,
    },
    {
      kind: CodingToolsKind,
      name: "Coding tools",
      input: { disabled: [...CODING_SWITCHES] },
      fixed: false,
    },
    {
      kind: TerminalToolsKind,
      name: "Terminal tools",
      input: { disabled: [...TERMINAL_SWITCHES, "manage"] },
      fixed: false,
    },
    {
      kind: PortsKind,
      name: "Port forwards",
      input: { disabled: [...PORTS_SWITCHES, "manage"] },
      fixed: false,
    },
    {
      kind: MessagesKind,
      name: "Agent to agent",
      input: { disabled: [...NO_MESSAGING] },
      fixed: false,
    },
    {
      kind: AgentsFilesKind,
      name: "AGENTS.md files",
      input: { serverGlobal: false, machineGlobal: false, workingFolder: false },
      fixed: false,
    },
    {
      kind: mcpJson(),
      name: "mcp.json",
      input: { machineFile: false, projectFile: false },
      fixed: false,
    },
    { kind: SkillsKind, name: "Skills", input: { user: false, project: false }, fixed: false },
  ];
};
