# Code

How code is written here, whatever the package.

## The code is the documentation

Write no prose comments in code. Say it in a name, a named type or schema, a smaller function, a structure that
makes the invalid case impossible, a test, a commit message, or a file in `docs/`. Agents copy comments, and a
comment that explains a workaround spreads the workaround.

- Two kinds of comment are allowed:
  - A tool directive, with its reason inline after `--`:
    `// oxlint-disable-next-line <rule> -- <reason>`, `// @effect-diagnostics-next-line <rule>:off -- <reason>`,
    `// @ts-expect-error -- <reason>`.
  - A one-line `SAFETY:` comment above a type assertion, naming the invariant that makes the assertion safe.
- Plain JS files may keep JSDoc blocks made only of type tags (`@param {string} command`), because
  that is their type syntax.
- In a test, the assertion message documents the step.
- `oxlint --fix` deletes prose comments. Before running it, move anything a comment knows into a name, a test,
  the commit or `docs/`.

Enforced by: `no-comments/no-comments`, `no-comments/directive-reason`,
`anti-slop/require-safety-comment-for-type-assertion` (`oxlint.config.ts`), `pnpm lint`

## Node runs the TypeScript sources

Imports name their `.ts` extension and syntax stays erasable: no enums, namespaces or parameter properties. Node
runs the sources directly, and there is no build step outside the bundles.

Enforced by: `tsconfig.json` (`erasableSyntaxOnly`, `allowImportingTsExtensions`), `pnpm typecheck`

## Screens are Effect UI, drawn with `packages/ui`

Follow the `effect-ui-components` skill in `.agents/skills/`. The app imports controls from `@reeve/ui`, never
`effect/ui/kit` itself, so every control looks the same. A new control is a wrapper in `packages/ui`.

- Controls are one height, an input's. Use the `icon-xs` size for an icon in a table row or chip.
- A `Button` sizes its own icon: do not size the icon inside it.
- Give a component in a list a `key` made from the row's id. A component's key has to be unique in the
  component that draws it, whatever elements lie between; two that share one share their state. The
  end-to-end tests run a development build, which refuses to draw a repeated key.
- Pick elements in end-to-end tests by role and accessible name; give a control without one an
  `aria-label` in its component.

Enforced by: `oxlint.config.ts` (`apps/web/src/**` may not import `effect/ui/kit`), `pnpm test:e2e`
