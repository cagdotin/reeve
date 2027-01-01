export interface FieldNow {
  readonly ref: string;
  readonly label: string;
  readonly value: string;
  readonly kind: "text" | "check" | "other";
  readonly secret: boolean;
  readonly draft: boolean;
  readonly locked: boolean;
  readonly untouched: string | null;
}

export interface Wanted {
  readonly field: string;
  readonly value: string;
}

export interface Step {
  readonly ref: string;
  readonly value: string;
}

type Plan =
  | { readonly kind: "refuse"; readonly why: string }
  | { readonly kind: "fill"; readonly steps: readonly Step[] };

const CHECKS = new Map([
  ["yes", "yes"],
  ["true", "yes"],
  ["no", "no"],
  ["false", "no"],
]);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const refusalOf = (field: FieldNow, value: string, unsaved: boolean) => {
  const name = JSON.stringify(field.label);
  if (field.secret) {
    return `${name} holds a secret. Only the person may fill it in.`;
  }
  if (!field.draft) {
    return `${name} may save by itself, so it is not filled in. Ask the person, or use write.`;
  }
  if (field.locked) {
    return `${name} cannot be edited now.`;
  }
  if (field.kind === "other" || (field.kind === "check" && !CHECKS.has(value.toLowerCase()))) {
    return field.kind === "other"
      ? `${name} is a list to pick from, which cannot be filled in.`
      : `${name} takes yes or no.`;
  }
  return unsaved && field.value !== "" && field.value !== field.untouched
    ? `${name} holds an edit of the person that is not saved. It was left as it is.`
    : null;
};

const refuse = (why: string): Plan => ({ kind: "refuse", why });

export const planFill = (
  fields: readonly FieldNow[],
  wanted: readonly Wanted[],
  unsaved: boolean,
): Plan => {
  const steps: Step[] = [];
  for (const { field: asked, value } of wanted) {
    const byRef = fields.filter(({ ref }) => ref === asked);
    const named = byRef.length > 0 ? byRef : fields.filter(({ label }) => same(label, asked));
    const drafts = named.filter(({ draft }) => draft);
    const [field, other] = drafts.length > 0 ? drafts : named;
    if (field === undefined) {
      return refuse(`There is no field ${JSON.stringify(asked)} there now. Look again.`);
    }
    if (other !== undefined) {
      return refuse(`Several fields are named ${JSON.stringify(asked)}. Give the ref.`);
    }
    const why = refusalOf(field, value, unsaved);
    if (why !== null) {
      return refuse(why);
    }
    steps.push({
      ref: field.ref,
      value: field.kind === "check" ? (CHECKS.get(value.toLowerCase()) ?? value) : value,
    });
  }
  return { kind: "fill", steps };
};
