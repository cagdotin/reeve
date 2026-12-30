import { defaultHome } from "@reeve/engine";
import { DEFAULT_PORT } from "@reeve/server";
import { BrowserWindow, app, dialog, ipcMain, session, shell } from "electron";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startBackend } from "./backend.ts";
import type { Problem } from "./backend.ts";
import { ANSWERS, problemPage } from "./problem.ts";
import { isInstalled, linkCli } from "./cli-link.ts";

const devUrl = process.env.REEVE_DEV_URL;

const home = defaultHome(process.env, homedir());

type View =
  | { readonly kind: "waiting" }
  | { readonly kind: "app"; readonly url: string }
  | {
      readonly kind: "problem";
      readonly problem: Problem;
      readonly answer: (retry: boolean) => void;
    };

let view: View = { kind: "waiting" };

const webDir = () =>
  app.isPackaged
    ? join(process.resourcesPath, "web")
    : fileURLToPath(new URL("../../web/dist", import.meta.url));

const devIcon = app.isPackaged
  ? undefined
  : fileURLToPath(new URL("../build/icon.png", import.meta.url));

const waitFor = async (url: string) => {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      await fetch(url);

      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
};

const trafficLightPosition = { x: 16, y: 13 };

ipcMain.handle("reeve:is-full-screen", (event) =>
  Boolean(BrowserWindow.fromWebContents(event.sender)?.isFullScreen()),
);

ipcMain.handle("reeve:pick-folder", async (event, defaultPath: unknown) => {
  const window = BrowserWindow.fromWebContents(event.sender);

  const options = {
    title: "Choose a folder",
    buttonLabel: "Choose",
    properties: ["openDirectory", "createDirectory"] as ("openDirectory" | "createDirectory")[],
    ...(typeof defaultPath === "string" ? { defaultPath } : {}),
  };

  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);

  return result.canceled ? null : (result.filePaths[0] ?? null);
});

ipcMain.handle("reeve:show-folder", async (_event, folder: unknown) => {
  if (typeof folder !== "string" || !folder.startsWith("/")) {
    return;
  }

  await shell.openPath(folder);
});

const render = async (window: BrowserWindow) => {
  if (view.kind === "waiting") {
    return;
  }

  if (view.kind === "problem") {
    await window.loadURL(problemPage(view.problem));

    return;
  }

  const target = new URL(devUrl ?? view.url);
  const shown = URL.parse(window.webContents.getURL());

  if (shown?.origin === target.origin) {
    return;
  }

  if (devUrl !== undefined) {
    await waitFor(devUrl);
  }

  const route = shown?.protocol === "http:" ? shown.pathname + shown.search + shown.hash : "/";

  await window.loadURL(new URL(route, target).href);
};

const show = (next: View) => {
  view = next;

  for (const window of BrowserWindow.getAllWindows()) {
    void render(window);
  }
};

const createWindow = () => {
  const mac = process.platform === "darwin";

  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 500,
    title: "reeve",
    ...(devIcon !== undefined && !mac ? { icon: devIcon } : {}),
    ...(mac ? { titleBarStyle: "hidden" as const, trafficLightPosition } : {}),
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: fileURLToPath(new URL("preload.cjs", import.meta.url)),
    },
  });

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
    void shell.openExternal(url);

    return { action: "deny" };
  });
  window.webContents.on("will-prevent-unload", (event) => {
    const leave = dialog.showMessageBoxSync(window, {
      type: "question",
      message: "Leave without saving your changes?",
      detail: "An editor in reeve has changes that are not saved yet.",
      buttons: ["Keep editing", "Discard changes"],
      defaultId: 0,
      cancelId: 0,
    });

    if (leave === 1) {
      event.preventDefault();
    }
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (view.kind === "problem" && (url === ANSWERS.retry || url === ANSWERS.quit)) {
      event.preventDefault();
      view.answer(url === ANSWERS.retry);

      return;
    }

    if (view.kind === "app" && new URL(url).origin !== new URL(devUrl ?? view.url).origin) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  void render(window);
};

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();

    if (window === undefined) {
      return;
    }

    if (window.isMinimized()) {
      window.restore();
    }

    window.focus();
  });

  const bundle = resolve(process.execPath, "../../..");

  if (app.isPackaged && isInstalled(bundle, homedir())) {
    void linkCli(bundle, homedir()).catch((error: unknown) => {
      console.error(`Linking reeve failed: ${String(error)}`);
    });
  }

  process.on("SIGTERM", () => {
    app.quit();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  const backend = startBackend({
    home,
    port: Number(process.env.REEVE_PORT ?? DEFAULT_PORT),
    webDir: webDir(),
    script: fileURLToPath(new URL("server.mjs", import.meta.url)),
    onServer: (url) => {
      console.log(`reeve server on ${url}`);
      show({ kind: "app", url });
    },
    onProblem: (problem) => {
      console.error(`${problem.title}: ${problem.detail}`);

      return new Promise((answer) => {
        show({ kind: "problem", problem, answer });
      });
    },
  });

  void backend.running.then((keepGoing) => {
    if (!keepGoing) {
      app.quit();
    }
  });

  let stopped = false;
  app.on("before-quit", (event) => {
    if (stopped) {
      return;
    }

    event.preventDefault();
    void backend.stop().finally(() => {
      stopped = true;
      setTimeout(() => {
        app.quit();
      }, 0);
    });
  });

  void app.whenReady().then(async () => {
    if (devIcon !== undefined) {
      app.dock?.setIcon(devIcon);
    }

    await session.defaultSession.clearCache();
    createWindow();
  });
} else {
  app.quit();
}
