import type { TargetPreview } from "@reeve/contract/catalog";

export type PreviewLine =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "budgeted"; readonly budgeted: number };

const text = (line: string): PreviewLine => ({ kind: "text", text: line });

export const previewLine = (
  ready: boolean,
  preview: Pick<TargetPreview, "budgeted" | "problems"> | null,
): PreviewLine => {
  if (!ready) {
    return text("Fix the targets above to see what they budget.");
  }

  if (preview !== null && preview.problems.length > 0) {
    return text(preview.problems.join(" "));
  }

  return preview === null || preview.budgeted === null
    ? text("Working it out…")
    : { kind: "budgeted", budgeted: preview.budgeted };
};
