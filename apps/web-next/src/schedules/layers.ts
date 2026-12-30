import { Layer } from "effect";
import { ListCategories } from "#categories/queries/ListCategories";
import { GetSchedule } from "./queries/GetSchedule.ts";
import { PreviewRecurrence } from "./queries/PreviewRecurrence.ts";
import { CreateSchedule } from "./services/CreateSchedule.ts";
import { UpdateSchedule } from "./services/UpdateSchedule.ts";

export const scheduleRecordLayer = Layer.mergeAll(
  CreateSchedule.layer,
  GetSchedule.layer,
  ListCategories.layer,
  PreviewRecurrence.layer,
  UpdateSchedule.layer,
);
