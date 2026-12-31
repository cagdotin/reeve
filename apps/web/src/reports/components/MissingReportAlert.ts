import type { Html } from "effect/ui/html";
import { PageAlert } from "#shell/components/PageAlert";

export const MissingReportAlert = <M>(h: Html.H<M>, widget: boolean) =>
  PageAlert(h, {
    key: "missing-report",
    variant: "info",
    title: widget ? "That widget no longer exists" : "That saved report no longer exists",
    description: `It was ${widget ? "removed" : "deleted"}, or belongs to another book. Save as a new report to keep these settings.`,
  });
