const bridge = typeof window === "undefined" ? undefined : window.reeve;

const isDesktopMac = bridge?.isDesktop === true && bridge.platform === "darwin";

export const desktop = bridge;

const setFullScreen = (on: boolean) =>
  document.documentElement.toggleAttribute("data-fullscreen", on);

export const initDesktopChrome = () => {
  if (!bridge || !isDesktopMac) {
    return;
  }

  document.documentElement.dataset.desktop = "mac";
  bridge.onFullScreenChange(setFullScreen);
  void bridge.isFullScreen().then(setFullScreen);
};
