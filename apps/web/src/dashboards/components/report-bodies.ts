import type { Book } from "@reeve/contract";
import type { BalanceForecastReport as Forecast } from "@reeve/contract/catalog";
import { AccountScope, reportSettings } from "@reeve/contract/catalog";
import { Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { cn } from "@reeve/ui/cn";
import { writeTo } from "#api/book-data";
import {
  AgeOfMoneyReport,
  BalanceForecastReport,
  BudgetAnalysisReport,
  CalendarReport,
  CashFlowReport,
  CrossoverReport,
  EvaluateFormula,
  MonteCarloReport,
  NetWorthReport,
  RunCustomReport,
  SpendingReport,
  SummaryReport,
} from "#api/operations";
import { Money } from "#books/components/Money";
import { ageText, ageTone, TREND } from "#reports/age";
import { AgeOfMoneyGraph } from "#reports/components/graphs/AgeOfMoneyGraph";
import { BudgetAnalysisGraph } from "#reports/components/graphs/BudgetAnalysisGraph";
import { MonthGraph } from "#reports/components/graphs/CalendarGraph";
import { CashFlowGraph } from "#reports/components/graphs/CashFlowGraph";
import { CrossoverGraph } from "#reports/components/graphs/CrossoverGraph";
import { CustomGraph } from "#reports/components/graphs/CustomGraph";
import { ForecastGraph, SeriesSummary } from "#reports/components/graphs/ForecastGraph";
import { MonteCarloGraph } from "#reports/components/graphs/MonteCarloGraph";
import { NetWorthGraph } from "#reports/components/graphs/NetWorthGraph";
import { SpendingGraph } from "#reports/components/graphs/SpendingGraph";
import { SummaryValue } from "#reports/components/report-parts";
import { formulaText } from "#reports/formula";
import {
  ageOfMoneyInput,
  balanceForecastInput,
  budgetAnalysisInput,
  calendarInput,
  cashFlowInput,
  crossoverInput,
  monteCarloInput,
  netWorthInput,
  spendingInput,
  summaryInput,
} from "#reports/inputs";
import { rangeLabel, tenths } from "#reports/labels";
import {
  AgeOfMoneySettings,
  BalanceForecastSettings,
  BudgetAnalysisSettings,
  CalendarSettings,
  CashFlowSettings,
  CrossoverSettings,
  FormulaSettings,
  MonteCarloSettings,
  NetWorthSettings,
  SpendingSettings,
  SummarySettings,
} from "#reports/settings";
import { comparisonLabel, spendingFigures } from "#reports/spending";
import { graphOf } from "../graph-type.ts";
import { crossoverWords, spendingWords } from "../report-words.ts";
import { TargetSchema } from "./widget-result.ts";
import type { Target } from "./widget-result.ts";
import { widget } from "./widget.ts";

const shown = {
  scope: Schema.optional(AccountScope),
  target: Schema.NullOr(TargetSchema),
};

interface BodyProps<Settings> {
  readonly settings: Settings;
  readonly scope?: AccountScope | undefined;
  readonly target: Target | null;
}

export const bodyProps = <Settings>(
  settings: Schema.Codec<Settings, unknown>,
): Schema.Codec<BodyProps<Settings>, unknown> => Schema.Struct({ settings, ...shown });

const scoped = (scope: AccountScope | undefined) => (scope === undefined ? {} : { scope });

const CHART = "grid min-h-0 flex-1 grid-rows-[0_1fr]";

const PLAIN = "font-sans";

const Headline = <M>(
  h: Html.H<M>,
  figure: View.Content<M> | string,
  below: View.Content<M> | string,
) =>
  h.div
    .class("grid gap-0.5")
    .children(
      h.span.class("text-xl font-semibold").children(figure),
      h.span.class("text-xs text-muted-foreground").children(below),
    );

export const NetWorthBody = widget({
  name: "NetWorthBody",
  props: bodyProps(NetWorthSettings),
  query: NetWorthReport,
  input: (book, { scope, settings }) =>
    writeTo(book, { ...netWorthInput(settings), ...scoped(scope) }),
  view: (h, { answer: report, book, props: { settings } }) => [
    Headline(
      h,
      Money(h, book, { amount: report.netWorth, tone: "none", class: PLAIN }),
      h.span.children(
        Money(h, book, { amount: report.totalChange, tone: "balance", class: PLAIN }),
        ` · ${rangeLabel(report.start, report.end)}`,
      ),
    ),
    NetWorthGraph(h, { book, report, mode: settings.mode, compact: true, class: CHART }),
  ],
});

export const CashFlowBody = widget({
  name: "CashFlowBody",
  props: bodyProps(CashFlowSettings),
  query: CashFlowReport,
  input: (book, { scope, settings }) =>
    writeTo(book, { ...cashFlowInput(settings), ...scoped(scope) }),
  view: (h, { answer: report, book }) => {
    const { end, start, totalExpenses, totalIncome, totalTransfers } = report;
    const part = (label: string, amount: number) =>
      h.span.children(
        `${label} `,
        Money(h, book, { amount, tone: "none", class: "text-foreground" }),
      );
    return [
      Headline(
        h,
        Money(h, book, {
          amount: totalIncome + totalExpenses + totalTransfers,
          tone: "balance",
          class: PLAIN,
        }),
        rangeLabel(start, end),
      ),
      h.div
        .class("flex gap-4 text-xs text-muted-foreground")
        .children(part("Income", totalIncome), part("Expenses", totalExpenses)),
      CashFlowGraph(h, { book, report, showBalance: false, compact: true, class: CHART }),
    ];
  },
});

export const SpendingBody = widget({
  name: "SpendingBody",
  props: bodyProps(SpendingSettings),
  query: SpendingReport,
  input: (book, { scope, settings }) =>
    writeTo(book, { ...spendingInput(settings), ...scoped(scope) }),
  view: (h, { answer: report, book, props: { settings } }) => {
    const { mode = "single-month" } = settings;
    return [
      Headline(
        h,
        spendingWords(book, spendingFigures(report, mode).difference),
        `than ${comparisonLabel(mode, report).toLowerCase()}`,
      ),
      SpendingGraph(h, { book, report, mode, compact: true, class: CHART }),
    ];
  },
});

interface Sized {
  readonly fontSize: number;
}

const sizedProps = <Settings>(
  settings: Schema.Codec<Settings, unknown>,
): Schema.Codec<BodyProps<Settings> & Sized, unknown> =>
  Schema.Struct({ settings, ...shown, fontSize: Schema.Finite });

export const SummaryBody = widget({
  name: "SummaryBody",
  props: sizedProps(SummarySettings),
  query: SummaryReport,
  input: (book, { scope, settings }) =>
    writeTo(book, { ...summaryInput(settings), ...scoped(scope) }),
  view: (h, { answer: { end, start, total }, book, props: { fontSize, settings } }) => [
    h.div.class("flex flex-1 flex-col items-center justify-center gap-1").children(
      SummaryValue(h, {
        book,
        value: total,
        percentage: settings.content?.type === "percentage",
        size: fontSize,
      }),
      h.span.class("text-xs text-muted-foreground").children(rangeLabel(start, end)),
    ),
  ],
});

export const CalendarBody = widget({
  name: "CalendarBody",
  props: bodyProps(CalendarSettings),
  query: CalendarReport,
  input: (book, { scope, settings }) =>
    writeTo(book, { ...calendarInput(settings), ...scoped(scope) }),
  view: (h, { answer: { months }, book }) => [
    h.div
      .class(
        "grid min-h-0 flex-1 auto-cols-[minmax(10rem,1fr)] grid-flow-col gap-4 overflow-hidden",
      )
      .children(
        months.toReversed().map((month) =>
          h.div
            .key(month.month)
            .class("contents")
            .children(MonthGraph(h, { book, month, compact: true })),
        ),
      ),
  ],
});

export const CrossoverBody = widget({
  name: "CrossoverBody",
  props: bodyProps(CrossoverSettings),
  query: CrossoverReport,
  input: (book, { settings }) => writeTo(book, crossoverInput(settings)),
  view: (h, { answer: report, book }) => {
    const { away, month } = crossoverWords(report);
    return [
      Headline(h, away, month),
      CrossoverGraph(h, { book, report, compact: true, class: CHART }),
    ];
  },
});

export const BudgetAnalysisBody = widget({
  name: "BudgetAnalysisBody",
  props: bodyProps(BudgetAnalysisSettings),
  query: BudgetAnalysisReport,
  input: (book, { settings }) => writeTo(book, budgetAnalysisInput(settings)),
  view: (h, { answer: report, book, props: { settings } }) => {
    const { balanceOnly, graphType, showBalance } = settings;
    return [
      Headline(
        h,
        Money(h, book, { amount: report.endingBalance, tone: "balance", class: PLAIN }),
        rangeLabel(report.start, report.end),
      ),
      BudgetAnalysisGraph(h, {
        book,
        report,
        graphType,
        showBalance,
        balanceOnly,
        compact: true,
        class: CHART,
      }),
    ];
  },
});

export const AgeOfMoneyBody = widget({
  name: "AgeOfMoneyBody",
  props: bodyProps(AgeOfMoneySettings),
  query: AgeOfMoneyReport,
  input: (book, { scope, settings }) =>
    writeTo(book, { ...ageOfMoneyInput(settings), ...scoped(scope) }),
  view: (h, { answer: report }) => {
    const { currentAge, end, insufficientData, start, trend } = report;
    const range = rangeLabel(start, end);
    return [
      h.div
        .class("flex items-end justify-between gap-2")
        .children(
          h.div
            .class("grid gap-0.5")
            .children(
              h.span
                .class(cn("text-xl font-semibold", ageTone(currentAge)))
                .children(ageText(currentAge)),
              h.span
                .class("text-xs text-muted-foreground")
                .children(currentAge === null ? range : `${TREND[trend]} · ${range}`),
            ),
          insufficientData
            ? h.span.class("text-[11px] text-warning-foreground").children("Incomplete data")
            : null,
        ),
      AgeOfMoneyGraph(h, { report, compact: true, class: CHART }),
    ];
  },
});

const forecastHeadline = <M>(h: Html.H<M>, book: Book, { end, lines, start }: Forecast) => {
  const range = rangeLabel(start, end);
  if (lines.some(({ name }) => name !== "")) {
    return h.div
      .class("min-h-0 shrink overflow-hidden")
      .children(
        h.span.class("text-xs text-muted-foreground").children(range),
        SeriesSummary(h, { book, lines, compact: true }),
      );
  }
  const ending = lines[0]?.endingPoint ?? null;
  const lowest = lines[0]?.lowestPoint ?? null;
  return Headline(
    h,
    ending === null ? "—" : Money(h, book, { amount: ending.balance, class: PLAIN }),
    lowest === null || ending === null || lowest.date === ending.date
      ? range
      : h.span.children(
          `${range} · Low `,
          Money(h, book, { amount: lowest.balance, class: PLAIN }),
        ),
  );
};

export const BalanceForecastBody = widget({
  name: "BalanceForecastBody",
  props: bodyProps(BalanceForecastSettings),
  query: BalanceForecastReport,
  input: (book, { scope, settings }) =>
    writeTo(book, {
      ...balanceForecastInput(settings, book.settings.budgetType === "tracking"),
      ...scoped(scope),
    }),
  view: (h, { answer: report, book, props: { settings } }) => [
    forecastHeadline(h, book, report),
    report.chartData.length === 0
      ? h.p.class("text-xs text-muted-foreground").children("No transactions in this forecast.")
      : ForecastGraph(h, {
          book,
          report,
          yAxisBase: settings.yAxisBase,
          compact: true,
          class: "min-h-0 flex-1",
        }),
  ],
});

export const FormulaBody = widget({
  name: "FormulaBody",
  props: sizedProps(FormulaSettings),
  query: EvaluateFormula,
  input: (book, { settings: { formula = "=0", queries = {} } }) =>
    writeTo(book, { formula, queries }),
  view: (h, { answer: { error, result }, props: { fontSize } }) => [
    h.div.class("flex flex-1 items-center justify-center").children(
      error === null
        ? h.span
            .class("font-semibold")
            .style({ fontSize: `${fontSize}px` })
            .children(formulaText(result))
        : h.span.class("text-xs text-destructive-foreground").children(error),
    ),
  ],
});

export const CustomBody = widget({
  name: "CustomBody",
  props: Schema.Struct({ settings: reportSettings.custom, ...shown, report: Schema.String }),
  query: RunCustomReport,
  input: (book, { report, scope }) => writeTo(book, { id: report, ...scoped(scope) }),
  view: (h, { answer: report, book, props: { settings } }) => [
    h.span.class("text-xs text-muted-foreground").children(rangeLabel(report.start, report.end)),
    h.div.class("min-h-0 flex-1").children(
      CustomGraph(h, {
        book,
        report,
        mode: settings.mode ?? "total",
        graph: graphOf(settings.graphType),
        groupBy: settings.groupBy ?? "Category",
        balanceType: settings.balanceType ?? "Payment",
        compact: true,
      }),
    ),
  ],
});

export const MonteCarloBody = widget({
  name: "MonteCarloBody",
  props: bodyProps(MonteCarloSettings),
  query: MonteCarloReport,
  input: (book, { settings }) => writeTo(book, monteCarloInput(settings, { todaysMoney: true })),
  view: (h, { answer: report, book }) => {
    const { currentAge = 60 } = report.config;
    return [
      Headline(
        h,
        `${tenths(report.successRate * 100)}%`,
        `Success rate to age ${currentAge + report.horizonYears}`,
      ),
      MonteCarloGraph(h, {
        book,
        bands: report.percentileBands,
        startAge: currentAge,
        compact: true,
        class: "min-h-0 flex-1",
      }),
    ];
  },
});
