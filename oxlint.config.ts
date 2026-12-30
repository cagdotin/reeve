import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";

const reactFolders = ["apps/web/**", "packages/ui/**", "apps/landing/src/**", "apps/landing/*.ts"];

export default defineConfig({
  extends: [core],
  categories: {
    correctness: "error",
  },
  plugins: [...(core.plugins ?? []), "react", "react-perf", "jsx-a11y"],
  env: {
    browser: true,
    node: true,
  },
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "dist/**",
    "coverage/**",
    "apps/web/src/routeTree.gen.ts",
    ".agents/skills/**",
    ".claude/**",
    "packages/engine/src/db/migrations.gen.ts",
    "**/release/**",
    "node_modules/**",
    "scripts/hooks/**",
    "tools/oxlint/anti-slop/**",
    "tools/oxlint/landmines/**",
    ...reactFolders,
  ],
  jsPlugins: [
    "./tools/oxlint/fence/oxlint-plugin-effect-tests.ts",
    "./tools/oxlint/fence/oxlint-plugin-no-comments.ts",
    {
      name: "rat-stack-boundaries",
      specifier: "./tools/oxlint/fence/oxlint-plugin-boundaries.ts",
    },
    {
      name: "rat-stack-patterns",
      specifier: "./tools/oxlint/fence/oxlint-plugin-patterns.ts",
    },
    { name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
    { name: "landmines", specifier: "./tools/oxlint/landmines/index.ts" },
    {
      name: "anti-slop-effect",
      specifier: "./tools/oxlint/anti-slop/effect/index.ts",
    },
  ],
  options: {
    typeAware: true,
  },
  overrides: [
    {
      files: ["packages/e2e/**"],
      rules: {
        "unicorn/prefer-dom-node-dataset": "off",
        "unicorn/prefer-dom-node-text-content": "off",
      },
    },
    {
      files: [
        "apps/landing/src/components/**",
        "apps/landing/src/lib/**",
        "apps/landing/src/hooks/**",
      ],
      rules: {
        "react/purity": "off",
        "react/refs": "off",
        "react/set-state-in-effect": "off",
        "react/immutability": "off",
        "no-unused-vars": "off",
        "jsx-a11y/prefer-tag-over-role": "off",
        "jsx-a11y/control-has-associated-label": "off",
      },
    },
    {
      files: ["packages/ui/src/components/**"],
      rules: {
        "jsx-a11y/prefer-tag-over-role": "off",
        "jsx-a11y/click-events-have-key-events": "off",
        "jsx-a11y/no-noninteractive-element-interactions": "off",
        "jsx-a11y/anchor-has-content": "off",
      },
    },
    {
      files: ["packages/contract/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["node:*", "@reeve/engine", "@reeve/engine/*"],
                message: "The contract runs in the browser too: no Node modules and no engine.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/ui/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@/**", "**/apps/**", "@reeve/*", "@reeve/*/**", "!@reeve/ui/**", "node:*"],
                message:
                  "@reeve/ui is the UI kit the app and the plugins' web halves share: it imports no reeve package and no app.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/ui-next/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["**/apps/**", "@reeve/*", "@reeve/*/**", "!@reeve/ui-next/**", "node:*"],
                message:
                  "@reeve/ui-next is the UI kit: it imports `effect` and icon data, no reeve package and no app.",
              },
              {
                group: ["react", "react-dom", "react/*", "lucide-react", "@base-ui/*"],
                message: "The Effect UI kit has no React: wrap a part of `effect/ui/kit` instead.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["apps/web-next/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@reeve/engine",
                  "@reeve/engine/*",
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "node:*",
                ],
                message:
                  "The browser bundle may not hold engine code: talk to the server through ReeveClient.",
              },
              {
                group: [
                  "react",
                  "react-dom",
                  "react/*",
                  "lucide-react",
                  "@reeve/ui",
                  "@reeve/ui/*",
                ],
                message: "The Effect UI app has no React: use @reeve/ui-next.",
              },
              {
                group: ["effect/ui/kit", "effect/ui/kit/*"],
                message:
                  "The app draws the kit through @reeve/ui-next, so every control looks the same: add or extend a wrapper there.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["apps/web-next/src/**", "packages/ui-next/**"],
      rules: {
        "rat-stack-patterns/effect-ui-view-boundaries": "error",
        "unicorn/filename-case": ["error", { cases: { kebabCase: true, pascalCase: true } }],
      },
    },
    {
      files: ["apps/web/src/**", "apps/desktop/src/preload.ts"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@reeve/engine",
                  "@reeve/engine/*",
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "node:*",
                ],
                message:
                  "The browser bundle may not hold engine code: talk to the server through @reeve/contract/client.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["apps/web/src/routes/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["react-dom"],
                message:
                  "A route gives its title and actions to Page, which portals them: no portals in a route.",
              },
              {
                group: ["@reeve/ui/components/spinner"],
                message: "A page waits through Page's query or QueryBody, which show the spinner.",
              },
              {
                group: ["@reeve/ui/components/scroll-area"],
                message:
                  "A page has one scroller, the frame's. A table wider than the page scrolls sideways in ScrollArea, inside its own component.",
              },
              {
                group: [
                  "@reeve/engine",
                  "@reeve/engine/*",
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "node:*",
                ],
                message:
                  "The browser bundle may not hold engine code: talk to the server through @reeve/contract/client.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["apps/web/src/**/*.test.ts", "apps/web/src/**/*.test.tsx"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@reeve/engine", "@reeve/engine/*"],
                message:
                  "The browser bundle may not hold engine code: talk to the server through @reeve/contract/client.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/engine/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@reeve/server", "@reeve/mcp", "@reeve/cli", "@reeve/client"],
                message:
                  "Packages depend in one direction: contract <- engine <- mcp <- server <- cli.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/mcp/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@reeve/server",
                  "@reeve/server/*",
                  "@reeve/cli",
                  "@reeve/cli/*",
                  "@reeve/client",
                  "@reeve/client/*",
                ],
                message:
                  "Packages depend in one direction: contract <- engine <- mcp <- server <- cli, and client on engine.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/server/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@reeve/cli", "@reeve/cli/*", "@reeve/client", "@reeve/client/*"],
                message:
                  "Packages depend in one direction: contract <- engine <- mcp <- server <- cli, and client on engine.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/client/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@reeve/mcp",
                  "@reeve/mcp/*",
                  "@reeve/server",
                  "@reeve/server/*",
                  "@reeve/cli",
                  "@reeve/cli/*",
                ],
                message:
                  "Packages depend in one direction: contract <- engine <- mcp <- server <- cli, and client on engine.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["apps/landing/src/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@reeve/engine",
                  "@reeve/engine/*",
                  "drizzle-orm",
                  "drizzle-orm/*",
                  "node:*",
                ],
                message:
                  "The browser bundle may not hold engine code: talk to the server through @reeve/contract/client.",
              },
            ],
          },
        ],
      },
    },
    {
      files: [
        "**/*.{test,spec,test-d,spec-d}.{ts,tsx,js,jsx,mts,cts,mjs,cjs}",
        "**/__tests__/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}",
      ],
      rules: {
        "promise/prefer-await-to-then": "off",
      },
    },
    {
      files: [
        "**/*.{test,spec,test-d,spec-d}.{mts,cts,mjs,cjs}",
        "**/__tests__/**/*.{mts,cts,mjs,cjs}",
      ],
      rules: {
        "no-empty-function": "error",
        "promise/prefer-await-to-then": "error",
      },
    },
    {
      files: [
        "apps/web/src/**",
        "apps/web-next/src/**",
        "apps/landing/src/**",
        "packages/ui/src/**",
        "packages/ui-next/src/**",
        "apps/desktop/src/preload.ts",
      ],
      rules: {
        "rat-stack-boundaries/no-browser-server-imports": "error",
      },
    },
    {
      files: [
        "apps/web/src/components/**",
        "apps/web/src/routes/**",
        "apps/web-next/src/**/components/**",
      ],
      rules: {
        "rat-stack-boundaries/no-feature-transport": "error",
      },
    },
  ],
  rules: {
    "react/react-in-jsx-scope": "off",
    "react-hooks/exhaustive-deps": "off",
    "jsx-a11y/no-autofocus": "off",
    "import/no-unassigned-import": "off",
    "typescript/no-base-to-string": "off",
    "typescript/restrict-template-expressions": "off",
    "typescript/no-floating-promises": "error",
    "anti-slop-effect/no-manual-effect-error-tag": "error",
    "anti-slop-effect/no-manual-tag-comparison": "error",
    "anti-slop-effect/no-manual-tagged-construction": "error",
    "anti-slop-effect/no-service-constructor-imports": "error",
    "anti-slop-effect/prefer-effect-match": "error",
    "anti-slop-effect/no-manual-tagged-type": "error",
    "anti-slop-effect/prefer-tagged-error-handling": "error",
    "anti-slop-effect/require-operation-span": "error",
    "anti-slop-effect/require-cause-when-narrowing": "error",
    "anti-slop/max-ternary-depth": "error",
    "anti-slop/no-array-filter-map": "error",
    "anti-slop/no-chained-type-assertions": "error",
    "anti-slop/no-conditional-empty-object-spread": "error",
    "anti-slop/no-known-value-widening": "error",
    "anti-slop/no-module-mocking": "error",
    "anti-slop/no-object-parameters": "error",
    "anti-slop/no-reduce-accumulator-copy": "error",
    "anti-slop/no-reflect-apply": "error",
    "anti-slop/no-reflect-get": "error",
    "anti-slop/no-runtime-typeof": "error",
    "anti-slop/no-shape-in-symbol-names": "error",
    "anti-slop/no-unknown-parameters": "error",
    "anti-slop/no-unknown-returns": "error",
    "anti-slop/no-unknown-type-aliases": "error",
    "anti-slop/no-unsafe-dictionary-type": "error",
    "anti-slop/no-widen-then-assert": "error",
    "anti-slop/require-readable-spacing": "error",
    "anti-slop/require-safety-comment-for-type-assertion": "error",
    "effect-tests/no-manual-effect-runtime-in-tests": "error",
    "jsdoc/require-param-description": "off",
    "jsdoc/require-returns-description": "off",
    "landmines/no-fixed-sleep": "warn",
    "landmines/no-flake-masking": "warn",
    "landmines/no-flake-masking-timeout": ["warn", { check: "timeout" }],
    "landmines/no-test-doubles": "warn",
    "landmines/no-unsignaled-poll": "warn",
    "no-comments/directive-reason": "error",
    "no-comments/no-comments": "error",
    "oxc/no-accumulating-spread": "error",
    "promise/prefer-await-to-then": "error",
    "rat-stack-boundaries/no-browser-globals-on-server": "error",
    "rat-stack-boundaries/no-cross-layer-imports": "error",
    "rat-stack-boundaries/no-hand-rolled-surface": "error",
    "rat-stack-patterns/acquire-release-constructs-in-acquire-body": "error",
    "rat-stack-patterns/contract-binding-matches-name": "error",
    "rat-stack-patterns/effect-try-needs-catch": "error",
    "rat-stack-patterns/hoist-schema-compile": "warn",
    "rat-stack-patterns/no-hand-rolled-hex": "error",
    "rat-stack-patterns/no-module-level-mutable-state": "error",
    "rat-stack-patterns/no-shared-pending-cache": "error",
    "rat-stack-patterns/no-sleep-in-loop": "error",
    "rat-stack-patterns/shared-waiters": "error",
    "rat-stack-patterns/tagged-error-no-message-only": "error",
    "typescript/promise-function-async": "off",
    "unicorn/no-useless-undefined": ["error", { checkArguments: true }],
    "unicorn/throw-new-error": "off",
  },
});
