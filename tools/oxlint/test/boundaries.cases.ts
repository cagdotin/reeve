import { RuleTester } from "oxlint/plugins-dev";

import boundaries from "../fence/oxlint-plugin-boundaries.ts";

const at = (file: string) => `${import.meta.dirname}/../../../${file}`;

const rule = (name: string) => {
  const found = boundaries.rules[name];

  if (found === undefined) {
    throw new Error(`rat-stack-boundaries has no rule ${name}`);
  }

  return found;
};

const tester = new RuleTester({
  languageOptions: { parserOptions: { lang: "ts" } },
});

const direction = (from: string, to: string, allowed: string) => ({
  data: { allowed, from, to },
  messageId: "packageDirection",
});

tester.run("rat-stack-boundaries/no-cross-layer-imports", rule("no-cross-layer-imports"), {
  invalid: [
    {
      code: 'import { handlers } from "@reeve/engine";',
      errors: [direction("packages/contract", "packages/engine", "nothing")],
      filename: at("packages/contract/src/domain.ts"),
    },
    {
      code: 'import { serve } from "@reeve/server";',
      errors: [direction("packages/engine", "packages/server", "packages/contract")],
      filename: at("packages/engine/src/books.ts"),
    },
    {
      code: 'import { serve } from "@reeve/server";',
      errors: [
        direction("packages/client", "packages/server", "packages/contract, packages/engine"),
      ],
      filename: at("packages/client/src/index.ts"),
    },
    {
      code: 'import { connect } from "@reeve/client";',
      errors: [
        direction(
          "packages/server",
          "packages/client",
          "packages/contract, packages/engine, packages/mcp",
        ),
      ],
      filename: at("packages/server/src/index.ts"),
    },
    {
      code: 'import { connect } from "@reeve/client";',
      errors: [direction("packages/mcp", "packages/client", "packages/contract, packages/engine")],
      filename: at("packages/mcp/src/index.ts"),
    },
    {
      code: 'import { run } from "../../engine/src/index.ts";',
      errors: [direction("packages/contract", "packages/engine", "nothing")],
      filename: at("packages/contract/src/catalog.ts"),
    },
    {
      code: 'import { Money } from "@reeve/contract";',
      errors: [direction("packages/ui", "packages/contract", "nothing")],
      filename: at("packages/ui/src/cn.ts"),
    },
    {
      code: 'import { app } from "@reeve/web";',
      errors: [{ messageId: "packageApp" }],
      filename: at("packages/engine/src/books.ts"),
    },
    {
      code: 'import { handlers } from "@reeve/engine";',
      errors: [direction("apps/web", "packages/engine", "packages/contract, packages/ui")],
      filename: at("apps/web/src/main.ts"),
    },
  ],
  valid: [
    {
      code: 'import { Account } from "@reeve/contract";',
      filename: at("packages/engine/src/books.ts"),
    },
    {
      code: 'import { api } from "@reeve/contract/api"; import { mcp } from "@reeve/mcp"; import { handlers } from "@reeve/engine";',
      filename: at("packages/server/src/index.ts"),
    },
    {
      code: 'import { connect } from "@reeve/client"; import { serve } from "@reeve/server";',
      filename: at("packages/cli/src/reeve.ts"),
    },
    {
      code: 'import { backend } from "@reeve/client"; import { serve } from "@reeve/server";',
      filename: at("apps/desktop/src/main.ts"),
    },
    {
      code: 'import { Button } from "@reeve/ui/button"; import { Money } from "@reeve/contract";',
      filename: at("apps/web/src/main.ts"),
    },
  ],
});

tester.run("rat-stack-boundaries/no-browser-server-imports", rule("no-browser-server-imports"), {
  invalid: [
    {
      code: 'import { handlers } from "@reeve/engine";',
      errors: [{ data: { module: "@reeve/engine" }, messageId: "processImport" }],
      filename: at("apps/web/src/main.ts"),
    },
    {
      code: 'import { connect } from "@reeve/client";',
      errors: [{ data: { module: "@reeve/client" }, messageId: "processImport" }],
      filename: at("apps/desktop/src/preload.ts"),
    },
    {
      code: 'import { serve } from "@reeve/server";',
      errors: [{ data: { module: "@reeve/server" }, messageId: "processImport" }],
      filename: at("apps/web/src/boot.ts"),
    },
    {
      code: 'import { readFile } from "node:fs/promises";',
      errors: [{ data: { module: "node:fs/promises" }, messageId: "serverImport" }],
      filename: at("packages/ui/src/cn.ts"),
    },
    {
      code: 'import { Command } from "effect/cli";',
      errors: [{ data: { module: "effect/cli" }, messageId: "serverImport" }],
      filename: at("apps/web/src/main.ts"),
    },
    {
      code: 'import { ipcRenderer } from "electron";',
      errors: [{ data: { module: "electron" }, messageId: "serverImport" }],
      filename: at("apps/web/src/main.ts"),
    },
    {
      code: 'import { app, contextBridge } from "electron";',
      errors: [{ data: { module: "electron" }, messageId: "serverImport" }],
      filename: at("apps/desktop/src/preload.ts"),
    },
  ],
  valid: [
    {
      code: 'import { Schema } from "effect"; import { Money } from "@reeve/contract"; import { createOperations } from "@reeve/contract/operations"; import { Button } from "@reeve/ui/button";',
      filename: at("apps/web/src/main.ts"),
    },
    {
      code: 'import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";',
      filename: at("apps/desktop/src/preload.ts"),
    },
    {
      code: 'import { app, BrowserWindow } from "electron"; import { readFile } from "node:fs/promises";',
      filename: at("apps/desktop/src/main.ts"),
    },
  ],
});

const transport = [{ messageId: "featureTransport" }];

tester.run("rat-stack-boundaries/no-feature-transport", rule("no-feature-transport"), {
  invalid: [
    {
      code: 'const load = () => fetch("/api/health");',
      errors: transport,
      filename: at("apps/web/src/register/components/AccountMenu.ts"),
    },
    {
      code: 'const load = () => window.fetch("/api/health");',
      errors: transport,
      filename: at("apps/web/src/dashboards/components/HomePage.ts"),
    },
    {
      code: 'import { HttpClient } from "effect/http";',
      errors: transport,
      filename: at("apps/web/src/shell/components/Page.ts"),
    },
    {
      code: "const { fetch: get } = globalThis;",
      errors: transport,
      filename: at("apps/web/src/shell/components/Page.ts"),
    },
    {
      code: 'import { HttpClient } from "effect/http";',
      errors: transport,
      filename: at("apps/web/src/payees/components/PayeesPage.ts"),
    },
  ],
  valid: [
    {
      code: 'import { HttpClient } from "effect/http";',
      filename: at("apps/web/src/api/services/ReeveClient.ts"),
    },
    {
      code: 'const load = () => fetch("/api/health");',
      filename: at("apps/web/src/api/services/ReeveClient.ts"),
    },
    {
      code: 'const fetch = (id: string) => id; const load = () => fetch("REE-1");',
      filename: at("apps/web/src/shell/components/Page.ts"),
    },
    {
      code: 'const load = () => fetch("/api/health");',
      filename: at("packages/client/src/index.ts"),
    },
  ],
});

const surfaceFixes = {
  cli: "add the operation to `packages/contract/src/catalog.ts` with a `cli` entry, which `operationCommands` in `packages/cli/src/commands.ts` turns into a command; a command that is no operation lives in `packages/cli/src`",
  http: "add the operation to `packages/contract/src/catalog.ts`, which `operationsGroup` in `packages/contract/src/api.ts` turns into an endpoint; an endpoint that is no operation joins the `app` group in `api.ts` (docs/rules/boundaries.md)",
  mcp: "add the operation to `packages/contract/src/catalog.ts`, which `packages/mcp/src/index.ts` turns into an MCP tool",
  rpc: "add the operation to `packages/contract/src/catalog.ts`; reeve serves operations over the HttpApi generated from it, not RPC",
};

const handRolled = (call: string, owner: keyof typeof surfaceFixes) => ({
  data: { call, fix: surfaceFixes[owner] },
  messageId: "handRolled",
});

tester.run("rat-stack-boundaries/no-hand-rolled-surface", rule("no-hand-rolled-surface"), {
  invalid: [
    {
      code: 'import { HttpApiEndpoint } from "effect/http-api"; const endpoint = HttpApiEndpoint.get("books", "/books");',
      errors: [handRolled("HttpApiEndpoint.get", "http")],
      filename: at("packages/server/src/index.ts"),
    },
    {
      code: 'import { Tool } from "effect/ai"; const tool = Tool.make("create_transaction", {});',
      errors: [handRolled("Tool.make", "mcp")],
      filename: at("packages/server/src/index.ts"),
    },
    {
      code: 'import { Command } from "effect/cli"; const command = Command.make("create");',
      errors: [handRolled("Command.make", "cli")],
      filename: at("apps/desktop/src/main.ts"),
    },
    {
      code: 'import { Rpc } from "effect/rpc"; const rpc = Rpc.make("create_transaction");',
      errors: [handRolled("Rpc.make", "rpc")],
      filename: at("packages/server/src/index.ts"),
    },
  ],
  valid: [
    {
      code: 'import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"; class AppGroup extends HttpApiGroup.make("app").add(HttpApiEndpoint.get("health", "/health")) {} const api = HttpApi.make("reeve");',
      filename: at("packages/contract/src/api.ts"),
    },
    {
      code: 'import { Tool, Toolkit } from "effect/ai"; const toolkit = Toolkit.make(Tool.make("create_transaction", {}));',
      filename: at("packages/mcp/src/index.ts"),
    },
    {
      code: 'import { Command } from "effect/cli"; const reeve = Command.make("reeve");',
      filename: at("packages/cli/src/reeve.ts"),
    },
  ],
});

const browserGlobal = (name: string) => ({
  data: { name },
  messageId: "browserGlobal",
});

tester.run(
  "rat-stack-boundaries/no-browser-globals-on-server",
  rule("no-browser-globals-on-server"),
  {
    invalid: [
      {
        code: "const title = document.title;",
        errors: [browserGlobal("document")],
        filename: at("packages/engine/src/books.ts"),
      },
      {
        code: 'const saved = localStorage.getItem("key");',
        errors: [browserGlobal("localStorage")],
        filename: at("packages/server/src/index.ts"),
      },
      {
        code: "const agent = globalThis.navigator;",
        errors: [browserGlobal("navigator")],
        filename: at("apps/desktop/src/main.ts"),
      },
    ],
    valid: [
      {
        code: "const title = document.title;",
        filename: at("apps/web/src/main.ts"),
      },
      {
        code: "const title = document.title;",
        filename: at("apps/landing/src/page/main.ts"),
      },
      {
        code: "const title = window.document.title;",
        filename: at("apps/desktop/src/preload.ts"),
      },
      {
        code: 'const isBrowser = typeof window !== "undefined";',
        filename: at("packages/engine/src/books.ts"),
      },
    ],
  },
);

tester.run(
  "rat-stack-boundaries/no-browser-server-imports in web tests",
  rule("no-browser-server-imports"),
  {
    invalid: [],
    valid: [
      {
        code: 'import { readFileSync } from "node:fs";',
        filename: at("apps/web/src/shell/shell.test.ts"),
      },
    ],
  },
);
