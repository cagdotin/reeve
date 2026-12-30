import type { CleanupApplied, TemplateCheck, TemplatesApplied } from "@reeve/contract/catalog";
import type { Toast } from "#toasts/services/Notify";

const APPLIED = {
  "templates-applied": "Targets applied",
  "templates-up-to-date": "Everything is budgeted already",
  "template-errors": "Some targets could not run",
} as const;

export const appliedToast = ({ applied, errors, message }: TemplatesApplied): Toast => ({
  type: errors.length > 0 ? "warning" : "success",
  title: APPLIED[message],
  description:
    errors.length > 0
      ? errors.join("\n")
      : `${applied} ${applied === 1 ? "category" : "categories"} budgeted`,
});

const CLEANED = {
  "cleanup-applied": "Cleanup done",
  "cleanup-up-to-date": "Nothing to clean up",
  "cleanup-no-funds": "No funds left to distribute",
} as const;

export const cleanupToast = ({ message, warnings }: CleanupApplied): Toast => ({
  type: warnings.length > 0 ? "warning" : "success",
  title: CLEANED[message],
  description: warnings.length === 0 ? undefined : warnings.join("\n"),
});

export const checkToast = ({ ok, problems }: TemplateCheck): Toast => ({
  type: ok ? "success" : "warning",
  title: ok ? "All targets are valid" : "Some targets have problems",
  description:
    problems.length === 0
      ? undefined
      : problems.map(({ message, name }) => `${name}: ${message}`).join("\n"),
});
