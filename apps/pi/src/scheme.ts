import { useSyncExternalStore } from "react";
import type { ThemeScheme } from "./reeve-page.d.ts";

const DARK = "(prefers-color-scheme: dark)";

const watchScheme = (changed: () => void) => {
  const device = matchMedia(DARK);
  const choice = new MutationObserver(changed);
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
  const { colorScheme } = document.documentElement.dataset;
  if (colorScheme === "light" || colorScheme === "dark") {
    return colorScheme;
  }
  return matchMedia(DARK).matches ? "dark" : "light";
};

export const useScheme = () => useSyncExternalStore(watchScheme, schemeNow);
