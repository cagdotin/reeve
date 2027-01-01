import { focusedElement, isFocusNowhere } from "@reeve/ui/tree";
import type { ThemeScheme } from "@reeve/ui/theme";
import { stageSheets } from "./sheets.ts";

const TAG = "reeve-stage";

const PHONE_BELOW = "48rem";

interface Scrolled {
  readonly top: number;
  readonly left: number;
}

const rulerOf = (length: string) => {
  const ruler = document.createElement("div");
  ruler.className = "ruler";
  ruler.style.width = length;
  return ruler;
};

const stageElement = () => {
  if (customElements.get(TAG) === undefined) {
    customElements.define(
      TAG,
      class extends HTMLElement {
        connectedCallback() {
          this.dispatchEvent(new Event("connected"));
        }

        disconnectedCallback() {
          this.dispatchEvent(new Event("disconnected"));
        }
      },
    );
  }
  return document.createElement(TAG);
};

const isShown = (popup: Element) => popup.matches(":popover-open");

export const stageIn = (element: HTMLElement, scheme: ThemeScheme) => {
  const stop = new AbortController();
  const listening = { signal: stop.signal };
  const captured = { capture: true, signal: stop.signal };
  const { documentWide, own } = stageSheets();
  const host = stageElement();
  host.style.height = "100%";
  const shadow = host.attachShadow({ mode: "open" });
  const box = document.createElement("div");
  const root = document.createElement("div");
  box.className = "reeve";
  root.className = "h-full";
  const ruler = rulerOf(PHONE_BELOW);
  box.append(root, ruler);
  shadow.append(box);
  shadow.adoptedStyleSheets = [own];
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, documentWide];

  const now = { width: 0, height: 0, inside: false, scheme };
  const scrolled = new Map<Element, Scrolled>();
  const popups = new Set<HTMLElement>();
  const changes = new EventTarget();

  const place = () => {
    const { bottom, height, left, right, top, width } = host.getBoundingClientRect();
    const { clientHeight, clientWidth } = document.documentElement;
    if (width === 0 || height === 0) {
      return;
    }
    now.width = width;
    now.height = height;
    const edges = {
      height,
      top,
      right: clientWidth - right,
      bottom: clientHeight - bottom,
      left,
    };
    for (const [edge, pixels] of Object.entries(edges)) {
      box.style.setProperty(`--window-${edge}`, `${pixels}px`);
    }
    changes.dispatchEvent(new Event("change"));
  };

  const comeBack = () => {
    for (const [scroller, { left, top }] of scrolled) {
      if (scroller.isConnected) {
        scroller.scrollTo({ left, top, behavior: "instant" });
      } else {
        scrolled.delete(scroller);
      }
    }
    for (const popup of popups) {
      if (popup.isConnected && popup.hasAttribute("popover") && !isShown(popup)) {
        popup.showPopover();
      }
    }
  };

  const wear = (next: ThemeScheme) => {
    now.scheme = next;
    box.classList.toggle("dark", next === "dark");
    changes.dispatchEvent(new Event("change"));
  };

  const sizes = new ResizeObserver(place);

  shadow.addEventListener(
    "scroll",
    ({ target }) => {
      if (target instanceof Element && host.isConnected) {
        scrolled.set(target, { top: target.scrollTop, left: target.scrollLeft });
      }
    },
    captured,
  );
  shadow.addEventListener(
    "beforetoggle",
    (event) => {
      if (event instanceof ToggleEvent && event.target instanceof HTMLElement) {
        if (event.newState === "open") {
          place();
          popups.add(event.target);
        } else {
          popups.delete(event.target);
        }
      }
    },
    captured,
  );
  for (const type of ["pointerdown", "focusin"] as const) {
    document.addEventListener(
      type,
      (event) => {
        now.inside = event.composedPath().includes(shadow);
      },
      captured,
    );
  }
  globalThis.addEventListener("resize", place, listening);
  document.addEventListener("scroll", place, { ...captured, passive: true });

  element.append(host);
  host.addEventListener(
    "connected",
    () => {
      place();
      comeBack();
    },
    listening,
  );
  host.addEventListener(
    "disconnected",
    () => {
      now.inside = false;
    },
    listening,
  );
  wear(scheme);
  place();
  sizes.observe(host);
  sizes.observe(ruler);

  const hasFocus = () => {
    const focused = focusedElement();
    return isFocusNowhere() ? now.inside : focused !== null && shadow.contains(focused);
  };

  return {
    box,
    hasFocus,
    isDark: () => now.scheme === "dark",
    isPhone: () => now.width < ruler.offsetWidth,
    onChange: (listener: () => void) => {
      changes.addEventListener("change", listener);
      return () => {
        changes.removeEventListener("change", listener);
      };
    },
    root,
    shadow,
    wear,
    width: () => now.width,
    remove: () => {
      stop.abort();
      sizes.disconnect();
      host.remove();
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (sheet) => sheet !== documentWide,
      );
    },
  };
};

export type Stage = ReturnType<typeof stageIn>;
