import { useEffect, useLayoutEffect, useRef } from "react";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest("input, textarea, select, [role=combobox]") !== null);

export const overlayOpen = () =>
  document.querySelector(
    "[role=dialog][data-open], [role=alertdialog][data-open], [role=menu][data-open], [role=listbox]",
  ) !== null;

export const useHotkeys = (bindings: Record<string, (event: KeyboardEvent) => boolean | void>) => {
  const ref = useRef(bindings);
  useLayoutEffect(() => {
    ref.current = bindings;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) {
        return;
      }

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod) {
        const handler = ref.current[`mod+${key}`];

        if (handler && handler(event) !== false) {
          event.preventDefault();
        }

        return;
      }

      if (event.altKey || isTyping(event.target) || overlayOpen()) {
        return;
      }

      const handler = ref.current[key];

      if (handler) {
        event.preventDefault();
        handler(event);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);
};
