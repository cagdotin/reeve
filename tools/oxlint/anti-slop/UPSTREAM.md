# Upstream

Copied from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) at commit
`c44ef22ca116d0ba62a3ff663a0bd13a3f3fa40b`, and these from its fork
[K-Mistele/anti-slop](https://github.com/K-Mistele/anti-slop) at commit
`b7c1619b4d51b4815e89ba3700a975a6ec54b8c3`: `max-ternary-depth`, `no-manual-tagged-type`,
`prefer-tagged-error-handling`, `require-cause-when-narrowing`, `require-operation-span` and
`effect/shared/effect-modules.ts`. Both are MIT licensed; see `LICENSE`.

These files are ours now. Change a rule when it stops matching how reeve works. To take a fix from
upstream, stage the new revision beside this copy and merge it, never overwrite. Only rules that
`oxlint.config.ts` switches on are here; `tools/oxlint/test/fence-messages.test.ts` fails on any other.

## What differs from upstream

- Every message says what is wrong, why it matters and `Fix:` with a step in a code span
  (`tools/oxlint/test/fence-messages.test.ts`).
- `no-unknown-parameters` exempts the first parameter of a promise rejection handler, whatever its name:
  it is the function form of a `catch` clause (`tools/oxlint/test/unknown-parameters-rule.test.ts`).
- `require-cause-when-narrowing` exempts an earlier tap only when its callback reads the error, or is
  `Effect.logError` itself. That is a check of the syntax, not proof that the error is logged.
- `effect/shared/tagged-values.ts` also understands Effect's `Match`.
- `shared/dictionary-types.ts` typechecks under `noUncheckedIndexedAccess`.
