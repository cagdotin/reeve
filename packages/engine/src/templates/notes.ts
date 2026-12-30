import { parseCleanup, parseTemplate } from "./grammar.ts";
import type { CleanupLine } from "./grammar.ts";
import type {
  ByTemplate,
  CleanupTemplate,
  Limit,
  RefillTemplate,
  SpendTemplate,
  Template,
} from "./types.ts";

export const TEMPLATE_PREFIX = "#template";

export const GOAL_PREFIX = "#goal";

const CLEANUP_PREFIX = "#cleanup";

const checkAdjustment = (template: Template) => {
  if (
    (template.type === "average" || template.type === "schedule") &&
    template.adjustment !== undefined &&
    template.adjustmentType === "percent" &&
    (template.adjustment <= -100 || template.adjustment > 1000)
  ) {
    throw new Error(
      `Invalid adjustment percentage (${template.adjustment}%). Must be between -100% and 1000%`,
    );
  }
};

export const templatesOfNote = (note: string | null): Template[] => {
  if (note === null || note === "") {
    return [];
  }

  const templates: Template[] = [];
  let descriptionLines: string[] = [];

  for (const line of note.split("\n")) {
    const trimmed = line.slice(Math.max(0, line.indexOf("#"))).trim();

    if (!trimmed.startsWith(TEMPLATE_PREFIX) && !trimmed.startsWith(GOAL_PREFIX)) {
      if (line.trim() === "" || trimmed.startsWith(CLEANUP_PREFIX)) {
        descriptionLines = [];
      } else {
        descriptionLines.push(line.trimEnd());
      }

      continue;
    }

    const description = descriptionLines.length > 0 ? descriptionLines.join("\n") : undefined;
    descriptionLines = [];
    let template: Template;

    try {
      template = parseTemplate(trimmed);
      checkAdjustment(template);
    } catch (error) {
      template = {
        type: "error",
        directive: "error",
        line,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    templates.push(description === undefined ? template : { ...template, description });
  }

  return templates;
};

export const templateErrors = (
  categoryName: string,
  templates: readonly Template[],
  scheduleNames: readonly (string | null)[],
): string[] =>
  templates.flatMap((template) => {
    if (template.type === "error") {
      return template.error.includes("adjustment")
        ? [`${categoryName}: ${template.line}\nError: ${template.error}`]
        : [`${categoryName}: ${template.line}`];
    }

    if (
      template.type === "schedule" &&
      template.name !== undefined &&
      template.name !== "" &&
      !scheduleNames.includes(template.name)
    ) {
      return [`${categoryName}: Schedule "${template.name}" does not exist`];
    }

    return [];
  });

const prefixFromPriority = (priority: number | null | undefined) =>
  priority === null || priority === undefined || priority === 0
    ? TEMPLATE_PREFIX
    : `${TEMPLATE_PREFIX}-${priority}`;

const limitPeriod = ({ period, start }: Pick<Limit, "period" | "start">) => {
  if (period === "weekly") {
    return ` per week starting ${start}`;
  }

  return period === "daily" ? " per day" : "";
};

const limitToString = (limit: Pick<Limit, "amount" | "hold" | "period" | "start">) =>
  `up to ${limit.amount}${limitPeriod(limit)}${limit.hold === true ? " hold" : ""}`;

const limited = (line: string, limit: Limit | null | undefined) =>
  limit === null || limit === undefined ? line : `${line} ${limitToString(limit)}`;

const repeatToString = (annual: boolean, repeat = 0) => {
  const unit = annual ? "year" : "month";

  return repeat === 0 || repeat === 1 ? unit : `${repeat} ${unit}s`;
};

const trimTrailingZeros = (n: number) => {
  const s = n.toString();

  if (!s.includes(".")) {
    return s;
  }

  return s.replace(/\.0+$/u, "").replace(/(?<kept>\.[0-9]*[1-9])0+$/u, "$<kept>");
};

const adjustmentToString = (adjustment: number | undefined, type: string | undefined) => {
  if (adjustment === undefined) {
    return "";
  }

  const op = adjustment >= 0 ? "increase" : "decrease";

  return ` [${op} ${Math.abs(adjustment)}${type === "percent" ? "%" : ""}]`;
};

const datedLine = (prefix: string, template: ByTemplate | SpendTemplate) => {
  const { amount, month, annual, repeat } = template;

  const spend =
    template.type === "spend" && template.from !== "" ? ` spend from ${template.from}` : "";

  const every = annual === undefined ? "" : ` repeat every ${repeatToString(annual, repeat)}`;

  return `${prefix} ${amount} by ${month}${spend}${every}`;
};

const templateToLine = (template: Template, refill: RefillTemplate | undefined): string | null => {
  if (template.type === "error" || template.type === "refill") {
    return null;
  }

  if (template.type === "goal") {
    return `${GOAL_PREFIX} ${template.amount}`;
  }

  const prefix = prefixFromPriority(template.priority);

  switch (template.type) {
    case "simple": {
      const monthly = template.monthly ?? null;

      return limited(monthly === null ? prefix : `${prefix} ${monthly}`, template.limit).trim();
    }

    case "schedule": {
      return `${prefix} schedule${template.full === true ? " full" : ""} ${template.name}${adjustmentToString(template.adjustment, template.adjustmentType)}`;
    }

    case "percentage": {
      return `${prefix} ${trimTrailingZeros(template.percent)}% of ${template.previous ? "previous " : ""}${template.category}`.trim();
    }

    case "periodic": {
      const { amount, period, starting, limit } = template;

      return limited(
        `${prefix} ${amount} repeat every ${period.amount} ${period.period}s starting ${starting}`,
        limit,
      );
    }

    case "by":
    case "spend": {
      return datedLine(prefix, template);
    }

    case "remainder": {
      const weight = template.weight === 1 ? "" : ` ${template.weight}`;

      return limited(`${prefix} remainder${weight}`, template.limit);
    }

    case "average": {
      return `${prefix} average ${template.numMonths} months${adjustmentToString(template.adjustment, template.adjustmentType)}`;
    }

    case "copy": {
      return `${prefix} copy from ${template.lookBack} months ago`;
    }

    case "limit": {
      return refill === undefined
        ? `${prefix} 0 ${limitToString(template)}`
        : `${prefixFromPriority(refill.priority)} ${limitToString(template)}`;
    }

    default: {
      return template satisfies never;
    }
  }
};

export const unparse = (templates: readonly Template[]): string => {
  const refill = templates.find(
    (template): template is RefillTemplate => template.type === "refill",
  );

  return templates
    .filter((template) => template.type !== "refill")
    .flatMap((template) => {
      const line = templateToLine(template, refill);

      if (line === null) {
        return [];
      }

      const description = (template.description ?? "")
        .split("\n")
        .map((descriptionLine) => descriptionLine.trimEnd())
        .filter((descriptionLine) => descriptionLine !== "");

      return [...description, line];
    })
    .join("\n");
};

export const cleanupOfLine = (line: string): CleanupLine | null => {
  try {
    return parseCleanup(line.trim());
  } catch {
    return null;
  }
};

export const cleanupOfNote = (
  note: string | null,
  names?: Map<string, string>,
): CleanupTemplate[] => {
  if (note === null || note === "") {
    return [];
  }

  const rows: CleanupTemplate[] = [];

  for (const line of note.split("\n")) {
    const trimmed = line.trim();

    if (!trimmed.toLowerCase().startsWith(`${CLEANUP_PREFIX} `)) {
      continue;
    }

    const raw = cleanupOfLine(trimmed);

    if (raw === null) {
      continue;
    }

    const groupId = raw.group === null ? null : groupKey(raw.group);

    if (raw.group !== null && groupId !== null && names?.has(groupId) !== true) {
      names?.set(groupId, raw.group.trim());
    }

    if (raw.type === "source") {
      rows.push({ role: "source", groupId });
    } else if (raw.type === "sink") {
      rows.push({ role: "sink", groupId, weight: raw.weight ?? 1 });
    } else if (groupId !== null && groupId !== "") {
      rows.push({ role: "overspend", groupId });
    }
  }

  return rows;
};

export const groupKey = (name: string): string => name.trim().toLowerCase();
