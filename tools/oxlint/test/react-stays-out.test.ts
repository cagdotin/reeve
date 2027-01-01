import { describe, expect, it } from "@effect/vitest";
import { mayHoldReact, reactIn } from "../../../scripts/react-stays-out.ts";
import { fenceMessage } from "./fixtures/fence-message.ts";

const lockedFor = (...importers: readonly string[]) =>
  [
    "importers:",
    ...importers.flatMap((importer) => [
      `  ${importer}:`,
      "    devDependencies:",
      "      charts:",
      "        specifier: 1.0.0",
      "        version: 1.0.0(react@19.3.1)",
    ]),
    "packages:",
    "  charts@1.0.0: {}",
    "  react@19.3.1: {}",
    "snapshots:",
    "  charts@1.0.0(react@19.3.1):",
    "    dependencies:",
    "      react: 19.3.1",
    "  react@19.3.1: {}",
  ].join("\n");

const planted = [
  ["a manifest that depends on it", "apps/web/package.json", '{"dependencies":{"react":"19.3.1"}}'],
  [
    "a manifest that depends on a library of it",
    "packages/ui/package.json",
    '{"devDependencies":{"@base-ui/react":"1.9.0"}}',
  ],
  ["a peer in the lockfile", "pnpm-lock.yaml", "    peerDependencies:\n      react: ^19\n"],
  ["a package in the lockfile", "pnpm-lock.yaml", "  react-dom@19.3.1(react@19.3.1):\n"],
  ["a package the Pi app shares", "pnpm-lock.yaml", lockedFor("apps/pi", "apps/web")],
  ["an import", "apps/web/src/main.ts", 'import { useState } from "react";'],
  ["a lazy import", "apps/web/src/main.ts", 'const load = () => import("react-dom/client");'],
  ["a library that needs it", "apps/web/src/main.ts", 'import { LineChart } from "recharts";'],
  ["a JSX file", "apps/web/src/Button.tsx", "export const Button = () => null;"],
] as const;

const allowed = [
  ["what only the Pi app needs", "pnpm-lock.yaml", lockedFor("apps/pi")],
  [
    "Effect's reactivity",
    "apps/web/src/a.ts",
    'import * as R from "effect/reactivity/AsyncResult";',
  ],
  ["a file of its own name", "apps/web/src/a.ts", 'import { react } from "./react.ts";'],
  ["Babel's JSX preset", "pnpm-lock.yaml", "  '@babel/preset-react@8.0.1':\n"],
  ["an Effect UI manifest", "apps/web/package.json", '{"dependencies":{"effect":"4.2.2"}}'],
] as const;

describe("React stays out", () => {
  it.each(planted)("catches %s and says what to do", (_name, file, text) => {
    const problems = reactIn({ file, text });

    expect(mayHoldReact(file)).toBe(true);
    expect(problems).not.toStrictEqual([]);

    for (const problem of problems) {
      expect(fenceMessage(problem), problem).toBeDefined();
    }
  });

  it("leaves the Pi app's own files alone", () => {
    expect(mayHoldReact("apps/pi/src/app.tsx")).toBe(false);
    expect(mayHoldReact("apps/pi/package.json")).toBe(false);
  });

  it.each(allowed)("lets %s pass", (_name, file, text) => {
    expect(reactIn({ file, text })).toStrictEqual([]);
  });
});
