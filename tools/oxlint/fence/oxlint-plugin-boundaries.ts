// @effect-diagnostics nodeBuiltinImport:off -- This Oxlint plugin runs as Node tooling and reads repository files directly.
import { existsSync } from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";

import { definePlugin, defineRule } from "@oxlint/plugins";
import type { Context, Definition, ESTree, Scope, Variable } from "@oxlint/plugins";

type RuleContext = Context;

type NodeOfType<Type extends ESTree.Node["type"]> = Extract<ESTree.Node, { type: Type }>;

type PropertyNode = NodeOfType<"Property">;

type StaticKeyValue = NodeOfType<"Literal">["value"] | null;

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const clientNames = new Set(["FetchHttpClient", "HttpApiClient", "HttpClient", "RpcClient"]);

const clientFactories = new Set(["createClient", "createHttpClient", "makeHttpClient"]);

const surfaceConstructorNames = new Set([
  "Command",
  "HttpApi",
  "HttpApiEndpoint",
  "HttpApiGroup",
  "Rpc",
  "RpcGroup",
  "Tool",
  "Toolkit",
]);

const packageLayers = new Map<string, readonly string[]>([
  ["packages/contract", []],
  ["packages/ui", []],
  ["packages/ui-next", ["packages/ui"]],
  ["packages/engine", ["packages/contract"]],
  ["packages/mcp", ["packages/contract", "packages/engine"]],
  ["packages/server", ["packages/contract", "packages/engine", "packages/mcp"]],
  ["packages/client", ["packages/contract", "packages/engine"]],
  [
    "packages/cli",
    ["packages/client", "packages/contract", "packages/engine", "packages/mcp", "packages/server"],
  ],
  ["packages/e2e", ["packages/contract", "packages/engine", "packages/server"]],
  ["apps/web", ["packages/contract", "packages/ui"]],
  ["apps/web-next", ["packages/contract", "packages/ui-next"]],
  ["apps/landing", ["packages/contract", "packages/e2e", "packages/server", "packages/ui"]],
  ["apps/desktop", ["packages/cli", "packages/client", "packages/engine", "packages/server"]],
]);

const workspacePath = (filename: string) => {
  const relative = path.relative(repoRoot, path.resolve(filename)).split(path.sep).join("/");

  const match = /(?:^|\/)(?<workspace>(?:apps|packages)\/.+)$/u.exec(relative);

  return match?.groups?.workspace ?? relative;
};

const isWithin = (filename: string, directory: string) =>
  filename === directory || filename.startsWith(`${directory}/`);

const isPackage = (filename: string) => isWithin(filename, "packages");

const isTestFile = (filename: string) =>
  /(?:^|\/)test\//u.test(filename) || /\.test\.tsx?$/u.test(filename);

const isFeatureComponent = (filename: string) =>
  isWithin(filename, "apps/web/src/components") ||
  isWithin(filename, "apps/web/src/routes") ||
  /^apps\/web-next\/src\/(?:.+\/)?components\//u.test(filename);

const isPreload = (filename: string) => filename === "apps/desktop/src/preload.ts";

const isBrowserZone = (filename: string) =>
  isWithin(filename, "apps/web/src") ||
  isWithin(filename, "packages/ui/src") ||
  isWithin(filename, "apps/web-next/src") ||
  isWithin(filename, "packages/ui-next/src") ||
  isWithin(filename, "apps/landing/src") ||
  isPreload(filename);

const unwrapExpression = (node: ESTree.Expression): ESTree.Expression => {
  if (
    node.type === "ParenthesizedExpression" ||
    node.type === "TSAsExpression" ||
    node.type === "TSNonNullExpression" ||
    node.type === "TSSatisfiesExpression" ||
    node.type === "TSInstantiationExpression" ||
    node.type === "TSTypeAssertion"
  ) {
    return unwrapExpression(node.expression);
  }

  return node;
};

const isStringModule = (node: ESTree.Expression): string | null => {
  const expression = unwrapExpression(node);

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- ESTree Literal also represents numbers and booleans, so module sources need a string boundary check.
  if (expression.type === "Literal" && typeof expression.value === "string") {
    return expression.value;
  }

  if (expression.type === "TemplateLiteral" && expression.expressions.length === 0) {
    const value = expression.quasis[0]?.value.cooked ?? expression.quasis[0]?.value.raw;

    return value ?? null;
  }

  return null;
};

const normalizeWorkspacePath = (filename: string, specifier: string): string | null => {
  if (specifier.startsWith(".")) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(filename), specifier));
  }

  if (specifier.startsWith("apps/") || specifier.startsWith("packages/")) {
    return path.posix.normalize(specifier);
  }

  if (specifier.startsWith("/")) {
    return workspacePath(specifier);
  }

  const workspacePackage = /^@[^/]+\/(?<name>[^/]+)(?:\/(?<suffix>.*))?$/u.exec(specifier);

  if (workspacePackage === null) {
    return null;
  }

  const name = workspacePackage.groups?.name;

  if (name === undefined) {
    return null;
  }

  const suffix = workspacePackage.groups?.suffix ?? "";
  const appPackage = path.posix.join("apps", name, suffix);
  const libraryPackage = path.posix.join("packages", name, suffix);

  if (existsSync(path.join(repoRoot, "apps", name))) {
    return appPackage;
  }

  if (existsSync(path.join(repoRoot, "packages", name))) {
    return libraryPackage;
  }

  return null;
};

const workspaceOf = (filename: string) =>
  /^(?<workspace>(?:apps|packages)\/[^/]+)/u.exec(filename)?.groups?.workspace;

const importModule = (
  context: RuleContext,
  filename: string,
  node: ESTree.Node,
  specifier: string,
) => {
  const target = normalizeWorkspacePath(filename, specifier);

  if (target === null) {
    return;
  }

  if (isPackage(filename) && isWithin(target, "apps")) {
    context.report({ messageId: "packageApp", node });

    return;
  }

  const from = workspaceOf(filename);
  const to = workspaceOf(target);

  if (from === undefined || to === undefined || from === to) {
    return;
  }

  const allowed = packageLayers.get(from);

  if (allowed !== undefined && !allowed.includes(to)) {
    context.report({
      data: { allowed: allowed.join(", ") || "nothing", from, to },
      messageId: "packageDirection",
      node,
    });
  }
};

const isNodeModule = (specifier: string) =>
  isBuiltin(specifier) ||
  specifier.startsWith("node:") ||
  specifier === "@effect/platform-node" ||
  specifier.startsWith("@effect/platform-node/");

const isEngineCode = (target: string) => isWithin(target, "packages/engine");

const isNodeProcessCode = (target: string) =>
  isEngineCode(target) ||
  ["packages/cli", "packages/client", "packages/mcp", "packages/server"].some((workspace) =>
    isWithin(target, workspace),
  ) ||
  (isWithin(target, "apps/desktop") && !isPreload(target));

const browserProcessModule = (filename: string, specifier: string) => {
  const target = normalizeWorkspacePath(filename, specifier);

  return target !== null && isNodeProcessCode(target);
};

const preloadElectronNames = new Set([
  "contextBridge",
  "crashReporter",
  "ipcRenderer",
  "nativeImage",
  "webFrame",
  "webUtils",
]);

const isElectronMainImport = (
  filename: string,
  specifier: string,
  names: readonly string[] | null,
) => {
  if (specifier === "electron/renderer") {
    return !isPreload(filename);
  }

  if (specifier !== "electron") {
    return specifier.startsWith("electron/");
  }

  return (
    !isPreload(filename) || names === null || names.some((name) => !preloadElectronNames.has(name))
  );
};

const browserServerModule = (specifier: string) => {
  const normalized = specifier.toLowerCase();

  return (
    isNodeModule(specifier) ||
    normalized.startsWith("@effect/sql") ||
    /^effect\/(?:unstable\/)?(?:sql|process|cli)(?:\/|$)/u.test(normalized) ||
    normalized === "server-only" ||
    normalized.startsWith("server-only/") ||
    normalized.includes("/httpserver") ||
    /(?:^|\/)server(?:\/|$)/u.test(normalized) ||
    /\.server(?:\.[^/]*)?$/u.test(normalized)
  );
};

const staticPropertyKeyName = (node: PropertyNode): string | undefined => {
  if (!node.computed && node.key.type === "Identifier") {
    return node.key.name;
  }

  let value: StaticKeyValue = null;

  if (node.computed && node.key.type === "Literal") {
    const { value: literalValue } = node.key;
    value = literalValue;
  }

  if (node.computed && node.key.type === "TemplateLiteral" && node.key.expressions.length === 0) {
    const [firstQuasi] = node.key.quasis;
    value = firstQuasi?.value.cooked ?? firstQuasi?.value.raw ?? null;
  }

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- ESTree Literal also represents numbers and booleans, so object keys need a string check.
  return typeof value === "string" ? value : undefined;
};

const staticPropertyName = (node: ESTree.MemberExpression) => {
  if (!node.computed && node.property.type === "Identifier") {
    return node.property.name;
  }

  let value: StaticKeyValue = null;

  if (node.computed && node.property.type === "Literal") {
    const { value: literalValue } = node.property;
    value = literalValue;
  }

  if (
    node.computed &&
    node.property.type === "TemplateLiteral" &&
    node.property.expressions.length === 0
  ) {
    const [firstQuasi] = node.property.quasis;
    value = firstQuasi?.value.cooked ?? firstQuasi?.value.raw ?? null;
  }

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- ESTree Literal also represents numbers, booleans, and regexes, so a computed key needs a string check.
  return typeof value === "string" ? value : undefined;
};

const rootIdentifierNode = (node: ESTree.Expression): ESTree.Expression | null => {
  let current = node;

  while (current.type === "MemberExpression") {
    current = current.object;
  }

  return current.type === "Identifier" ? current : null;
};

const importedName = (node: ESTree.ImportDeclaration["specifiers"][number]): string | null => {
  if (node.type !== "ImportSpecifier") {
    return null;
  }

  if (node.imported.type === "Identifier") {
    return node.imported.name;
  }

  return node.imported.value;
};

const variableOf = (name: string, scope: Scope | null): Variable | undefined =>
  scope === null ? undefined : (scope.set.get(name) ?? variableOf(name, scope.upper));

const isStableVariable = (variable: Variable) =>
  variable.references.every((reference) => !reference.isWrite() || reference.init);

interface ImportIdentity {
  readonly module: string;
  readonly name: string | null;
}

const importBindingIdentity = (definition: Definition): ImportIdentity | null => {
  const { parent } = definition.node;

  if (definition.type !== "ImportBinding" || parent?.type !== "ImportDeclaration") {
    return null;
  }

  const module = isStringModule(parent.source);

  if (module === null) {
    return null;
  }

  return {
    module,
    name: definition.node.type === "ImportSpecifier" ? importedName(definition.node) : null,
  };
};

const importIdentity = (
  expression: ESTree.Expression,
  scope: Scope | null,
  context: RuleContext,
  seen = new Set<Definition["node"]>(),
): ImportIdentity | null => {
  const requireFunction = (
    candidate: ESTree.Expression,
    candidateScope: Scope | null,
    visited = new Set<Definition["node"]>(),
  ): boolean => {
    const requireBinding = (name: string, bindingScope: Scope | null) => {
      const variable = variableOf(name, bindingScope);

      if (variable === undefined) {
        return name === "require";
      }

      const [definition] = variable.defs;

      if (
        definition?.type !== "Variable" ||
        definition.node.type !== "VariableDeclarator" ||
        definition.node.init === null ||
        !isStableVariable(variable) ||
        visited.has(definition.node)
      ) {
        return false;
      }

      visited.add(definition.node);

      const declarationScope = context.sourceCode.getScope(definition.node);

      if (definition.node.id.type === "ObjectPattern") {
        const initializer = unwrapExpression(definition.node.init);

        return (
          initializer.type === "Identifier" &&
          initializer.name === "module" &&
          variableOf("module", declarationScope) === undefined &&
          definition.node.id.properties.some(
            (property) =>
              property.type === "Property" &&
              property.value.type === "Identifier" &&
              property.value.name === name &&
              staticPropertyKeyName(property) === "require",
          )
        );
      }

      if (definition.node.id.type !== "Identifier") {
        return false;
      }

      return requireFunction(definition.node.init, declarationScope, visited);
    };

    const target = unwrapExpression(candidate);

    if (target.type === "Identifier") {
      return requireBinding(target.name, candidateScope);
    }

    if (target.type === "MemberExpression") {
      return (
        staticPropertyName(target) === "require" &&
        target.object.type === "Identifier" &&
        target.object.name === "module" &&
        variableOf("module", candidateScope) === undefined
      );
    }

    if (target.type === "CallExpression") {
      const identity = importIdentity(target.callee, candidateScope, context, visited);

      return (
        identity?.name === "createRequire" &&
        (identity.module === "module" || identity.module === "node:module")
      );
    }

    return false;
  };

  const loadedModuleIdentity = (
    candidate: ESTree.Expression,
    candidateScope: Scope | null,
  ): ImportIdentity | null => {
    const target = unwrapExpression(candidate);

    if (target.type === "AwaitExpression") {
      return loadedModuleIdentity(target.argument, candidateScope);
    }

    if (target.type === "ImportExpression") {
      const module = isStringModule(target.source);

      return module === null ? null : { module, name: null };
    }

    if (target.type !== "CallExpression") {
      return null;
    }

    const [argument] = target.arguments;

    if (
      argument === undefined ||
      argument.type === "SpreadElement" ||
      !requireFunction(target.callee, candidateScope)
    ) {
      return null;
    }

    const module = isStringModule(argument);

    return module === null ? null : { module, name: null };
  };

  const importIdentityForPattern = (
    name: string,
    pattern: ESTree.ObjectPattern,
    initializer: ESTree.Expression,
    patternScope: Scope | null,
  ): ImportIdentity | null => {
    const property = pattern.properties.find(
      (item) =>
        item.type === "Property" && item.value.type === "Identifier" && item.value.name === name,
    );

    if (property?.type !== "Property") {
      return null;
    }

    const imported = staticPropertyKeyName(property);
    const namespace = importIdentity(initializer, patternScope, context, seen);

    if (
      namespace === null ||
      (namespace.name !== null && !surfaceConstructorNames.has(namespace.name)) ||
      imported === undefined
    ) {
      return null;
    }

    const module =
      namespace.name === null ? namespace.module : `${namespace.module}/${namespace.name}`;

    return { module, name: imported };
  };

  const importIdentityForVariable = (name: string, variable: Variable): ImportIdentity | null => {
    const [definition] = variable.defs;

    if (definition === undefined || seen.has(definition.node)) {
      return null;
    }

    seen.add(definition.node);

    const imported = importBindingIdentity(definition);

    if (imported !== null) {
      return imported;
    }

    if (
      definition.type !== "Variable" ||
      definition.node.type !== "VariableDeclarator" ||
      !isStableVariable(variable) ||
      definition.node.init === null
    ) {
      return null;
    }

    const initializer = definition.node.init;
    const declarationScope = context.sourceCode.getScope(definition.node);

    if (definition.node.id.type === "ObjectPattern") {
      return importIdentityForPattern(name, definition.node.id, initializer, declarationScope);
    }

    return importIdentity(initializer, declarationScope, context, seen);
  };

  const loadedModule = loadedModuleIdentity(expression, scope);

  if (loadedModule !== null) {
    return loadedModule;
  }

  const value = unwrapExpression(expression);

  if (value.type === "Identifier") {
    const variable = variableOf(value.name, scope);

    return variable === undefined ? null : importIdentityForVariable(value.name, variable);
  }

  if (value.type === "MemberExpression") {
    const object = importIdentity(value.object, scope, context, seen);
    const name = staticPropertyName(value);

    return object !== null &&
      (object.name === null || surfaceConstructorNames.has(object.name)) &&
      name !== undefined
      ? {
          module: object.name === null ? object.module : `${object.module}/${object.name}`,
          name,
        }
      : null;
  }

  return null;
};

type TransportKind = "client" | "factory";

const transportKindForName = (name: string): TransportKind | null => {
  if (clientNames.has(name)) {
    return "client";
  }

  if (clientFactories.has(name)) {
    return "factory";
  }

  return null;
};

const isTransportNamespace = (module: string) =>
  /(?:^|\/)(?:atomrpc|fetchhttpclient|http|http-api|httpapi|httpclient|rpc|rpcclient)$/iu.test(
    module,
  );

const transportKindForExpression = (
  expression: ESTree.Expression,
  scope: Scope | null,
  context: RuleContext,
): TransportKind | null => {
  const identity = importIdentity(expression, scope, context);

  if (identity === null) {
    return null;
  }

  if (identity.name !== null) {
    return transportKindForName(identity.name);
  }

  return isTransportNamespace(identity.module) ? "client" : null;
};

const isTypeOnlyDefinition = (definition: Definition) => {
  if (
    definition.node.type === "TSInterfaceDeclaration" ||
    definition.node.type === "TSTypeAliasDeclaration"
  ) {
    return true;
  }

  if (definition.type === "ImportBinding") {
    const { parent } = definition.node;

    if (
      parent?.type === "ImportDeclaration" &&
      (parent.importKind === "type" ||
        (definition.node.type === "ImportSpecifier" && definition.node.importKind === "type"))
    ) {
      return true;
    }
  }

  return (
    definition.node.type === "VariableDeclarator" &&
    definition.node.parent.type === "VariableDeclaration" &&
    definition.node.parent.declare === true
  );
};

const isDeclaredLocally = (name: string, scope: Scope | null): boolean =>
  scope !== null &&
  ((scope.set.get(name)?.defs.some((definition) => !isTypeOnlyDefinition(definition)) ?? false) ||
    isDeclaredLocally(name, scope.upper));

const isReference = (node: ESTree.Node, scope: Scope | null): boolean =>
  scope !== null &&
  (scope.references.some((reference) => reference.identifier === node) ||
    scope.through.some((reference) => reference.identifier === node) ||
    isReference(node, scope.upper));

const isTypePosition = (node: ESTree.Node): boolean => {
  let current = node;

  while (true) {
    const { parent } = current;

    if (parent === null) {
      return false;
    }

    if (
      parent.type === "TSTypeAnnotation" ||
      parent.type === "TSTypeReference" ||
      parent.type === "TSQualifiedName" ||
      parent.type === "TSTypeQuery" ||
      parent.type === "TSImportType" ||
      parent.type === "TSInterfaceDeclaration" ||
      parent.type === "TSTypeAliasDeclaration"
    ) {
      return true;
    }

    current = parent;
  }
};

const globalObjects = new Set(["global", "globalThis", "self", "window"]);

const resolvesGlobalObject = (
  expression: ESTree.Expression,
  scope: Scope | null,
  context: RuleContext,
  seen = new Set<Definition["node"]>(),
): boolean => {
  const value = unwrapExpression(expression);

  if (value.type !== "Identifier") {
    return false;
  }

  const variable = variableOf(value.name, scope);
  const definition = variable?.defs[0];

  if (definition === undefined) {
    return globalObjects.has(value.name);
  }

  if (seen.has(definition.node)) {
    return false;
  }

  seen.add(definition.node);

  return (
    definition.type === "Variable" &&
    definition.node.type === "VariableDeclarator" &&
    definition.node.id.type === "Identifier" &&
    definition.node.init !== null &&
    variable !== undefined &&
    isStableVariable(variable) &&
    resolvesGlobalObject(
      definition.node.init,
      context.sourceCode.getScope(definition.node),
      context,
      seen,
    )
  );
};

const isRequireFunction = (
  expression: ESTree.Expression,
  scope: Scope,
  context: RuleContext,
  seen = new Set<Definition["node"]>(),
): boolean => {
  const isRequireBinding = (name: string, bindingScope: Scope): boolean => {
    const variable = variableOf(name, bindingScope);

    if (name === "require" && variable === undefined) {
      return true;
    }

    const [definition] = variable?.defs ?? [];

    if (
      variable === undefined ||
      definition === undefined ||
      definition.type !== "Variable" ||
      definition.node.type !== "VariableDeclarator" ||
      definition.node.init === null ||
      !isStableVariable(variable) ||
      seen.has(definition.node)
    ) {
      return false;
    }

    seen.add(definition.node);

    const declarationScope = context.sourceCode.getScope(definition.node);

    if (definition.node.id.type === "ObjectPattern") {
      const initializer = unwrapExpression(definition.node.init);

      return (
        initializer.type === "Identifier" &&
        initializer.name === "module" &&
        variableOf("module", declarationScope) === undefined &&
        definition.node.id.properties.some(
          (property) =>
            property.type === "Property" &&
            property.value.type === "Identifier" &&
            property.value.name === name &&
            staticPropertyKeyName(property) === "require",
        )
      );
    }

    if (definition.node.id.type !== "Identifier") {
      return false;
    }

    return isRequireFunction(definition.node.init, declarationScope, context, seen);
  };

  const value = unwrapExpression(expression);

  if (value.type === "CallExpression") {
    const identity = importIdentity(value.callee, scope, context);

    return (
      identity?.name === "createRequire" &&
      (identity.module === "module" || identity.module === "node:module")
    );
  }

  if (value.type === "Identifier") {
    return isRequireBinding(value.name, scope);
  }

  return (
    value.type === "MemberExpression" &&
    staticPropertyName(value) === "require" &&
    value.object.type === "Identifier" &&
    value.object.name === "module" &&
    !isDeclaredLocally(value.object.name, scope)
  );
};

type ModuleReport = (node: ESTree.Node, specifier: string, names: readonly string[] | null) => void;

const exportedName = (node: ESTree.ExportSpecifier) =>
  node.local.type === "Identifier" ? node.local.name : node.local.value;

const importedNames = (node: ESTree.ImportDeclaration) => {
  if (node.importKind === "type") {
    return [];
  }

  return node.specifiers.every((specifier) => specifier.type === "ImportSpecifier")
    ? node.specifiers.flatMap((specifier) =>
        specifier.type === "ImportSpecifier" && specifier.importKind === "type"
          ? []
          : (importedName(specifier) ?? []),
      )
    : null;
};

const moduleSourceVisitors = (context: RuleContext, report: ModuleReport) => {
  const reportSource = (
    node: ESTree.Node,
    source: ESTree.Expression,
    names: readonly string[] | null,
  ) => {
    const specifier = isStringModule(source);

    if (specifier !== null) {
      report(node, specifier, names);
    }
  };

  return {
    CallExpression(node: ESTree.CallExpression) {
      const [argument] = node.arguments;

      if (
        argument !== undefined &&
        argument.type !== "SpreadElement" &&
        isRequireFunction(node.callee, context.sourceCode.getScope(node), context)
      ) {
        reportSource(node, argument, null);
      }
    },
    ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
      reportSource(node, node.source, null);
    },
    ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
      if (node.source !== null) {
        reportSource(node, node.source, node.specifiers.map(exportedName));
      }
    },
    ImportDeclaration(node: ESTree.ImportDeclaration) {
      reportSource(node, node.source, importedNames(node));
    },
    ImportExpression(node: ESTree.ImportExpression) {
      reportSource(node, node.source, null);
    },
    TSImportEqualsDeclaration(node: ESTree.TSImportEqualsDeclaration) {
      if (node.moduleReference.type === "TSExternalModuleReference") {
        reportSource(node, node.moduleReference.expression, null);
      }
    },
    TSImportType(node: ESTree.TSImportType) {
      reportSource(node, node.source, null);
    },
  };
};

const layers =
  "contract <- engine <- mcp <- server <- cli, client on engine, with ui <- apps/web and the apps on top";

const noCrossLayerImports = defineRule({
  create(context) {
    const filename = workspacePath(context.filename);

    return moduleSourceVisitors(context, (node, specifier) => {
      importModule(context, filename, node, specifier);
    });
  },
  meta: {
    docs: {
      description: "Keep every package and app importing only the workspaces below it.",
    },
    messages: {
      packageApp:
        "A package cannot import application code. Dependencies run from apps to packages, so this import makes a cycle (docs/rules/boundaries.md). Fix: move the shared code into a package under `packages/`, or have the app pass it in.",
      packageDirection: `{{from}} cannot import {{to}}. Workspaces depend one way (${layers}), and this import bends that line or makes a cycle (docs/rules/boundaries.md). Fix: move the shared code down into a workspace {{from}} may import (\`{{allowed}}\`), or have the caller pass it in.`,
    },
    type: "problem",
  },
});

const noBrowserServerImports = defineRule({
  create(context) {
    const filename = workspacePath(context.filename);

    if (!isBrowserZone(filename) || isTestFile(filename)) {
      return {};
    }

    return moduleSourceVisitors(context, (node, specifier, names) => {
      const data = { module: specifier };

      if (browserProcessModule(filename, specifier)) {
        context.report({ data, messageId: "processImport", node });

        return;
      }

      if (
        specifier === "electron" || specifier.startsWith("electron/")
          ? isElectronMainImport(filename, specifier, names)
          : browserServerModule(specifier)
      ) {
        context.report({ data, messageId: "serverImport", node });
      }
    });
  },
  meta: {
    docs: {
      description:
        "Keep Node, Electron main-process, server-only modules and the reeve processes out of the browser bundle.",
    },
    messages: {
      processImport:
        "The browser bundle cannot import {{module}}. The engine, the server, the MCP layer, the CLI and the client package run Node and own the books, which the browser never touches (docs/rules/boundaries.md). Fix: import schemas from `@reeve/contract`, and call the server through `@reeve/contract/client`.",
      serverImport:
        "The browser bundle cannot import {{module}}. Node, Electron main-process and server-only modules do not exist in a browser, so the bundle fails to build or ships server code. Fix: put the work behind an operation in `packages/contract/src/catalog.ts` with its handler in `packages/engine/src/operations.ts`, and call it through `@reeve/contract/client` from `apps/web/src/lib`.",
    },
    type: "problem",
  },
});

const isGlobalFetch = (node: ESTree.Node, scope: Scope | null) =>
  node.type === "Identifier" && node.name === "fetch" && !isDeclaredLocally("fetch", scope);

const noFeatureTransport = defineRule({
  create(context) {
    const filename = workspacePath(context.filename);

    if (!isFeatureComponent(filename)) {
      return {};
    }

    const report = (node: ESTree.Node) => {
      context.report({ messageId: "featureTransport", node });
    };

    return {
      CallExpression(node) {
        const scope = context.sourceCode.getScope(node);
        const callee = unwrapExpression(node.callee);
        const root = rootIdentifierNode(callee);
        const [moduleArgument] = node.arguments;

        const rootScope = root === null ? null : context.sourceCode.getScope(root);

        if (
          isGlobalFetch(callee, scope) ||
          isGlobalFetch(root ?? node, rootScope) ||
          transportKindForExpression(callee, scope, context) !== null ||
          (root !== null && transportKindForExpression(root, rootScope, context) !== null) ||
          (moduleArgument !== undefined &&
            moduleArgument.type !== "SpreadElement" &&
            isTransportNamespace(isStringModule(moduleArgument) ?? "") &&
            isRequireFunction(node.callee, scope, context))
        ) {
          report(node);
        }
      },
      Identifier(node) {
        const scope = context.sourceCode.getScope(node);
        const { parent } = node;

        if (
          node.name !== "fetch" ||
          !isReference(node, scope) ||
          isDeclaredLocally("fetch", scope) ||
          (parent.type === "MemberExpression" &&
            (parent.object === node || (parent.property === node && !parent.computed))) ||
          (parent.type === "CallExpression" && parent.callee === node)
        ) {
          return;
        }

        report(node);
      },
      ImportDeclaration(node) {
        for (const specifier of node.specifiers) {
          const name = importedName(specifier);

          if (name !== null && (clientNames.has(name) || name === "fetch")) {
            report(specifier);
          }

          if (
            specifier.type === "ImportNamespaceSpecifier" &&
            isTransportNamespace(node.source.value)
          ) {
            report(specifier);
          }
        }
      },
      ImportExpression(node) {
        const source = isStringModule(node.source);

        if (source !== null && isTransportNamespace(source)) {
          report(node);
        }
      },
      MemberExpression(node) {
        const property = staticPropertyName(node);
        const scope = context.sourceCode.getScope(node);

        if (property === "fetch" && resolvesGlobalObject(node.object, scope, context)) {
          report(node);

          return;
        }

        if (
          node.object.type === "Identifier" &&
          node.object.name === "fetch" &&
          !isDeclaredLocally("fetch", scope) &&
          !(node.parent.type === "CallExpression" && node.parent.callee === node)
        ) {
          report(node);
        }
      },
      NewExpression(node) {
        const scope = context.sourceCode.getScope(node);
        const root = rootIdentifierNode(node.callee);

        if (
          (node.callee.type === "Identifier" && node.callee.name === "HttpClient") ||
          transportKindForExpression(node.callee, scope, context) !== null ||
          (root !== null &&
            transportKindForExpression(root, context.sourceCode.getScope(root), context) !== null)
        ) {
          report(node);
        }
      },
      VariableDeclarator(node) {
        if (
          node.id.type !== "ObjectPattern" ||
          node.init === null ||
          !resolvesGlobalObject(node.init, context.sourceCode.getScope(node), context)
        ) {
          return;
        }

        for (const property of node.id.properties) {
          if (property.type === "Property" && staticPropertyKeyName(property) === "fetch") {
            report(property.key);
          }
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Keep web app components and routes off fetch and transport clients; requests live in the slice's queries and services.",
    },
    messages: {
      featureTransport:
        "A component or route cannot call fetch or build a transport client. Requests, retries and failures belong behind the operations client. Fix: in `apps/web-next`, add a `UiHttpApi` query under the slice's `queries/` or a command under its `services/`; in `apps/web`, call `apps/web/src/lib/api.ts`.",
    },
    type: "problem",
  },
});

const surfaceConstructors = new Map<string, ReadonlySet<string>>([
  ["Command", new Set(["make"])],
  ["HttpApi", new Set(["make"])],
  [
    "HttpApiEndpoint",
    new Set(["del", "delete", "get", "head", "make", "options", "patch", "post", "put"]),
  ],
  ["HttpApiGroup", new Set(["make"])],
  ["Rpc", new Set(["make"])],
  ["RpcGroup", new Set(["make"])],
  ["Tool", new Set(["make"])],
  ["Toolkit", new Set(["make"])],
]);

interface SurfaceOwner {
  readonly builds: (filename: string) => boolean;
  readonly fix: string;
}

const httpOwner: SurfaceOwner = {
  builds: (filename) => filename === "packages/contract/src/api.ts",
  fix: "add the operation to `packages/contract/src/catalog.ts`, which `operationsGroup` in `packages/contract/src/api.ts` turns into an endpoint; an endpoint that is no operation joins the `app` group in `api.ts` (docs/rules/boundaries.md)",
};

const surfaceOwners = new Map<string, SurfaceOwner>([
  [
    "Command",
    {
      builds: (filename) => isWithin(filename, "packages/cli/src"),
      fix: "add the operation to `packages/contract/src/catalog.ts` with a `cli` entry, which `operationCommands` in `packages/cli/src/commands.ts` turns into a command; a command that is no operation lives in `packages/cli/src`",
    },
  ],
  ["HttpApi", httpOwner],
  ["HttpApiEndpoint", httpOwner],
  ["HttpApiGroup", httpOwner],
  [
    "Rpc",
    {
      builds: () => false,
      fix: "add the operation to `packages/contract/src/catalog.ts`; reeve serves operations over the HttpApi generated from it, not RPC",
    },
  ],
  [
    "RpcGroup",
    {
      builds: () => false,
      fix: "add the operation to `packages/contract/src/catalog.ts`; reeve serves operations over the HttpApi generated from it, not RPC",
    },
  ],
  [
    "Tool",
    {
      builds: (filename) => filename === "packages/mcp/src/index.ts",
      fix: "add the operation to `packages/contract/src/catalog.ts`, which `packages/mcp/src/index.ts` turns into an MCP tool",
    },
  ],
  [
    "Toolkit",
    {
      builds: (filename) => filename === "packages/mcp/src/index.ts",
      fix: "add the operation to `packages/contract/src/catalog.ts`, which `packages/mcp/src/index.ts` turns into an MCP tool",
    },
  ],
]);

const isCliModule = (module: string) => /^effect\/(?:unstable\/)?cli(?:\/Command)?$/u.test(module);

const constructorOfIdentity = (identity: ImportIdentity) => {
  const moduleName = identity.module.split("/").at(-1);

  const name =
    identity.name !== null && surfaceConstructors.has(identity.name) ? identity.name : moduleName;

  if (name === undefined || !surfaceConstructors.has(name)) {
    return null;
  }

  return name !== "Command" || isCliModule(identity.module) ? name : null;
};

const surfaceConstructorName = (
  expression: ESTree.Expression,
  scope: Scope,
  context: RuleContext,
): string | null => {
  const object = unwrapExpression(expression);
  const identity = importIdentity(object, scope, context);

  if (identity !== null) {
    return constructorOfIdentity(identity);
  }

  if (object.type !== "MemberExpression") {
    return null;
  }

  const name = staticPropertyName(object);

  return name !== undefined && name !== "Command" && surfaceConstructors.has(name) ? name : null;
};

const surfaceCallOf = (
  expression: ESTree.Expression,
  scope: Scope,
  context: RuleContext,
): { readonly call: string; readonly constructor: string } | null => {
  const callee = unwrapExpression(expression);

  if (callee.type === "MemberExpression") {
    const method = staticPropertyName(callee);
    const constructor = surfaceConstructorName(callee.object, scope, context);

    return method !== undefined &&
      constructor !== null &&
      surfaceConstructors.get(constructor)?.has(method) === true
      ? { call: `${constructor}.${method}`, constructor }
      : null;
  }

  if (callee.type !== "Identifier") {
    return null;
  }

  const identity = importIdentity(callee, scope, context);

  if (identity?.name === null || identity?.name === undefined) {
    return null;
  }

  const constructor = constructorOfIdentity({
    module: identity.module,
    name: null,
  });

  return constructor !== null && surfaceConstructors.get(constructor)?.has(identity.name) === true
    ? { call: `${constructor}.${identity.name}`, constructor }
    : null;
};

const noHandRolledSurface = defineRule({
  create(context) {
    const filename = workspacePath(context.filename);

    if (isTestFile(filename)) {
      return {};
    }

    return {
      CallExpression(node) {
        let callee = unwrapExpression(node.callee);

        if (
          callee.type === "MemberExpression" &&
          ["apply", "call"].includes(staticPropertyName(callee) ?? "")
        ) {
          callee = unwrapExpression(callee.object);
        }

        const surface = surfaceCallOf(callee, context.sourceCode.getScope(node), context);

        const owner = surface === null ? undefined : surfaceOwners.get(surface.constructor);

        if (surface !== null && owner !== undefined && !owner.builds(filename)) {
          context.report({
            data: { call: surface.call, fix: owner.fix },
            messageId: "handRolled",
            node,
          });
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Build HTTP endpoints, MCP tools and CLI commands for operations from the operation catalog.",
    },
    messages: {
      handRolled:
        "{{call}} hand-rolls a surface outside the code that generates it. Every operation is one catalog entry, and a hand-built endpoint, tool or command drifts from the schemas every other surface shares. Fix: {{fix}}, as `docs/rules/boundaries.md` describes.",
    },
    type: "problem",
  },
});

const browserGlobals = new Set([
  "document",
  "localStorage",
  "navigator",
  "sessionStorage",
  "window",
]);

const isServerSource = (filename: string) =>
  /^(?:apps|packages)\/[^/]+\/src\/.+/u.test(filename) && !isBrowserZone(filename);

const noBrowserGlobalsOnServer = defineRule({
  create(context) {
    if (!isServerSource(workspacePath(context.filename))) {
      return {};
    }

    const report = (node: ESTree.Node, name: string) => {
      context.report({
        data: { name },
        messageId: "browserGlobal",
        node,
      });
    };

    return {
      Identifier(node) {
        if (
          !browserGlobals.has(node.name) ||
          isTypePosition(node) ||
          !isReference(node, context.sourceCode.getScope(node)) ||
          isDeclaredLocally(node.name, context.sourceCode.getScope(node))
        ) {
          return;
        }

        const { parent } = node;

        if (
          (parent.type === "MemberExpression" &&
            (parent.object === node || (parent.property === node && !parent.computed))) ||
          (parent.type === "Property" &&
            parent.key === node &&
            !parent.computed &&
            !parent.shorthand) ||
          (parent.type === "UnaryExpression" && parent.operator === "typeof")
        ) {
          return;
        }

        report(node, node.name);
      },
      MemberExpression(node) {
        const scope = context.sourceCode.getScope(node);

        if (
          node.object.type === "Identifier" &&
          browserGlobals.has(node.object.name) &&
          !isDeclaredLocally(node.object.name, scope)
        ) {
          report(node.object, node.object.name);

          return;
        }

        const property = staticPropertyName(node);

        if (
          property !== undefined &&
          browserGlobals.has(property) &&
          resolvesGlobalObject(node.object, scope, context)
        ) {
          report(node.property, property);
        }
      },
      VariableDeclarator(node) {
        if (
          node.id.type !== "ObjectPattern" ||
          node.init === null ||
          !resolvesGlobalObject(node.init, context.sourceCode.getScope(node), context)
        ) {
          return;
        }

        for (const property of node.id.properties) {
          if (property.type !== "Property") {
            continue;
          }

          const name = staticPropertyKeyName(property);

          if (name !== undefined && browserGlobals.has(name)) {
            report(property.key, name);
          }
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Keep browser-only globals in the browser bundle: apps/web, apps/landing, @reeve/ui and the desktop preload.",
    },
    messages: {
      browserGlobal:
        "{{name}} exists only in a browser. The engine, the server, the CLI and the desktop main process run in Node without it, so this throws at runtime. Fix: move the code into `apps/web/src`, or pass the value in from the browser.",
    },
    type: "problem",
  },
});

export default definePlugin({
  meta: { name: "rat-stack-boundaries" },
  rules: {
    "no-browser-globals-on-server": noBrowserGlobalsOnServer,
    "no-browser-server-imports": noBrowserServerImports,
    "no-cross-layer-imports": noCrossLayerImports,
    "no-feature-transport": noFeatureTransport,
    "no-hand-rolled-surface": noHandRolledSurface,
  },
});
