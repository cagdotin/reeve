import { contextBridge, ipcRenderer } from "electron";
import type { IpcRendererEvent } from "electron";

contextBridge.exposeInMainWorld("reeve", {
  isDesktop: true,
  platform: process.platform,
  isFullScreen: (): Promise<boolean> => ipcRenderer.invoke("reeve:is-full-screen"),
  pickFolder: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke("reeve:pick-folder", defaultPath),
  showFolder: (folder: string): Promise<void> => ipcRenderer.invoke("reeve:show-folder", folder),
  onFullScreenChange: (listener: (fullScreen: boolean) => void) => {
    const handler = (_event: IpcRendererEvent, fullScreen: boolean) => {
      listener(fullScreen);
    };
    ipcRenderer.on("reeve:full-screen", handler);
    return () => {
      ipcRenderer.removeListener("reeve:full-screen", handler);
    };
  },
  onStep: (listener: (step: "back" | "forward") => void) => {
    const handler = (_event: IpcRendererEvent, step: "back" | "forward") => {
      listener(step);
    };
    ipcRenderer.on("reeve:step", handler);
    return () => {
      ipcRenderer.removeListener("reeve:step", handler);
    };
  },
});
