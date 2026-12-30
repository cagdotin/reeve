import { LeftoverSchema, TargetSchema } from "@reeve/contract/catalog";
import { currentMonth, formatAmount } from "@reeve/contract/rules";
import {
  describeLeftover,
  describeTarget,
  SPECIAL_INCOME_SOURCES,
  targetProblems,
} from "@reeve/contract/targets";
import type { LeftoverRule, Target, TargetAdjustment, TargetCap } from "@reeve/contract/targets";
import { Schema } from "effect";
import { invalid, notFound, notesOf, readSettings, setNote } from "../book.ts";
import type { Book } from "../book.ts";
import { listCategories } from "../ledger/categories.ts";
import { computeTemplates } from "./apply.ts";
import { bookEnv } from "./env.ts";
import { amountToInteger, integerToAmount } from "./months.ts";
import { cleanupOfLine, cleanupOfNote, groupKey, templatesOfNote, unparse } from "./notes.ts";
import type { ByTemplate, Limit, SpendTemplate, Template } from "./types.ts";
import { defined } from "../defined.ts";

const limitOf = (cap: TargetCap | null): Limit | null =>
  cap === null
    ? null
    : {
        amount: integerToAmount(cap.amount),
        hold: cap.hold,
        period: cap.period,
        start: cap.period === "weekly" ? cap.start : null,
      };

const capOf = (limit: Limit | null | undefined): TargetCap | null =>
  limit === null || limit === undefined
    ? null
    : {
        amount: amountToInteger(limit.amount),
        period: limit.period,
        start: limit.period === "weekly" ? (limit.start ?? null) : null,
        hold: Boolean(limit.hold),
      };

const adjustmentFields = (adjustment: TargetAdjustment | null) =>
  adjustment === null || adjustment.by === 0
    ? {}
    : {
        adjustment: adjustment.unit === "percent" ? adjustment.by : integerToAmount(adjustment.by),
        adjustmentType: adjustment.unit,
      };

const adjustmentOf = (
  adjustment: number | undefined,
  type: "percent" | "fixed" | undefined,
): TargetAdjustment | null =>
  adjustment === undefined || type === undefined
    ? null
    : { by: type === "percent" ? adjustment : amountToInteger(adjustment), unit: type };

const isSpecialSource = (of: string) =>
  SPECIAL_INCOME_SOURCES.some((source) => source === of.toLowerCase());

export const toTemplate = (
  target: Target,
  categoryName?: (id: string) => string | undefined,
): Template => {
  const directive = "template" as const;

  switch (target.type) {
    case "simple": {
      return {
        type: "simple",
        directive,
        priority: target.priority,
        monthly: target.monthly === null ? null : integerToAmount(target.monthly),
        limit: limitOf(target.cap),
      };
    }

    case "periodic": {
      return {
        type: "periodic",
        directive,
        priority: target.priority,
        amount: integerToAmount(target.amount),
        period: { period: target.period, amount: target.every },
        starting: target.starting,
        limit: limitOf(target.cap),
      };
    }

    case "by": {
      const repeat =
        target.repeat === null
          ? {}
          : { annual: target.repeat.unit === "year", repeat: target.repeat.every };

      const base = {
        directive,
        priority: target.priority,
        amount: integerToAmount(target.amount),
        month: target.month,
        ...repeat,
      };

      return target.spendFrom === null
        ? { type: "by", ...base }
        : { type: "spend", ...base, from: target.spendFrom };
    }

    case "percentage": {
      return {
        type: "percentage",
        directive,
        priority: target.priority,
        percent: target.percent,
        previous: target.previous,
        category: isSpecialSource(target.of)
          ? target.of.toLowerCase()
          : (categoryName?.(target.of) ?? target.of),
      };
    }

    case "schedule": {
      return {
        type: "schedule",
        directive,
        priority: target.priority,
        name: target.schedule,
        full: target.full,
        ...adjustmentFields(target.adjustment),
      };
    }

    case "average": {
      return {
        type: "average",
        directive,
        priority: target.priority,
        numMonths: target.months,
        ...adjustmentFields(target.adjustment),
      };
    }

    case "copy": {
      return { type: "copy", directive, priority: target.priority, lookBack: target.monthsAgo };
    }

    case "remainder": {
      return {
        type: "remainder",
        directive,
        priority: null,
        weight: target.weight,
        limit: limitOf(target.cap),
      };
    }

    case "goal": {
      return { type: "goal", directive: "goal", amount: integerToAmount(target.amount) };
    }

    default: {
      return target satisfies never;
    }
  }
};

const centsOf = (amount: number | null | undefined) =>
  amount === undefined || amount === null ? null : amountToInteger(amount);

const repeatOf = ({
  annual,
  repeat = 1,
}: ByTemplate | SpendTemplate): Extract<Target, { type: "by" }>["repeat"] =>
  annual === undefined ? null : { unit: annual ? "year" : "month", every: repeat };

export const fromTemplate = (
  template: Template,
  incomeId?: (name: string) => string | undefined,
): Target | null => {
  switch (template.type) {
    case "simple": {
      return {
        type: "simple",
        priority: template.priority,
        monthly: centsOf(template.monthly),
        cap: capOf(template.limit),
      };
    }

    case "periodic": {
      return {
        type: "periodic",
        priority: template.priority,
        amount: amountToInteger(template.amount),
        period: template.period.period,
        every: template.period.amount,
        starting: template.starting,
        cap: capOf(template.limit),
      };
    }

    case "by":
    case "spend": {
      return {
        type: "by",
        priority: template.priority,
        amount: amountToInteger(template.amount),
        month: template.month,
        repeat: repeatOf(template),
        spendFrom: template.type === "spend" ? template.from : null,
      };
    }

    case "percentage": {
      return {
        type: "percentage",
        priority: template.priority,
        percent: template.percent,
        of: isSpecialSource(template.category)
          ? template.category.toLowerCase()
          : (incomeId?.(template.category) ?? template.category),
        previous: template.previous,
      };
    }

    case "schedule": {
      return {
        type: "schedule",
        priority: template.priority,
        schedule: template.name ?? "",
        full: Boolean(template.full),
        adjustment: adjustmentOf(template.adjustment, template.adjustmentType),
      };
    }

    case "average": {
      return {
        type: "average",
        priority: template.priority,
        months: template.numMonths,
        adjustment: adjustmentOf(template.adjustment, template.adjustmentType),
      };
    }

    case "copy": {
      return { type: "copy", priority: template.priority, monthsAgo: template.lookBack };
    }

    case "remainder": {
      return { type: "remainder", weight: template.weight, cap: capOf(template.limit) };
    }

    case "goal": {
      return { type: "goal", amount: amountToInteger(template.amount) };
    }

    case "refill":
    case "limit":
    case "error": {
      return null;
    }

    default: {
      return template satisfies never;
    }
  }
};

export const targetLine = (target: Target, categoryName?: (id: string) => string | undefined) =>
  unparse([toTemplate(target, categoryName)]);

const lineTemplate = (line: string): Template | undefined => templatesOfNote(line)[0];

const isTemplateLine = (line: string) => {
  const template = lineTemplate(line);

  return template !== undefined && template.type !== "error";
};

const isCleanupLine = (line: string) => line.trim().toLowerCase().startsWith("#cleanup ");

const parsesAsCleanup = (line: string) => cleanupOfLine(line) !== null;

const isDirectiveLine = (line: string) => lineTemplate(line) !== undefined || isCleanupLine(line);

const prefixOf = (line: string) => {
  const at = line.indexOf("#");

  return at === -1 ? "" : line.slice(0, at);
};

const rewrite = (
  note: string | null,
  isSlot: (line: string) => boolean,
  lines: readonly string[],
): string | null => {
  const old = note === null || note === "" ? [] : note.split("\n");
  const slots = old.flatMap((line, index) => (isSlot(line) ? [index] : []));
  let result: string[];

  if (slots.length > 0) {
    const last = defined(slots.at(-1));
    result = old.flatMap((line, index) => {
      const slot = slots.indexOf(index);

      if (slot === -1) {
        return [line];
      }

      const own = slot < lines.length ? [prefixOf(line) + lines[slot]] : [];

      return index === last ? [...own, ...lines.slice(slots.length)] : own;
    });
  } else if (lines.length === 0) {
    result = old;
  } else {
    const anchor = old.findLastIndex(isDirectiveLine);

    if (anchor === -1) {
      while (old.length > 0 && defined(old.at(-1)).trim() === "") {
        old.pop();
      }

      result = old.length > 0 ? [...old, "", ...lines] : [...lines];
    } else {
      result = [...old.slice(0, anchor + 1), ...lines, ...old.slice(anchor + 1)];
    }
  }

  while (result.length > 0 && defined(result.at(-1)).trim() === "") {
    result.pop();
  }

  return result.length === 0 ? null : result.join("\n");
};

interface CategoryInfo {
  readonly id: string;
  readonly name: string;
  readonly isIncome: boolean;
  readonly note: string | null;
}

const bookCategories = (book: Book): CategoryInfo[] => {
  const notes = notesOf(book.db);

  return listCategories(book).flatMap((group) =>
    group.categories.map((category) => ({
      id: category.id,
      name: category.name,
      isIncome: category.isIncome,
      note: notes.get(category.id) ?? null,
    })),
  );
};

const sinkPools = (categories: readonly CategoryInfo[]) => {
  const pools = new Map<string, CategoryInfo[]>();

  for (const category of categories) {
    for (const row of cleanupOfNote(category.note)) {
      if (row.role === "sink" && row.groupId !== null) {
        pools.set(row.groupId, [...(pools.get(row.groupId) ?? []), category]);
      }
    }
  }

  return pools;
};

const leftoversOf = (
  category: CategoryInfo,
  categories: readonly CategoryInfo[],
): LeftoverRule[] => {
  const names = new Map<string, string>();
  const rows = cleanupOfNote(category.note, names);
  const sinks = sinkPools(categories);

  return rows.map((row): LeftoverRule => {
    const pool = row.groupId === null ? null : (names.get(row.groupId) ?? row.groupId);

    if (row.role === "source") {
      if (row.groupId === null || pool === null) {
        return { kind: "give-back" };
      }

      const takers = (sinks.get(row.groupId) ?? []).filter((each) => each.id !== category.id);
      const only = takers.length === 1 ? defined(takers[0]) : undefined;

      if (only !== undefined && groupKey(only.name) === row.groupId) {
        return { kind: "send", to: only.id };
      }

      return { kind: "pool-give", pool };
    }

    if (row.role === "sink") {
      return pool === null
        ? { kind: "receive", weight: row.weight }
        : { kind: "pool-receive", pool, weight: row.weight };
    }

    return { kind: "pool-cover", pool: pool ?? row.groupId };
  });
};

const weightSuffix = (weight: number) => (weight === 1 ? "" : ` ${weight}`);

const cleanupLine = (rule: LeftoverRule, nameOf: (id: string) => string): string => {
  switch (rule.kind) {
    case "give-back": {
      return "#cleanup source";
    }

    case "send": {
      return `#cleanup ${nameOf(rule.to).trim()} source`;
    }

    case "receive": {
      return `#cleanup sink${weightSuffix(rule.weight)}`;
    }

    case "pool-give": {
      return `#cleanup ${rule.pool.trim()} source`;
    }

    case "pool-receive": {
      return `#cleanup ${rule.pool.trim()} sink${weightSuffix(rule.weight)}`;
    }

    case "pool-cover": {
      return `#cleanup ${rule.pool.trim()}`;
    }

    default: {
      return rule satisfies never;
    }
  }
};

const checkPoolName = (pool: string) => {
  const name = pool.trim();

  if (name === "") {
    invalid("Give the pool a name.");
  }

  if (/[\r\n]/u.test(name)) {
    invalid("A pool's name must be one line.");
  }

  for (const line of [`#cleanup ${name} source`, `#cleanup ${name} sink`, `#cleanup ${name}`]) {
    const group = cleanupOfLine(line)?.group ?? null;

    if (group === null || groupKey(group) !== groupKey(name)) {
      invalid(`"${name}" cannot be a pool's name; pick another.`);
    }
  }
};

export interface CategoryTargets {
  readonly category: string;
  readonly name: string;
  readonly targets: Target[];
  readonly leftovers: LeftoverRule[];
  readonly sentences: string[];
  readonly lines: string[];
  readonly unreadable: { readonly line: string; readonly error: string }[];
}

const lookups = (categories: readonly CategoryInfo[]) => {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const incomes = categories.filter((category) => category.isIncome);

  return {
    nameOf: (id: string) => byId.get(id)?.name,
    incomeId: (name: string) =>
      incomes.find((category) => category.name.toLowerCase() === name.trim().toLowerCase())?.id,
    incomeSources: new Set<string>([
      ...SPECIAL_INCOME_SOURCES,
      ...incomes.flatMap((category) => [category.id, category.name.toLowerCase()]),
    ]),
  };
};

const readCategory = (
  book: Book,
  category: CategoryInfo,
  categories: readonly CategoryInfo[],
): CategoryTargets => {
  const { nameOf, incomeId } = lookups(categories);
  const templates = templatesOfNote(category.note);

  const targets = templates.flatMap((template) => {
    const target = fromTemplate(template, incomeId);

    return target === null ? [] : [target];
  });

  const leftovers = leftoversOf(category, categories);
  const settings = readSettings(book.db);

  const context = {
    money: (cents: number) =>
      formatAmount(cents, {
        numberFormat: settings.numberFormat,
        hideFraction: settings.hideFraction,
      }),
    categoryName: nameOf,
    self: category.name,
  };

  const noteLines = category.note?.split("\n") ?? [];

  return {
    category: category.id,
    name: category.name,
    targets,
    leftovers,
    sentences: [
      ...targets.map((target) => describeTarget(target, context)),
      ...leftovers.map((rule) => describeLeftover(rule, context)),
    ],
    lines: noteLines
      .filter((line) => isTemplateLine(line) || (isCleanupLine(line) && parsesAsCleanup(line)))
      .map((line) => line.trim()),
    unreadable: [
      ...templates.flatMap((template) =>
        template.type === "error" ? [{ line: template.line.trim(), error: template.error }] : [],
      ),
      ...noteLines
        .filter((line) => isCleanupLine(line) && !parsesAsCleanup(line))
        .map((line) => ({ line: line.trim(), error: "This #cleanup line does not parse" })),
    ],
  };
};

const findCategory = (categories: readonly CategoryInfo[], id: string): CategoryInfo =>
  categories.find((category) => category.id === id) ?? notFound("category", id);

export const getCategoryTargets = (book: Book, id: string): CategoryTargets => {
  const categories = bookCategories(book);

  return readCategory(book, findCategory(categories, id), categories);
};

export const listTargets = (book: Book): CategoryTargets[] => {
  const categories = bookCategories(book);

  return categories
    .map((category) => readCategory(book, category, categories))
    .filter((each) => each.targets.length + each.leftovers.length + each.unreadable.length > 0);
};

const scheduleStates = (book: Book) =>
  book.client
    .prepare("SELECT TRIM(name) AS name, completed FROM schedules WHERE name IS NOT NULL")
    .all()
    .map((row) => ({ name: String(row.name), completed: Boolean(row.completed) }));

const validate = (book: Book, targets: readonly Target[], categories: readonly CategoryInfo[]) => {
  const problems = targetProblems(targets, {
    schedules: scheduleStates(book),
    month: currentMonth(),
    incomeSources: lookups(categories).incomeSources,
  });

  return problems;
};

const Content = Schema.Struct({
  targets: Schema.optionalKey(Schema.Array(TargetSchema)),
  leftovers: Schema.optionalKey(Schema.Array(LeftoverSchema)),
});

const decodeContent = (content: string) => {
  let json: unknown;

  try {
    json = JSON.parse(content);
  } catch {
    return invalid("content is not JSON");
  }

  try {
    return Schema.decodeUnknownSync(Content, { onExcessProperty: "error" })(json);
  } catch (error) {
    return invalid(`content: ${error instanceof Error ? error.message : String(error)}`);
  }
};

const sendTargets = (leftovers: readonly LeftoverRule[]) =>
  leftovers.flatMap((rule) => (rule.kind === "send" ? [rule.to] : []));

const targetLines = (
  book: Book,
  targets: readonly Target[],
  categories: readonly CategoryInfo[],
): string[] => {
  const problems = validate(book, targets, categories);

  if (problems.length > 0) {
    invalid(problems.join("\n"));
  }

  const { nameOf } = lookups(categories);

  return targets.map((target) => {
    const line = targetLine(target, nameOf);
    const parsed = lineTemplate(line);

    if (parsed === undefined || parsed.type === "error") {
      invalid(`reeve cannot write this target as a note line: ${line}`);
    }

    return line;
  });
};

const checkLeftover = (
  rule: LeftoverRule,
  category: CategoryInfo,
  categories: readonly CategoryInfo[],
) => {
  if (rule.kind === "send") {
    const to = findCategory(categories, rule.to);

    if (to.id === category.id) {
      invalid("A category cannot send leftover money to itself.");
    }

    if (to.isIncome) {
      invalid("Leftover money can only go to an expense category.");
    }

    checkPoolName(to.name);
  } else if ("pool" in rule) {
    checkPoolName(rule.pool);
  }

  if ("weight" in rule && (!Number.isInteger(rule.weight) || rule.weight < 1)) {
    invalid("A share must be a whole number of at least 1.");
  }
};

const addPoolSinks = (book: Book, ids: readonly string[]) => {
  const categories = bookCategories(book);

  for (const id of ids) {
    const to = findCategory(categories, id);
    const key = groupKey(to.name);
    const takes = cleanupOfNote(to.note).some((row) => row.role === "sink" && row.groupId === key);

    if (!takes) {
      setNote(
        book.db,
        to.id,
        rewrite(to.note, () => false, [`#cleanup ${to.name.trim()} sink`]),
      );
    }
  }
};

const dropPoolSinks = (book: Book, ids: readonly string[]) => {
  const categories = bookCategories(book);

  for (const id of ids) {
    const to = categories.find((each) => each.id === id);

    if (to === undefined) {
      continue;
    }

    const key = groupKey(to.name);

    const stillSent = categories.some((each) =>
      cleanupOfNote(each.note).some((row) => row.role === "source" && row.groupId === key),
    );

    if (stillSent) {
      continue;
    }

    const isPoolSink = (line: string) => {
      const row = isCleanupLine(line) ? cleanupOfLine(line) : null;

      return row?.type === "sink" && row.group !== null && groupKey(row.group) === key;
    };

    setNote(book.db, to.id, rewrite(to.note, isPoolSink, []));
  }
};

export const setCategoryTargets = (
  book: Book,
  input: {
    readonly category: string;
    readonly targets?: readonly Target[];
    readonly leftovers?: readonly LeftoverRule[];
    readonly content?: string;
  },
): CategoryTargets => {
  const fromContent = input.content === undefined ? {} : decodeContent(input.content);
  const targets = input.targets ?? fromContent.targets;
  const leftovers = input.leftovers ?? fromContent.leftovers;
  const categories = bookCategories(book);
  const category = findCategory(categories, input.category);
  const { nameOf } = lookups(categories);
  let { note } = category;

  if (targets !== undefined) {
    note = rewrite(note, isTemplateLine, targetLines(book, targets, categories));
  }

  const before = leftoversOf(category, categories);

  if (leftovers !== undefined) {
    for (const rule of leftovers) {
      checkLeftover(rule, category, categories);
    }

    const lines = leftovers.map((rule) => cleanupLine(rule, (id) => nameOf(id) ?? id));
    note = rewrite(note, (line) => isCleanupLine(line) && parsesAsCleanup(line), lines);
  }

  setNote(book.db, category.id, note);

  if (leftovers !== undefined) {
    const sent = sendTargets(leftovers);
    addPoolSinks(book, sent);
    dropPoolSinks(
      book,
      sendTargets(before).filter((id) => !sent.includes(id)),
    );
  }

  return getCategoryTargets(book, category.id);
};

export interface TargetPreview {
  readonly month: string;
  readonly budgeted: number | null;
  readonly perTarget: (number | null)[];
  readonly goal: number | null;
  readonly problems: string[];
}

export const previewCategoryTargets = (
  book: Book,
  input: {
    readonly category: string;
    readonly month: string;
    readonly targets?: readonly Target[];
  },
): TargetPreview => {
  const categories = bookCategories(book);
  const info = findCategory(categories, input.category);
  const targets = input.targets ?? readCategory(book, info, categories).targets;
  const { month } = input;

  const none = (problems: string[]): TargetPreview => ({
    month,
    budgeted: null,
    perTarget: targets.map(() => null),
    goal: null,
    problems,
  });

  if (targets.length === 0) {
    return { ...none([]), budgeted: 0 };
  }

  const problems = validate(book, targets, categories);

  if (problems.length > 0) {
    return none(problems);
  }

  const { nameOf } = lookups(categories);
  const templates = targets.map((target) => toTemplate(target, nameOf));

  const category = defined(
    listCategories(book)
      .flatMap((group) => group.categories)
      .find((each) => each.id === info.id),
  );

  const { contexts, errors } = computeTemplates(
    bookEnv(book, month),
    month,
    true,
    new Map([[info.id, templates]]),
    [category],
  );

  const [context] = contexts;

  if (errors.length > 0 || context === undefined) {
    return none(errors.map((error) => error.replace(`${info.name}: `, "")));
  }

  const values = context.getValues();

  return {
    month,
    budgeted: values.budgeted,
    perTarget: templates.map((template) =>
      template.type === "goal" ? null : (values.perTemplateContribution.get(template) ?? 0),
    ),
    goal: values.goal,
    problems: [],
  };
};
