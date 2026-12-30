import type { IconData } from "@reeve/ui-next/icon";
import {
  ArrowUpToLine,
  CalendarCheck,
  CalendarClock,
  ChartPie,
  CornerUpRight,
  Flag,
  History,
  Percent,
  Repeat,
} from "@reeve/ui-next/icons";
import type { TargetMark } from "./category-targets.ts";

export const TARGET_ICONS: Readonly<Record<TargetMark, IconData>> = {
  fixed: Repeat,
  "save-by": CalendarClock,
  "top-up": ArrowUpToLine,
  goal: Flag,
  schedule: CalendarCheck,
  percentage: Percent,
  history: History,
  remainder: ChartPie,
  leftovers: CornerUpRight,
};
