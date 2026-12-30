import type { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import type { Choice } from "@reeve/ui-next/choice";
import { Icon } from "@reeve/ui-next/icon";
import { Plus, X } from "@reeve/ui-next/icons";
import { TextInput } from "@reeve/ui-next/input";
import { ChoicesSelect } from "@reeve/ui-next/select";
import { MAX_FORECAST_LINES, nextLine, withAccounts } from "../forecast.ts";
import type { ForecastLine } from "../settings.ts";
import { FilterButton, Filters } from "./filter-controls.ts";
import { SeriesKey } from "./graphs/ForecastGraph.ts";

export interface LinesEditorOptions<M> {
  readonly id: string;
  readonly series: readonly ForecastLine[];
  readonly accounts: readonly Choice[];
  readonly onChange: (series: readonly ForecastLine[]) => M;
}

export const LinesEditor = <M>(
  h: Html.H<M>,
  { accounts, id, onChange, series }: LinesEditorOptions<M>,
) => {
  const replaced = (line: ForecastLine) =>
    onChange(series.map((each) => (each.id === line.id ? line : each)));

  return h.div
    .key("lines")
    .id(id)
    .class("grid gap-3")
    .children(
      series.map((line, index) => {
        const name = `Line ${index + 1}`;

        return h.fieldset
          .key(line.id)
          .class("grid gap-2 border-b pb-3")
          .attr("aria-label", `Forecast line ${index + 1}`)
          .children(
            h.div.class("flex flex-wrap items-center gap-2").children(
              SeriesKey(h, index, name),
              TextInput(h, {
                label: `${name} name`,
                class: "w-52",
                maxLength: 80,
                value: line.name,
                onUpdate: (text) => replaced({ ...line, name: text }),
              }),
              ChoicesSelect(h, {
                key: `${line.id}:accounts`,
                props: {
                  label: `${name} accounts`,
                  none: "All accounts",
                  class: "w-auto max-w-72 min-w-36",
                  items: accounts,
                  value: line.accounts ?? [],
                },
                onEmit: { Picked: ({ values }) => replaced(withAccounts(line, values)) },
              }),
              FilterButton(
                h,
                line,
                ({ conditions }) => replaced({ ...line, conditions }),
                `${line.id}:filter`,
              ),
              Button(h, { variant: "ghost", disabled: series.length === 1 })
                .attr("aria-label", `Remove line ${index + 1}`)
                .on("click", onChange(series.filter((each) => each.id !== line.id)))
                .children(Icon(h, X), "Remove"),
            ),
            Filters(
              h,
              line,
              ({ conditions, conditionsOp }) => replaced({ ...line, conditions, conditionsOp }),
              { key: `${line.id}:filters` },
            ),
          );
      }),
      h.div.key("add").children(
        Button(h, { variant: "outline", disabled: series.length >= MAX_FORECAST_LINES })
          .on("click", onChange([...series, nextLine(series)]))
          .children(Icon(h, Plus), "Add line"),
      ),
    );
};
