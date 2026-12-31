// @effect-diagnostics asyncFunction:off -- Playwright's browser API is Promise-only.
import type { Page } from "playwright-core";
import { expectCount, expectEventually } from "../src/fixtures.ts";

const inspectPage = () => {
  const LEAST_CONTRAST = 4.5;
  const SMALL_PADDINGS = new Set(["0px", "4px"]);
  const DISABLED =
    "[disabled], [aria-disabled='true'], [data-disabled]:not([data-disabled='false'])";

  const main = document.querySelector("main");
  const frame = main?.closest('[data-slot="scroll-area-viewport"]');
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!main || !frame || !context) {
    throw new Error("Expected a main element inside the page's scroller, and a 2D canvas");
  }
  const range = document.createRange();

  for (const animation of document.getAnimations()) {
    if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
      animation.finish();
    }
  }

  const paints = new Map<string, { readonly rgb: readonly number[]; readonly alpha: number }>();
  const painted = (color: string) => {
    const known = paints.get(color);
    if (known !== undefined) {
      return known;
    }
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data;
    const paint = { rgb: [r, g, b], alpha: alpha / 255 };
    paints.set(color, paint);
    return paint;
  };
  const over = (paper: readonly number[], color: string, opacity: number) => {
    const { alpha, rgb } = painted(color);
    const cover = alpha * opacity;
    return rgb.map((channel, at) => channel * cover + (paper[at] ?? 0) * (1 - cover));
  };
  const upFrom = (element: Element): Element[] =>
    element.parentElement === null ? [element] : [element, ...upFrom(element.parentElement)];

  const wordsOf = (element: Element) => {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      return { text: element.value.trim(), box: element.getBoundingClientRect() };
    }
    const own = [...element.childNodes].filter(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() !== "",
    );
    range.setStartBefore(own[0] ?? element);
    range.setEndAfter(own.at(-1) ?? element);
    return {
      text: own.map((node) => node.textContent?.trim()).join(" "),
      box: range.getBoundingClientRect(),
    };
  };
  const shown = [...document.body.querySelectorAll("*")].flatMap((element) => {
    const { box, text } = wordsOf(element);
    const { height, width } = element.getBoundingClientRect();
    const isShown =
      text !== "" &&
      Math.min(box.width, box.height, width, height) > 1 &&
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    return isShown ? [{ element, box, text: text.slice(0, 40) }] : [];
  });

  interface Backdrop {
    readonly paper: readonly number[];
    readonly opacity: number;
  }
  const backdrops = new Map<Element, Backdrop>();
  const backdropOf = (element: Element): Backdrop => {
    const known = backdrops.get(element);
    if (known !== undefined) {
      return known;
    }
    const below =
      element.parentElement === null
        ? { paper: [255, 255, 255], opacity: 1 }
        : backdropOf(element.parentElement);
    const style = getComputedStyle(element);
    const opacity = below.opacity * Number(style.opacity);
    const backdrop = { paper: over(below.paper, style.backgroundColor, opacity), opacity };
    backdrops.set(element, backdrop);
    return backdrop;
  };
  const contrast = (element: Element) => {
    const { opacity, paper } = backdropOf(element);
    const { color, fill } = getComputedStyle(element);
    const ink = over(paper, element instanceof SVGElement ? fill : color, opacity);
    const [dim = 0, bright = 0] = [ink, paper]
      .map((rgb) => {
        const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      })
      .toSorted((a, b) => a - b);
    return (bright + 0.05) / (dim + 0.05);
  };
  const isExempt = (element: Element) =>
    element.closest(`[aria-hidden='true'], ${DISABLED}`) !== null ||
    (element.closest("label")?.querySelector(DISABLED) ?? null) !== null;

  const edges = frame.getBoundingClientRect();
  const isWithinReach = (element: Element) =>
    upFrom(element).some((layer) => {
      const { overflowX, textOverflow } = getComputedStyle(layer);
      const givesWay = ["auto", "scroll"].includes(overflowX) || textOverflow === "ellipsis";
      return givesWay && layer !== frame && frame.contains(layer);
    });

  const laidOutIn = (element: Element): Element[] =>
    [...element.children].flatMap((child) => {
      if (getComputedStyle(child).display === "contents") {
        return laidOutIn(child);
      }
      const { height, width } = child.getBoundingClientRect();
      return Math.min(height, width) > 1 ? [child] : [];
    });
  const wrappersFrom = (element: Element | undefined): Element[] => {
    if (element === undefined || element.matches("a, button, input, table, svg")) {
      return [];
    }
    const { backgroundColor, borderWidth, boxShadow } = getComputedStyle(element);
    const isCard =
      painted(backgroundColor).alpha > 0 || borderWidth !== "0px" || boxShadow !== "none";
    return isCard ? [] : [element, ...wrappersFrom(laidOutIn(element)[0])];
  };
  const hasGutter = getComputedStyle(main).paddingLeft !== "0px";

  return {
    cutOff: [
      ...(frame.scrollWidth > frame.clientWidth
        ? [`the page scrolls sideways: ${frame.scrollWidth} in ${frame.clientWidth}`]
        : []),
      ...shown.flatMap(({ box, element, text }) => {
        const isPastAnEdge = box.left < edges.left - 1 || box.right > edges.right + 1;
        return main.contains(element) && isPastAnEdge && !isWithinReach(element) ? [text] : [];
      }),
    ],
    faint: shown.flatMap(({ element, text }) => {
      const ratio = contrast(element);
      return ratio < LEAST_CONTRAST && !isExempt(element) ? [`${ratio.toFixed(2)}:1 ${text}`] : [];
    }),
    stackedPadding: (hasGutter ? wrappersFrom(laidOutIn(main)[0]) : []).flatMap((element) => {
      const { paddingLeft, paddingRight, paddingTop } = getComputedStyle(element);
      const paddings = [paddingTop, paddingRight, paddingLeft];
      return paddings.every((padding) => SMALL_PADDINGS.has(padding))
        ? []
        : [`${element.tagName} ${element.getAttribute("class")}: ${paddings.join(" ")}`];
    }),
  };
};

type Theme = "light" | "dark";

const showTheme = async (page: Page, theme: Theme) => {
  await page.emulateMedia({ colorScheme: theme });
  await expectCount(page.locator("html.dark"), theme === "dark" ? 1 : 0);
};

export const expectLooksRight = async (page: Page, theme: Theme) => {
  await showTheme(page, theme);
  await expectEventually(() => page.evaluate(inspectPage), {
    cutOff: [],
    faint: [],
    stackedPadding: [],
  });
};

export const expectNothingCutOff = async (page: Page) => {
  await expectEventually(async () => {
    const { cutOff } = await page.evaluate(inspectPage);
    return cutOff;
  }, []);
};

export const expectWordsReadIn = async (page: Page, theme: Theme) => {
  await showTheme(page, theme);
  await expectEventually(async () => {
    const { faint } = await page.evaluate(inspectPage);
    return faint;
  }, []);
};
