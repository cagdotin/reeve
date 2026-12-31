import type { templates } from "@reeve/contract/catalog";
import { notFound } from "../book.ts";
import type { DomainHandlers } from "../handler.ts";
import { listCategories } from "../ledger/categories.ts";
import { categoryRow } from "../ledger/account-row.ts";
import { applyTemplates, checkTemplates, cleanupTemplates } from "./apply.ts";
import {
  getCategoryTargets,
  listTargets,
  previewCategoryTargets,
  setCategoryTargets,
} from "./targets.ts";

export const templateHandlers = {
  list_targets: listTargets,
  get_category_targets: (book, input) => getCategoryTargets(book, input.category),
  set_category_targets: setCategoryTargets,
  preview_category_targets: previewCategoryTargets,
  apply_templates: (book, input) => applyTemplates(book, { month: input.month, force: false }),
  overwrite_templates: (book, input) => applyTemplates(book, { month: input.month, force: true }),
  apply_category_templates: (book, input) =>
    applyTemplates(book, {
      month: input.month,
      force: true,
      categories: [categoryRow(book.db, input.category).id],
    }),
  apply_group_templates: (book, input) => {
    const group =
      listCategories(book).find((row) => row.id === input.group) ??
      notFound("category group", input.group);
    return applyTemplates(book, {
      month: input.month,
      force: true,
      categories: group.categories.map((category) => category.id),
    });
  },
  cleanup_templates: cleanupTemplates,
  check_templates: (book) => {
    const problems = checkTemplates(book);
    return { ok: problems.length === 0, problems };
  },
} satisfies DomainHandlers<typeof templates>;
