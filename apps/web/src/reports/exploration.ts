import type { AccountScope, ReportType, SavedReportDefinition } from "@reeve/contract/catalog";
import { Equal, Option, Schema } from "effect";
import { AppRoute } from "#routes";
import { reportScope } from "./scope.ts";
import type { ReportScope } from "./scope.ts";
import { ReportSource } from "./source.ts";
import type { ReportSourceValue } from "./source.ts";

export const ReportRoute = AppRoute.subset([
  "ReportAgeOfMoney",
  "ReportBalanceForecast",
  "ReportBudgetAnalysis",
  "ReportCalendar",
  "ReportCashFlow",
  "ReportCrossover",
  "ReportFormula",
  "ReportMonteCarlo",
  "ReportNetWorth",
  "ReportSankey",
  "ReportSpending",
  "ReportSummary",
]);

export type ReportRouteValue = typeof ReportRoute.Type;

export const ReportProps = Schema.Struct({
  route: ReportRoute,
  saved: Schema.NullOr(ReportSource),
  missing: Schema.Boolean,
});

export type ReportPropsValue = typeof ReportProps.Type;

interface Named {
  readonly name?: string;
}

export interface ReportSpec<S extends Named> {
  readonly title: string;
  readonly type: ReportType;
  readonly schema: Schema.Codec<S, unknown>;
  readonly defaults: () => S;
  readonly held: (definition: SavedReportDefinition) => S | null;
}

export interface Exploration<S> extends ReportScope {
  readonly name: string;
  readonly base: S;
  readonly settings: S;
  readonly unnamed: Omit<S, "name">;
  readonly dirty: boolean;
}

export const baseOf = <S extends Named>(
  spec: ReportSpec<S>,
  saved: ReportSourceValue | null,
): S => {
  const held = saved === null ? null : spec.held(saved.definition);
  return saved === null || held === null
    ? spec.defaults()
    : { ...spec.defaults(), ...held, name: saved.name };
};

const named = (name: string | undefined, title: string) =>
  name === undefined || name === "" ? title : name;

export const explorationOf = <S extends Named>(
  spec: ReportSpec<S>,
  { route, saved }: Pick<ReportPropsValue, "route" | "saved">,
): Exploration<S> => {
  const base = baseOf(spec, saved);
  const settings = Option.getOrElse(
    Schema.decodeOption(spec.schema)(route.search.explore),
    () => base,
  );
  const { name, ...unnamed } = settings;
  return {
    ...reportScope(route.search.scope, saved?.definition.scope.accounts),
    name: named(name, spec.title),
    base,
    settings,
    unnamed,
    dirty: !Equal.equals(settings, base),
  };
};

export const scopedInput = <S extends Named, Input>(
  spec: ReportSpec<S>,
  props: Pick<ReportPropsValue, "route" | "saved">,
  inputOf: (settings: S) => Input,
): Input & { readonly scope: AccountScope } => {
  const { scope, settings } = explorationOf(spec, props);
  return { ...inputOf(settings), scope };
};

export const definitionOf = <Type extends ReportType, S>(
  type: Type,
  { scope, unnamed }: Pick<Exploration<S>, "scope" | "unnamed">,
) => ({ version: 1, type, settings: unnamed, scope: { accounts: scope } }) as const;

export const shellProps = <S>(
  { missing, route, saved }: ReportPropsValue,
  { dirty, explored, name }: Exploration<S>,
  definition: SavedReportDefinition,
) => ({ route, saved, missing, dirty, explored, name, definition });

export type Explore = ReportRouteValue["search"]["explore"];

export const exploredSearch = <S extends object>(
  { base, settings }: Pick<Exploration<S>, "base" | "settings">,
  change: Partial<S>,
): Explore => {
  const next = Object.fromEntries(
    Object.entries({ ...settings, ...change }).filter(([, value]) => value !== undefined),
  );
  return Equal.equals(next, base) ? undefined : next;
};
