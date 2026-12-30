# Fence

The fence is the compiler checks, lint rules, tests and hooks that reject prohibited code and
shortcuts. Cheating is uncomfortable: the repo stops a bad shortcut instead of asking for
discipline. When a check and a paragraph disagree, follow the check and fix the paragraph.

## What runs

- `pnpm typecheck`: `tsc` (patched by `effect-tsgo patch` in `prepare`, so `tsc` and the editor
  report Effect diagnostics) and `effect-tsgo diagnostics --strict`, where warnings fail. The
  `@effect/language-service` block in `tsconfig.json` sets every Effect diagnostic's severity and
  `effectFn: ["inferred-span", "untraced"]`, so a plain function returning `Effect.gen` fails: wrap
  it in `Effect.fn("Owner.operation")`, or `Effect.fnUntraced` where a span adds nothing.
- `pnpm lint`: type-aware Oxlint from `oxlint.config.ts`: Ultracite's core rules, the vendored
  `anti-slop` and `landmines` plugins in `tools/oxlint/`, and the plugins in `tools/oxlint/fence/`
  (`no-comments`, `effect-tests`, `rat-stack-patterns`, `rat-stack-boundaries`), next to the
  import boundaries and React rules.
- `pnpm check:landmines`: budgeted test sleeps, timeouts, doubles and polls against
  `tools/oxlint/landmines/baseline.json`; every budget entry needs a reason.
- `pnpm test:fence`: fixture tests that run real Oxlint and the strict Effect checker against
  planted bugs (`tools/oxlint/test/`), including the canary.
- `pnpm debt`: the debt ledger, a count of `oxlint-disable*`, `@effect-diagnostics*` and `@ts-*`
  directives by kind, naming any without a reason.
- `lefthook.yml` pre-commit: after the staged-file jobs, `scripts/precommit.ts` checks out the Git
  index into a disposable directory and runs `pnpm check:push` there, so unstaged files cannot fix
  or break the result.
- `scripts/vcs-command-policy.js` blocks every hook bypass (`--no-verify`, `git commit -n`,
  `LEFTHOOK=0`, `core.hooksPath`, writes under `.git/hooks`, ...). Claude Code
  (`.claude/settings.json`) and Cursor (`.cursor/hooks.json`) call it through
  `scripts/hooks/block-git-no-verify.mjs`.

## The standard

- If a hook fails, fix the failure. Never pass `--no-verify` or bypass a hook another way.
- No prose comments in code. A tool directive carries its reason after `--`
  (`// oxlint-disable-next-line <rule> -- <reason>`,
  `// @effect-diagnostics-next-line <rule>:off -- <reason>`); a type assertion carries a one-line
  `// SAFETY: <invariant>` above it.
- Every override names its rule and a reason. Prefer fewer; adding one needs a one-line reason in
  the change.
- Add a lint rule before cleaning up a bad pattern, and ship a new rule with a test that runs real
  Oxlint against fixtures.
- The fence proves it still catches: the canary (`tools/oxlint/test/effect-fence-canary.test.ts`)
  plants each Effect bug and fails if the strict checker stops naming it.
- Fence messages read `<what>. <why>. Fix: <step>`, and the step names a command, file or
  replacement in a code span (`tools/oxlint/test/fence-messages.test.ts`).
- Errors are part of the interface: name the failure, keep its source context, say how to fix it.
- No tautological or change-detector tests. Fix proof is not a permanent test; prefer property and
  model tests, and plant a bug before trusting a new property.
- Dependencies stay at exact pins; `pnpm lockfile:check` keeps the lockfile frozen.
- Loosening `oxlint.config.ts`, the diagnostics map in `tsconfig.json`, `lefthook.yml` or
  `scripts/vcs-command-policy.js` needs the owner's sign-off. Tightening needs none.

Enforced by: `pnpm check:push` (`lockfile:check`, `format:check`, `lint`, `typecheck`,
`check:rules`, `check:landmines`, `test:fence`, `test`) and the hooks above.
