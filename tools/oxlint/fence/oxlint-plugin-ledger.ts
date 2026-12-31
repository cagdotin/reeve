// @effect-diagnostics nodeBuiltinImport:off -- This Oxlint plugin runs as Node tooling and resolves repository paths directly.
import path from "node:path";

import { definePlugin, defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

import { POSTINGS_PATH, writesPostings } from "../../../scripts/postings-writes.ts";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const SCHEMA = "packages/engine/src/db/schema.ts";

const READS = new Set(["crossJoin", "from", "fullJoin", "innerJoin", "leftJoin", "rightJoin"]);

const isGuarded = (filename: string) => {
  const relative = path.relative(repoRoot, path.resolve(filename)).split(path.sep).join("/");

  return (
    /(?:^|\/)(?:apps|packages)\/[^/]+\/src\//u.test(relative) &&
    relative !== POSTINGS_PATH &&
    relative !== SCHEMA &&
    !relative.endsWith(".test.ts")
  );
};

const isSchema = (source: ESTree.StringLiteral | null) =>
  source !== null && /(?:^|\/)schema(?:\.ts)?$/u.test(source.value);

const nameOf = (node: ESTree.Node) => {
  if (node.type === "Identifier") {
    return node.name;
  }
  return node.type === "Literal" ? node.value : undefined;
};

const writesByName = (text: string) =>
  /\b(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+(?:main\s*\.\s*)?["`[]?$/u.test(
    text,
  );

const readsNext = (text: string) =>
  /\b(?:from|join)\s+$/iu.test(text) && !/\bdelete\s+from\s+$/iu.test(text);

const isRead = (node: ESTree.Node) => {
  const { parent } = node;

  if (parent?.type === "MemberExpression") {
    return parent.object === node;
  }

  if (parent?.type === "TemplateLiteral") {
    const index = parent.expressions.findIndex(({ start }) => start === node.start);

    return (
      readsNext(parent.quasis[index]?.value.raw ?? "") ||
      parent.quasis[index + 1]?.value.raw.startsWith(".") === true
    );
  }

  return (
    parent?.type === "CallExpression" &&
    parent.arguments[0] === node &&
    parent.callee.type === "MemberExpression" &&
    !parent.callee.computed &&
    READS.has(String(nameOf(parent.callee.property)))
  );
};

const onePostingsPath = defineRule({
  create(context) {
    if (!isGuarded(context.filename)) {
      return {};
    }

    const schemas = new Set<string>();
    const isTables = (node: ESTree.Node | null | undefined) =>
      node?.type === "Identifier" && schemas.has(node.name);
    const report = (node: ESTree.Node, messageId: "sql" | "table" | "unnamed") => {
      context.report({ messageId, node });
    };

    return {
      ExportAllDeclaration(node) {
        if (isSchema(node.source)) {
          report(node, "table");
        }
      },
      ExportNamedDeclaration(node) {
        if (
          isSchema(node.source) &&
          node.specifiers.some((each) => nameOf(each.local) === "postings")
        ) {
          report(node, "table");
        }
      },
      Identifier(node) {
        if (!isTables(node)) {
          return;
        }
        const { parent } = node;

        if (
          parent.type === "ImportNamespaceSpecifier" ||
          parent.type === "TSQualifiedName" ||
          (parent.type === "MemberExpression" && (parent.object === node || !parent.computed)) ||
          (parent.type === "Property" && parent.key === node && !parent.shorthand)
        ) {
          return;
        }
        report(node, "table");
      },
      ImportDeclaration(node) {
        if (!isSchema(node.source)) {
          return;
        }
        for (const each of node.specifiers) {
          if (each.type === "ImportNamespaceSpecifier") {
            schemas.add(each.local.name);
          } else if (each.type === "ImportSpecifier" && nameOf(each.imported) === "postings") {
            report(each, "table");
          }
        }
      },
      Literal(node) {
        if (writesPostings(String(node.value))) {
          report(node, "sql");
        }
      },
      MemberExpression(node) {
        if (!isTables(node.object)) {
          return;
        }
        const name = nameOf(node.property);
        const isUnknown = node.computed && node.property.type !== "Literal";

        if (isUnknown || (name === "postings" && !isRead(node))) {
          report(node, "table");
        }
      },
      TemplateLiteral(node) {
        if (writesPostings(node.quasis.map((quasi) => quasi.value.raw).join("?"))) {
          report(node, "sql");
        }
        for (const [index, expression] of node.expressions.entries()) {
          const isKnown = expression.type === "MemberExpression" && isTables(expression.object);

          if (!isKnown && writesByName(node.quasis[index]?.value.raw ?? "")) {
            report(expression, "unnamed");
          }
        }
      },
    };
  },
  meta: {
    docs: { description: "Write postings only in the module that checks their balance." },
    messages: {
      sql: "This SQL writes `postings`. It goes past the check that a transaction sums to zero. Fix: call a function of `packages/engine/src/ledger/postings.ts`.",
      table:
        "This hands the `postings` table to something other than a read. Every write of postings goes through one module, which checks that a transaction sums to zero. Fix: call a function of `packages/engine/src/ledger/postings.ts`, or read with `from(t.postings)`.",
      unnamed:
        "This SQL writes a table it does not name. The table may be `postings`, and then nothing checks that a transaction sums to zero. Fix: name the table, or call a function of `packages/engine/src/ledger/postings.ts`.",
    },
    type: "problem",
  },
});

export default definePlugin({
  meta: { name: "ledger" },
  rules: { "one-postings-path": onePostingsPath },
});
