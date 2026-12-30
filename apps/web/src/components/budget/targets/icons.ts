import type { TargetKind } from "@reeve/contract/targets";
import {
  CornerUpRightIcon,
  ArrowUpToLineIcon,
  CalendarCheckIcon,
  CalendarClockIcon,
  ChartPieIcon,
  FlagIcon,
  HistoryIcon,
  PercentIcon,
  RepeatIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const ICONS: Record<TargetKind, LucideIcon> = {
  fixed: RepeatIcon,
  "save-by": CalendarClockIcon,
  "top-up": ArrowUpToLineIcon,
  goal: FlagIcon,
  schedule: CalendarCheckIcon,
  percentage: PercentIcon,
  history: HistoryIcon,
  remainder: ChartPieIcon,
};

export const LEFTOVER_ICON: LucideIcon = CornerUpRightIcon;
