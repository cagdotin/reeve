import { WebContentsView } from "electron";
import type { Problem } from "./backend.ts";
import { ANSWERS, problemPage } from "./problem.ts";

interface Answers {
  readonly retry: () => void;
  readonly quit: () => void;
}

const hiders = new WeakMap<Electron.BrowserWindow, () => void>();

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
    window.webContents.focus();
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
    page.focus();
  });
  fill();
  window.contentView.addChildView(view);
  return page.loadURL(problemPage(problem));
};
