import type { Step } from "./step.ts";

export interface ReeveDesktopBridge {
  readonly isDesktop: true;
  readonly platform: string;
  readonly isFullScreen: () => Promise<boolean>;
  readonly onFullScreenChange: (listener: (fullScreen: boolean) => void) => () => void;
  readonly onStep: (listener: (step: Step) => void) => () => void;
  readonly pickFolder: (defaultPath?: string) => Promise<string | null>;
  readonly showFolder: (folder: string) => Promise<void>;
}

declare global {
  interface Window {
    readonly reeve?: ReeveDesktopBridge;
  }
}
