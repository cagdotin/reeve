import { WebContentsView } from "electron";
import type { Problem } from "./backend.ts";
import { ANSWERS, problemPage } from "./problem.ts";

interface Answers {
  readonly retry: () => void;
  readonly quit: () => void;
}

const hiders = new WeakMap<Electron.BrowserWindow, () => void>();

const waitingToFocus = new WeakMap<Electron.BrowserWindow, () => void>();

const focusOnceActive = (window: Electron.BrowserWindow, page: Electron.WebContents) => {
  waitingToFocus.get(window)?.();
  if (window.isFocused()) {
    page.focus();
    return;
  }
  const focus = () => {
    waitingToFocus.delete(window);
    page.focus();
  };
  window.once("focus", focus);
  waitingToFocus.set(window, () => {
    waitingToFocus.delete(window);
    window.off("focus", focus);
  });
};

export const hasProblem = (window: Electron.BrowserWindow) => hiders.has(window);

export const hideProblem = (window: Electron.BrowserWindow) => {
  hiders.get(window)?.();
};

export const showProblem = (
  window: Electron.BrowserWindow,
  problem: Problem,
  answers: Answers,
): Promise<void> => {
  hideProblem(window);
  const view = new WebContentsView({
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const page = view.webContents;
  const fill = () => {
    const { width, height } = window.contentView.getBounds();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  const closed = () => {
    hiders.delete(window);
    page.close();
  };
  hiders.set(window, () => {
    window.off("resize", fill);
    window.off("closed", closed);
    window.contentView.removeChildView(view);
    closed();
    focusOnceActive(window, window.webContents);
  });
  window.on("resize", fill);
  window.once("closed", closed);
  page.setWindowOpenHandler(() => ({ action: "deny" }));
  page.on("will-navigate", (event, url) => {
    event.preventDefault();
    if (url === ANSWERS.retry) {
      answers.retry();
    } else if (url === ANSWERS.quit) {
      answers.quit();
    }
  });
  page.once("did-finish-load", () => {
    if (window.webContents.getURL() === "") {
      window.show();
    }
    focusOnceActive(window, page);
  });
  fill();
  window.contentView.addChildView(view);
  return page.loadURL(problemPage(problem));
};
