import type { Account } from "@reeve/contract";
import { Schema } from "effect";
import { Download, FileUp, Landmark } from "@reeve/ui/icons";
import type { MenuGroup } from "@reeve/ui/menu";
import { AppRoute } from "#routes";

export const AccountActionSchema = Schema.Literals([
  "import",
  "export",
  "reconcile",
  "rename",
  "move",
  "reopen",
  "close",
  "delete",
]);

const BANKS = {
  value: "banks",
  label: "Banks…",
  icon: Landmark,
  href: AppRoute.Settings.href({ params: { section: "banks" } }),
};

const EXPORT = { value: "export", label: "Export CSV", icon: Download };

const RENAME = { value: "rename", label: "Rename…" };

const DELETE = { value: "delete", label: "Delete account…", danger: true };

export const accountMenu = ({ closed, empty, onBudget }: Account): readonly MenuGroup[] => {
  const deletion = empty ? [DELETE] : [];
  return closed
    ? [
        { id: "files", items: [BANKS, EXPORT] },
        { id: "account", separated: true, items: [RENAME] },
        {
          id: "life",
          separated: true,
          items: [{ value: "reopen", label: "Reopen account" }, ...deletion],
        },
      ]
    : [
        {
          id: "files",
          items: [{ value: "import", label: "Import transactions…", icon: FileUp }, BANKS, EXPORT],
        },
        {
          id: "account",
          separated: true,
          items: [
            { value: "reconcile", label: "Reconcile…" },
            RENAME,
            { value: "move", label: onBudget ? "Move off budget" : "Move on budget" },
          ],
        },
        {
          id: "life",
          separated: true,
          items: [{ value: "close", label: "Close account…", danger: true }, ...deletion],
        },
      ];
};
