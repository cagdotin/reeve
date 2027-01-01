import { useSyncExternalStore } from "react";
import type { ThemeScheme } from "./reeve-page.d.ts";

const DARK = "(prefers-color-scheme: dark)";

const watchScheme = (changed: () => void) => {
  const device = matchMedia(DARK);
  const choice = new MutationObserver(changed);
  // oxlint-disable-next-line rat-stack-boundaries/no-browser-globals-on-server -- this file runs in Pi's page.
  choice.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-color-scheme"],
  });
  device.addEventListener("change", changed);
  return () => {
    choice.disconnect();
    device.removeEventListener("change", changed);
  };
};

const schemeNow = (): ThemeScheme => {
  // oxlint-disable-next-line rat-stack-boundaries/no-browser-globals-on-server -- this file runs in Pi's page.
  const { colorScheme } = document.documentElement.dataset;
  if (colorScheme === "light" || colorScheme === "dark") {
    return colorScheme;
  }
  return matchMedia(DARK).matches ? "dark" : "light";
};

export const useScheme = () => useSyncExternalStore(watchScheme, schemeNow);
