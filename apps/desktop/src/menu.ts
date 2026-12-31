import { BrowserWindow, Menu } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import { hasProblem } from "./problem-view.ts";

const isMac = process.platform === "darwin";

const step = (
  label: string,
  accelerator: string,
  to: "back" | "forward",
): MenuItemConstructorOptions => ({
  label,
  accelerator,
  click: () => {
    const window = BrowserWindow.getFocusedWindow();
    if (window !== null && !hasProblem(window)) {
      window.webContents.send("reeve:step", to);
    }
  },
});

export const installMenu = () => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: "appMenu" } as const] : []),
      { role: "fileMenu" },
      { role: "editMenu" },
      { role: "viewMenu" },
      {
        label: "History",
        submenu: [
          step("Back", isMac ? "Cmd+[" : "Alt+Left", "back"),
          step("Forward", isMac ? "Cmd+]" : "Alt+Right", "forward"),
        ],
      },
      { role: "windowMenu" },
    ]),
  );
};
