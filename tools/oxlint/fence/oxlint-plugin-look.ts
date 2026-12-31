// @effect-diagnostics nodeBuiltinImport:off -- This Oxlint plugin runs as Node tooling and resolves repository paths directly.
import path from "node:path";

import { definePlugin, defineRule } from "@oxlint/plugins";
import type { Context, ESTree } from "@oxlint/plugins";

type Report = (node: ESTree.Node, token: string) => void;

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const isAppSource = (filename: string) => {
  const relative = path.relative(repoRoot, path.resolve(filename)).split(path.sep).join("/");

  return /(?:^|\/)apps\/web\/src\/.+/u.test(relative) && !relative.endsWith(".test.ts");
};

const tokensOf = (text: string) => text.split(/\s+/u).filter((token) => token !== "");

const partsOf = (token: string) => {
  const parts = token.split(/:(?![^[(]*[\])])/u);

  return { utility: parts.at(-1) ?? "", variants: parts.slice(0, -1) };
};

const COLOR_LITERAL = /\[[^\]]*(?:#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch|oklab)a?\()/iu;

const PALETTE =
  /^(?:accent|bg|border|caret|decoration|divide|fill|from|outline|placeholder|ring|shadow|stroke|text|to|via)-(?:amber|blue|cyan|emerald|fuchsia|gray|green|indigo|lime|neutral|orange|pink|purple|red|rose|sky|slate|stone|teal|violet|yellow|zinc)-\d{2,3}(?:\/\d+)?$/u;

const DRAWN_SIZE = /^text-\[[\d.]+(?:px|rem)\]$/u;

const CORNER = /^rounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|4xl|\[.+\]))?$/u;

const SHARED_FILLS = new Set(["bg-accent", "bg-background", "bg-row-hover", "bg-transparent"]);

const isPointed = (variant: string) =>
  /^(?:active|hover|focus-visible|has-focus-visible)$/u.test(variant);

const isOwnFill = (token: string) => {
  const { utility, variants } = partsOf(token);

  return (
    variants.some(isPointed) &&
    (/^(?:border|brightness|shadow)-/u.test(utility) ||
      (utility.startsWith("bg-") && !SHARED_FILLS.has(utility)))
  );
};

const surfaceCorner = (tokens: readonly string[]) =>
  tokens.includes("border") ? tokens.find((token) => CORNER.test(token)) : undefined;

const roundedRow = (tokens: readonly string[]) =>
  tokens.includes("border-b") ? tokens.find((token) => CORNER.test(token)) : undefined;

const textOf = (node: ESTree.Node | undefined): string | null => {
  if (node?.type === "TemplateElement") {
    return node.value.raw;
  }

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- ESTree Literal also represents numbers and booleans, and only a string can hold classes.
  return node?.type === "Literal" && typeof node.value === "string" ? node.value : null;
};

const eachText = (
  context: Context,
  check: (node: ESTree.Node, tokens: readonly string[]) => void,
) =>
  isAppSource(context.filename)
    ? {
        Literal(node: ESTree.Node) {
          check(node, tokensOf(textOf(node) ?? ""));
        },
        TemplateElement(node: ESTree.Node) {
          check(node, tokensOf(textOf(node) ?? ""));
        },
      }
    : {};

const reporter =
  (context: Context, messageId: string): Report =>
  (node, token) => {
    context.report({ data: { token }, messageId, node });
  };

const eachToken = (context: Context, messageId: string, refuses: (token: string) => boolean) => {
  const report = reporter(context, messageId);

  return eachText(context, (node, tokens) => {
    const refused = tokens.find(refuses);

    if (refused !== undefined) {
      report(node, refused);
    }
  });
};

const tokenColors = defineRule({
  create: (context) =>
    eachToken(
      context,
      "color",
      (token) => COLOR_LITERAL.test(token) || PALETTE.test(partsOf(token).utility),
    ),
  meta: {
    docs: { description: "Color app classes through the theme's tokens." },
    messages: {
      color:
        "`{{token}}` names a color of its own. It stays the same in Day and Night and misses every change to the theme. Fix: use a token from `packages/ui/src/styles.css`, such as `bg-info` or `text-muted-foreground`.",
    },
    type: "problem",
  },
});

const typeScale = defineRule({
  create: (context) =>
    eachToken(context, "size", (token) => DRAWN_SIZE.test(partsOf(token).utility)),
  meta: {
    docs: { description: "Set type in the sizes the theme defines." },
    messages: {
      size: "`{{token}}` sets a size outside the type scale. Two pieces with the same job end up a pixel apart. Fix: use `text-2xs`, `text-xs`, `text-sm`, `text-md`, `text-base`, `text-lg` or `text-xl`.",
    },
    type: "problem",
  },
});

const sharedHover = defineRule({
  create: (context) => eachToken(context, "hover", isOwnFill),
  meta: {
    docs: { description: "Answer the pointer the same way everywhere." },
    messages: {
      hover:
        "`{{token}}` answers the pointer in a way of its own. A person learns what can be pressed from one hover. Fix: use `hover:bg-row-hover` on a row or a card, `hover:bg-accent` on a control, or `hover:underline` on a name.",
    },
    type: "problem",
  },
});

const drawsItsOwn = (tokens: readonly string[]) =>
  surfaceCorner(tokens) !== undefined || roundedRow(tokens) !== undefined;

const sharedSurfaces = defineRule({
  create(context) {
    const reportSurface = reporter(context, "surface");
    const reportRow = reporter(context, "row");
    const check = (node: ESTree.Node, tokens: readonly string[]) => {
      const corner = surfaceCorner(tokens);
      const row = roundedRow(tokens);

      if (corner !== undefined) {
        reportSurface(node, corner);
      }

      if (row !== undefined) {
        reportRow(node, row);
      }
    };

    return {
      ...eachText(context, check),
      CallExpression(node: ESTree.CallExpression) {
        if (
          !isAppSource(context.filename) ||
          node.callee.type !== "Identifier" ||
          node.callee.name !== "cn"
        ) {
          return;
        }

        const texts = node.arguments.map((argument) => tokensOf(textOf(argument) ?? ""));

        if (!texts.some(drawsItsOwn)) {
          check(node, texts.flat());
        }
      },
    };
  },
  meta: {
    docs: { description: "Draw every box and row from the kit." },
    messages: {
      row: "This row has a bottom border and `{{token}}`. The corners bend the hairline up at both ends, unlike every other list. Fix: drop the corners and keep `border-b last:border-b-0`.",
      surface:
        "This box draws its own border and `{{token}}`. Boxes drawn by hand drift apart in corners, fill and shadow. Fix: use `surfaceClass` from `@reeve/ui/surface`, or `cellClass` from `@reeve/ui/input` for a field in a table.",
    },
    type: "problem",
  },
});

const sharedButtons = defineRule({
  create: (context) => ({
    MemberExpression(node) {
      if (
        isAppSource(context.filename) &&
        !node.computed &&
        node.object.type === "Identifier" &&
        node.object.name === "h" &&
        node.property.type === "Identifier" &&
        node.property.name === "button"
      ) {
        context.report({ messageId: "button", node });
      }
    },
  }),
  meta: {
    docs: { description: "Draw every button from the kit." },
    messages: {
      button:
        "This draws a button by hand. It misses the kit's focus ring, hover and `type`, and looks unlike the others. Fix: use `Button` from `@reeve/ui/button`, or `Pressable` for a row, a name or a bare icon.",
    },
    type: "problem",
  },
});

export default definePlugin({
  meta: { name: "look" },
  rules: {
    "shared-buttons": sharedButtons,
    "shared-hover": sharedHover,
    "shared-surfaces": sharedSurfaces,
    "token-colors": tokenColors,
    "type-scale": typeScale,
  },
});
