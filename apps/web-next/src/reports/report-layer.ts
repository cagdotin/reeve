import { Layer } from "effect";
import { ListCategories } from "#categories/queries/ListCategories";
import { ListPayees } from "#payees/queries/ListPayees";
import { GetSavedReport } from "./queries/GetSavedReport.ts";
import { RunCustomReport } from "./queries/RunCustomReport.ts";
import { SavedReportUsage } from "./queries/SavedReportUsage.ts";
import { CreateSavedReport } from "./services/CreateSavedReport.ts";
import { UpdateSavedReport } from "./services/UpdateSavedReport.ts";

export const reportLayer = Layer.mergeAll(
  CreateSavedReport.layer,
  GetSavedReport.layer,
  ListCategories.layer,
  ListPayees.layer,
  RunCustomReport.layer,
  SavedReportUsage.layer,
  UpdateSavedReport.layer,
);
