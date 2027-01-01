import { Schema } from "effect";
import type { Plugin } from "vite";

const TREE = `${import.meta.dirname}/../src/pi/tree-document.ts`;

interface Change {
  readonly from: string;
  readonly to: string;
  readonly times: number;
}

const inTree = (times: number): Change => ({
  from: "node.ownerDocument",
  to: "treeDocument(node)",
  times,
});

const CHANGES: ReadonlyMap<string, readonly Change[]> = new Map([
  ["Menu.js", [inTree(1)]],
  ["internal/combobox.js", [inTree(3)]],
  ["internal/presence.js", [inTree(1)]],
  ["internal/viewport.js", [inTree(1)]],
  [
    "Positioning.js",
    [
      {
        from: "const viewport = viewportOf();",
        to: "const viewport = intersect(viewportOf(), pageOf(node).getBoundingClientRect());",
        times: 1,
      },
    ],
  ],
  [
    "internal/modal.js",
    [
      { from: "inside.ownerDocument.body", to: "pageOf(inside)", times: 1 },
      {
        from: "return at !== body && isElement(at);",
        to: "return at !== body && isElement(at) && within(body, target);",
        times: 1,
      },
      {
        from: "export const lockScroll = document => {",
        to: "export const lockScroll = document => {\n  if (document !== null) return () => {};",
        times: 1,
      },
    ],
  ],
  [
    "internal/blocker.js",
    [
      {
        from: "position:fixed;inset:0;",
        to: "position:fixed;inset:var(--window-top) var(--window-right) var(--window-bottom) var(--window-left);",
        times: 1,
      },
      {
        from: 'x + "px " + y + "px"',
        to: '"calc(" + x + "px - var(--window-left)) calc(" + y + "px - var(--window-top))"',
        times: 1,
      },
    ],
  ],
  [
    "internal/dom.js",
    [
      {
        from: "if (first.nodeType === 9) {",
        to: 'if (first.nodeType === 9 || type === "keydown") {',
        times: 1,
      },
    ],
  ],
  [
    "internal/layers.js",
    [
      {
        from: 'stack.document.addEventListener("keydown"',
        to: 'layer.node.getRootNode().addEventListener("keydown"',
        times: 1,
      },
    ],
  ],
]);

export class KitChanged extends Schema.TaggedError<KitChanged, { readonly brand: unique symbol }>()(
  "KitChanged",
  { file: Schema.String, from: Schema.String, found: Schema.Finite },
) {
  override get message() {
    return `Effect's kit file ${this.file} holds \`${this.from}\` ${this.found} times, which the Pi build did not expect. Fix: read the new version and correct CHANGES in apps/web/pi/kit-in-shadow.ts.`;
  }
}

const HELPERS = `import { pageOf, treeDocument } from ${JSON.stringify(TREE)};\n`;

export const changeKit = (file: string, code: string) => {
  let next = code;
  for (const { from, times, to } of CHANGES.get(file) ?? []) {
    const found = next.split(from).length - 1;
    if (found !== times) {
      throw new KitChanged({ file, from, found });
    }
    next = next.replaceAll(from, to);
  }
  return next === code ? null : `${HELPERS}${next}`;
};

const KIT = "/effect/dist/ui/kit/";

export const kitInShadow = (): Plugin => {
  const changed = new Set<string>();
  return {
    name: "reeve-kit-in-shadow",
    enforce: "pre",
    transform: {
      filter: { id: /\/effect\/dist\/ui\/kit\//u },
      handler: (code, id) => {
        const file = id.slice(id.indexOf(KIT) + KIT.length);
        const next = changeKit(file, code);
        if (next === null) {
          return null;
        }
        changed.add(file);
        return { code: next, map: null };
      },
    },
    buildEnd(error) {
      const missed = [...CHANGES.keys()].find((file) => !changed.has(file));
      if (error === undefined && missed !== undefined) {
        throw new KitChanged({ file: missed, from: "", found: 0 });
      }
    },
  };
};
