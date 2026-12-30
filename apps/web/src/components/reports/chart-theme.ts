import { useTheme } from "@/components/theme-provider";
import { CHART_CHROME, CHART_SERIES } from "./chart-colors";
import { present } from "../../lib/present.ts";

export interface ChartTheme {
  readonly series: readonly string[];
  readonly grid: string;
  readonly axis: string;
  readonly tick: string;
  readonly ink: string;
  readonly surface: string;
  readonly out: string;
}

export const useChartTheme = (): ChartTheme => {
  const { resolvedTheme } = useTheme();

  return { series: CHART_SERIES[resolvedTheme], ...CHART_CHROME[resolvedTheme] };
};

export const slot = (theme: ChartTheme, index: number) =>
  present(theme.series[Math.min(index, theme.series.length - 1)]);

export const MAX_SERIES = 8;
