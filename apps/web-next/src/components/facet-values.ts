import { Schema } from "effect";

const FacetOptionSchema = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  count: Schema.optional(Schema.Finite),
  depth: Schema.optional(Schema.Finite),
  hint: Schema.optional(Schema.String),
});

export type FacetOption = typeof FacetOptionSchema.Type;

export const FacetGroupSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  options: Schema.Array(FacetOptionSchema),
});

export type FacetGroup = typeof FacetGroupSchema.Type;

export const FacetValueSchema = Schema.Record(Schema.String, Schema.Array(Schema.String));

export type FacetValue = typeof FacetValueSchema.Type;

export const facetCount = (value: FacetValue) =>
  Object.values(value).reduce((sum, picked) => sum + picked.length, 0);

export const chosen = (value: FacetValue, group: string) => {
  const values = value[group];

  return values === undefined || values.length === 0 ? undefined : values;
};

const canonical = (value: FacetValue) =>
  JSON.stringify(
    Object.entries(value)
      .flatMap(([key, values]) => (values.length === 0 ? [] : [[key, values.toSorted()] as const]))
      .toSorted(([x], [y]) => x.localeCompare(y)),
  );

export const sameFilters = (a: FacetValue, b: FacetValue) => canonical(a) === canonical(b);

export const withFacet = (
  value: FacetValue,
  group: string,
  values: readonly string[],
): FacetValue => {
  const { [group]: _dropped, ...rest } = value;

  return values.length === 0 ? rest : { ...rest, [group]: values };
};

export const labelsOf = (group: FacetGroup, values: readonly string[]) =>
  values.map((value) => group.options.find((option) => option.value === value)?.label ?? value);

const NAMED_AT_MOST = 2;

export const summaryOf = (labels: readonly string[]) =>
  labels.length > NAMED_AT_MOST ? `${labels.length} selected` : labels.join(", ");

export const matchingGroups = (
  groups: readonly FacetGroup[],
  text: string,
): readonly FacetGroup[] => {
  const query = text.trim().toLowerCase();

  return groups.flatMap((group) => {
    const options =
      query === ""
        ? group.options
        : group.options.filter(({ label }) => label.toLowerCase().includes(query));

    return options.length === 0 ? [] : [{ ...group, options }];
  });
};
