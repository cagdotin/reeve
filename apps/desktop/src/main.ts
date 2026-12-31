import { NodeServices } from "@effect/platform-node";
import { defaultHome } from "@reeve/engine";
import { DEFAULT_PORT } from "@reeve/server";
import { Console, Duration, Effect, Fiber, Option, Path, Schedule, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { BrowserWindow, app, dialog, ipcMain, session, shell } from "electron";
import type { BrowserWindowConstructorOptions, OpenDialogOptions } from "electron";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { runBackend } from "./backend.ts";
import type { Problem } from "./backend.ts";
import { hideProblem, showProblem } from "./problem-view.ts";
import { isInstalled, linkCli } from "./cli-link.ts";

const devUrl = process.env.REEVE_DEV_URL;

const port = Number(process.env.REEVE_PORT ?? DEFAULT_PORT);

const home = defaultHome(process.env, homedir());

type View =
  | { readonly kind: "waiting" }
  | { readonly kind: "app"; readonly url: string }
  | {
      readonly kind: "problem";
      readonly problem: Problem;
      readonly retry: () => void;
    };

const inBackground = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.runFork(effect.pipe(Effect.tapCause((cause) => Console.error(cause))));

const devIcon = app.isPackaged
  ? undefined
  : fileURLToPath(new URL("../build/icon.png", import.meta.url));

const waitFor = (url: string) =>
  HttpClient.get(url).pipe(
    Effect.retry({ times: 99, schedule: Schedule.spaced(Duration.millis(200)) }),
    Effect.ignore,
    Effect.provide(FetchHttpClient.layer),
  );

const trafficLightPosition = { x: 16, y: 13 };

ipcMain.handle("reeve:is-full-screen", (event) =>
  Boolean(BrowserWindow.fromWebContents(event.sender)?.isFullScreen()),
);

const decodeText = Schema.decodeUnknownOption(Schema.String);

const pickFolder = Effect.fn("Desktop.pickFolder")(function* pickFolder(
  window: Electron.BrowserWindow | null,
  defaultPath: Option.Option<string>,
) {
  const options: OpenDialogOptions = {
    title: "Choose a folder",
    buttonLabel: "Choose",
    properties: ["openDirectory", "createDirectory"],
  };
  if (Option.isSome(defaultPath)) {
    options.defaultPath = defaultPath.value;
  }
  const result = yield* Effect.promise(() =>
    window === null ? dialog.showOpenDialog(options) : dialog.showOpenDialog(window, options),
  );
  return result.canceled ? null : (result.filePaths[0] ?? null);
});

ipcMain.handle("reeve:pick-folder", (event, defaultPath) =>
  Effect.runPromise(
    pickFolder(BrowserWindow.fromWebContents(event.sender), decodeText(defaultPath)),
  ),
);

const showFolder = (folder: Option.Option<string>) =>
  Option.isSome(folder) && folder.value.startsWith("/")
    ? Effect.promise(() => shell.openPath(folder.value)).pipe(Effect.asVoid)
    : Effect.void;

ipcMain.handle("reeve:show-folder", (_event, folder) =>
  Effect.runPromise(showFolder(decodeText(folder))),
);

class LoadRefused extends Schema.TaggedError<LoadRefused, { readonly brand: unique symbol }>()(
  "LoadRefused",
  { cause: Schema.Defect() },
) {}

const load = (loading: () => Promise<void>) =>
  Effect.tryPromise({ try: loading, catch: (cause) => new LoadRefused({ cause }) }).pipe(
    Effect.catchTag("LoadRefused", ({ cause }) =>
      Console.error(`A page did not load: ${String(cause)}`),
    ),
  );

const failedToLoad = new WeakSet<Electron.BrowserWindow>();

const render = Effect.fn("Desktop.render")(function* render(
  window: Electron.BrowserWindow,
  view: View,
) {
  if (view.kind === "waiting") {
    return;
  }
  if (view.kind === "problem") {
    const { problem, retry } = view;
    yield* load(() =>
      showProblem(window, problem, {
        retry,
        quit: () => {
          app.quit();
        },
      }),
    );
    return;
  }
  hideProblem(window);
  const shown = URL.parse(window.webContents.getURL());
  const target = new URL(devUrl ?? view.url);
  if (shown?.origin === target.origin && !failedToLoad.has(window)) {
    return;
  }
  if (devUrl !== undefined) {
    yield* waitFor(devUrl);
  }
  const route = shown?.protocol === "http:" ? shown.pathname + shown.search + shown.hash : "/";
  failedToLoad.delete(window);
  yield* load(() => window.loadURL(new URL(route, target).href));
});

const windowOptions = (): BrowserWindowConstructorOptions => {
  const options: BrowserWindowConstructorOptions = {
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 500,
    title: "reeve",
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: fileURLToPath(new URL("preload.cjs", import.meta.url)),
    },
  };
  if (process.platform === "darwin") {
    return { ...options, titleBarStyle: "hidden", trafficLightPosition };
  }
  return devIcon === undefined ? options : { ...options, icon: devIcon };
};

const ABORTED = -3;

const makeWindows = () => {
  let view: View = { kind: "waiting" };
  const show = (next: View) => {
    view = next;
    for (const window of BrowserWindow.getAllWindows()) {
      inBackground(render(window, view));
    }
  };

  const create = () => {
    const window = new BrowserWindow(windowOptions());
    window.once("ready-to-show", () => {
      window.show();
    });
    window.on("enter-full-screen", () => {
      window.webContents.send("reeve:full-screen", true);
    });
    window.on("leave-full-screen", () => {
      window.webContents.send("reeve:full-screen", false);
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
      inBackground(Effect.promise(() => shell.openExternal(url)));
      return { action: "deny" };
    });
    window.webContents.on("will-prevent-unload", (event) => {
      const moved =
        view.kind === "app" &&
        URL.parse(window.webContents.getURL())?.origin !== new URL(devUrl ?? view.url).origin;
      const leave = dialog.showMessageBoxSync(window, {
        type: "question",
        message: "Leave without saving your changes?",
        detail: moved
          ? "The reeve server this page came from is gone, and another one runs. The page has to load again before it can save."
          : "An editor in reeve has changes that are not saved yet.",
        buttons: ["Keep editing", "Discard changes"],
        defaultId: 0,
        cancelId: 0,
      });
      if (leave === 1) {
        event.preventDefault();
      }
    });
    window.webContents.on("did-fail-load", (_event, code, _reason, url, isMainFrame) => {
      if (!isMainFrame || code === ABORTED) {
        return;
      }
      failedToLoad.add(window);
      if (view.kind === "app" && URL.parse(url)?.origin !== new URL(devUrl ?? view.url).origin) {
        inBackground(render(window, view));
      }
    });
    window.webContents.on("will-navigate", (event, url) => {
      if (view.kind === "app" && new URL(url).origin !== new URL(devUrl ?? view.url).origin) {
        event.preventDefault();
        const withinTheMovedPage =
          new URL(url).origin === URL.parse(window.webContents.getURL())?.origin;
        inBackground(
          withinTheMovedPage ? render(window, view) : Effect.promise(() => shell.openExternal(url)),
        );
      }
    });
    inBackground(render(window, view));
  };
  return { show, create };
};

type Windows = ReturnType<typeof makeWindows>;

const focusFirstWindow = () => {
  const [window] = BrowserWindow.getAllWindows();
  if (window === undefined) {
    return;
  }
  if (window.isMinimized()) {
    window.restore();
  }
  window.focus();
};

const linkShippedCli = Effect.gen(function* linkShippedCli() {
  const path = yield* Path.Path;
  const bundle = path.resolve(process.execPath, "../../..");
  if (app.isPackaged && (yield* isInstalled(bundle, homedir()))) {
    yield* linkCli(bundle, homedir()).pipe(
      Effect.catchTag("PlatformError", (error) =>
        Console.error(`Linking reeve failed: ${String(error)}`),
      ),
    );
  }
});

const serve = Effect.fnUntraced(function* serve(windows: Windows) {
  const path = yield* Path.Path;
  return yield* runBackend({
    home,
    port,
    webDir: app.isPackaged
      ? path.join(process.resourcesPath, "web")
      : fileURLToPath(new URL("../../web/dist", import.meta.url)),
    binary: process.execPath,
    script: fileURLToPath(new URL("server.mjs", import.meta.url)),
    onServer: (url) =>
      Console.log(`reeve server on ${url}`).pipe(
        Effect.andThen(
          Effect.sync(() => {
            windows.show({ kind: "app", url });
          }),
        ),
      ),
    onProblem: (problem) =>
      Console.error(`${problem.title}: ${problem.detail}`).pipe(
        Effect.andThen(
          Effect.callback((resume: (retried: Effect.Effect<void>) => void) => {
            windows.show({
              kind: "problem",
              problem,
              retry: () => {
                resume(Effect.void);
              },
            });
          }),
        ),
      ),
  });
});

const openFirstWindow = Effect.fnUntraced(function* openFirstWindow(windows: Windows) {
  yield* Effect.promise(() => app.whenReady());
  if (devIcon !== undefined) {
    app.dock?.setIcon(devIcon);
  }
  yield* Effect.promise(() => session.defaultSession.clearCache());
  windows.create();
});

const quitAfterStopping = (backend: Fiber.Fiber<void>) => {
  let stopped = false;
  app.on("before-quit", (event) => {
    if (stopped) {
      return;
    }
    event.preventDefault();
    inBackground(
      Fiber.interrupt(backend).pipe(
        Effect.andThen(Effect.sleep(Duration.millis(1))),
        Effect.andThen(
          Effect.sync(() => {
            stopped = true;
            app.quit();
          }),
        ),
      ),
    );
  });
};

if (app.requestSingleInstanceLock()) {
  const windows = makeWindows();
  app.on("second-instance", focusFirstWindow);
  process.on("SIGTERM", () => {
    app.quit();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  inBackground(linkShippedCli.pipe(Effect.provide(NodeServices.layer)));
  const backend = inBackground(serve(windows).pipe(Effect.provide(NodeServices.layer)));
  quitAfterStopping(backend);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      windows.create();
    }
  });
  inBackground(openFirstWindow(windows));
} else {
  app.quit();
}
