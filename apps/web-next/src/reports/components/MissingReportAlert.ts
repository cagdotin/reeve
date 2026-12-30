import type { Html } from "effect/ui/html";
import { PageAlert } from "#shell/components/PageAlert";

export const MissingReportAlert = <M>(h: Html.H<M>) =>
  PageAlert(h, {
    key: "missing-report",
    variant: "info",
    title: "That saved report no longer exists",
    description:
      "It was deleted, or belongs to another book. Save as a new report to keep these settings.",
  });
