import { BrowserWindow, Menu } from "electron";
import type { MenuItemConstructorOptions } from "electron";

const isMac = process.platform === "darwin";

const step = (
  label: string,
  accelerator: string,
  to: "back" | "forward",
): MenuItemConstructorOptions => ({
  label,
  accelerator,
  click: () => {
    BrowserWindow.getFocusedWindow()?.webContents.send("reeve:step", to);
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
