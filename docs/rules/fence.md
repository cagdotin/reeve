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
  (`no-comments`, `effect-tests`, `rat-stack-patterns`, `rat-stack-boundaries`, `look`, which keeps
  the app on the kit's pieces, and `ledger`, which keeps writes of postings in one module), next to the import boundaries.
- `pnpm check:rules` (`scripts/check-rules.ts`): what lint cannot see, one line per rule. "React stays
  out" fails on a manifest or the lockfile naming React, an import of React or of a library that needs
  it, and a `.tsx` or `.jsx` file (`scripts/react-stays-out.ts`).
- `pnpm check:landmines`: budgeted test sleeps, timeouts, doubles and polls against
  `tools/oxlint/landmines/baseline.json`; every budget entry needs a reason.
- `pnpm test:fence`: fixture tests that run real Oxlint and the strict Effect checker against
  planted bugs (`tools/oxlint/test/`), including the canary.
- `pnpm debt`: the debt ledger, a count of `oxlint-disable*`, `@effect-diagnostics*` and `@ts-*`
  directives by kind, naming any without a reason.
- `lefthook.yml` pre-commit: `scripts/precommit.ts` checks out the Git index into a directory of its
  own under `~/.cache/reeve/precommit` and runs `pnpm check:affected` there, so unstaged files
  cannot fix or break the result. The directory is kept with its `node_modules`, and is installed
  again when a manifest or the lockfile changes. Deleting it is always safe.
- `pnpm check:affected` (`scripts/check-affected.ts`): format, then lint, types and tests of the changed packages and of every package that uses them. `scripts/affected.ts` reads
  that from the manifests and from relative paths into another package. A file it does not know, a
  manifest, a tsconfig or a lint rule checks everything.
- `pnpm check:push`, the pre-push hook, checks everything. It adds the property suite when the
  engine, the contract or the suite differs from `origin/master`.
- One heavy command runs at a time on the machine, across worktrees; the rest wait and say what holds
  the slot. Waiting is not hanging: let it wait, with a long timeout or in the background, and do not
  start a second copy. The slot is a lock in `~/.cache/reeve/slots` (`scripts/slot.ts`), so a command
  that ends, is interrupted or dies frees it, and a limited command may run others.
  - Package scripts that lint, check types, build or test start with `node scripts/heavy.ts`. Put it in
    front of any other heavy command: `node scripts/heavy.ts npx tsc --noEmit -p apps/web`.
  - Vitest called directly waits too: `oneTestRunAtATime()` in `vitest.config.ts` and in the e2e and
    fence configs. Watch mode holds the slot only while tests run. So does Oxlint, through
    `oxlint.config.ts`; an editor's Oxlint server does not.
  - Nothing catches a direct `tsc`, `effect-tsgo`, `vite build` or `stryker`, `vitest list`,
    Vitest or Oxlint with another config, or Vitest started inside a package's folder, where it does not
    find the root config: run from the root, and use the package script or `scripts/heavy.ts`.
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
- `tools/oxlint/` holds only rules that `oxlint.config.ts` switches on
  (`tools/oxlint/test/fence-messages.test.ts`).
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

Enforced by: `pnpm check:push` (`lockfile:check`, `format:check`, `lint`, `typecheck`, `check:rules`, `check:landmines`, `test:fence`, `test`, the property suite) and the
hooks above.
