"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import type {
  ComponentProps,
  Context,
  KeyboardEvent,
  MouseEvent,
  ReactElement,
  ReactNode,
  RefObject,
} from "react";
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useComposerEditor } from "@landing/hooks/use-composer-editor";
import type {
  ComposerEditorController,
  ComposerItemValue,
  ComposerQuery,
  ComposerValue,
  UseComposerEditorOptions,
} from "@landing/hooks/use-composer-editor";

type ComposerEditorOptions = Omit<UseComposerEditorOptions, "value" | "onValueChange"> & {
  value?: ComposerValue | undefined;
  defaultValue?: ComposerValue | undefined;
  onValueChange?: UseComposerEditorOptions["onValueChange"] | undefined;
  name?: string | undefined;
  getSuggestionsAnnouncement?: ((count: number) => string) | undefined;
};

type ComposerContextValue = ComposerEditorController & { reset: () => void };

const ComposerEditorContext: Context<ComposerContextValue | null> =
  createContext<ComposerContextValue | null>(null);

const useComposerEditorContext = (): ComposerContextValue | null =>
  useContext(ComposerEditorContext);

const useComposerContext = (): Pick<
  ComposerContextValue,
  | "value"
  | "isEmpty"
  | "canSubmit"
  | "disabled"
  | "readOnly"
  | "status"
  | "submit"
  | "insertTrigger"
  | "reset"
> => {
  const context = useComposerEditorContext();

  if (!context) {
    throw new Error("useComposerContext must be used within Composer.");
  }

  const { value, isEmpty, canSubmit, disabled, readOnly, status, submit, insertTrigger, reset } =
    context;

  return {
    value,
    isEmpty,
    canSubmit,
    disabled,
    readOnly,
    status,
    submit,
    insertTrigger,
    reset,
  };
};

const useComposerAnchorContext = (): RefObject<HTMLFormElement | null> | undefined =>
  useComposerEditorContext()?.rootRef;

const emptyValue: ComposerValue = [];

const ComposerEditorProvider = ({
  value: controlledValue,
  defaultValue = emptyValue,
  onValueChange,
  getSuggestionsAnnouncement,
  children,
  ...options
}: ComposerEditorOptions & { children: ReactNode }): ReactElement => {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);

  const editor = useComposerEditor({
    ...options,
    value: controlledValue ?? uncontrolledValue,
    onValueChange: (nextValue, details) => {
      if (controlledValue === undefined) {
        setUncontrolledValue(nextValue);
      }

      onValueChange?.(nextValue, details);
    },
  });

  const reset = () => {
    editor.reset(defaultValue);
  };

  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => {
    const form = editor.rootRef.current?.closest("form");

    if (!form) {
      return (): void => undefined;
    }

    const onReset = (event: Event) => {
      queueMicrotask(() => {
        if (!event.defaultPrevented) {
          resetRef.current();
        }
      });
    };

    form.addEventListener("reset", onReset);

    return () => {
      form.removeEventListener("reset", onReset);
    };
  });

  return createElement(
    ComposerEditorContext.Provider,
    { value: { ...editor, reset } },
    createElement(
      ComposerSuggestions,
      { ...editor.suggestions, getSuggestionsAnnouncement },
      children,
    ),
  );
};

interface RegisteredItem {
  element: HTMLElement;
  disabled: boolean;
}

interface SuggestionsContextValue {
  items: readonly ComposerItemValue[];
  listId: string;
  highlightedId: string | undefined;
  inputProps: ComponentProps<"div">;
  registerItem: (id: string, item: RegisteredItem | null) => void;
  registerList: (element: HTMLElement | null) => void;
  highlightItem: (value: ComposerItemValue) => void;
  selectItem: (value: ComposerItemValue) => void;
}

const ComposerSuggestionsContext: Context<SuggestionsContextValue | null> =
  createContext<SuggestionsContextValue | null>(null);

const useComposerSuggestionsContext = (): SuggestionsContextValue | null =>
  useContext(ComposerSuggestionsContext);

const defaultAnnouncement = (count: number): string =>
  `${count} suggestion${count === 1 ? "" : "s"} available. Use the up and down arrow keys to navigate.`;

const ComposerSuggestions = ({
  enabled,
  items,
  open,
  onOpenChange,
  onItemSelect,
  getSuggestionsAnnouncement = defaultAnnouncement,
  submitOnEmptySuggestions,
  children,
}: {
  enabled: boolean;
  submitOnEmptySuggestions: boolean;
  items: readonly ComposerItemValue[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onItemSelect: (item: ComposerItemValue) => void;
  getSuggestionsAnnouncement?: ((count: number) => string) | undefined;
  children?: ReactNode;
}): ReactElement => {
  const listId = useId();
  const [highlightedValue, setHighlightedValue] = useState<string>();

  const [registered, setRegistered] = useState<ReadonlyMap<string, RegisteredItem>>(
    () => new Map(),
  );

  const [listElement, registerList] = useState<HTMLElement | null>(null);

  const registerItem = useCallback((id: string, item: RegisteredItem | null) => {
    setRegistered((previous) => {
      const next = new Map(previous);

      if (item) {
        next.set(id, item);
      } else {
        next.delete(id);
      }

      return next;
    });
  }, []);

  const enabledItems = items.filter(
    (item) =>
      item.disabled !== true &&
      registered.has(item.id) &&
      registered.get(item.id)?.disabled !== true,
  );

  const highlightedId =
    enabledItems.find((item) => item.id === highlightedValue)?.id ?? enabledItems[0]?.id;

  const selectItem = (value: ComposerItemValue): void => {
    const item = enabledItems.find((item) => item.id === value.id);

    if (!open || !item) {
      return;
    }

    onItemSelect(item);
    onOpenChange(false);
    setHighlightedValue(undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (
      !open ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
      setHighlightedValue(undefined);
    } else if (event.key === "Tab" || (event.key === "Enter" && event.shiftKey)) {
      onOpenChange(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();

      if (!enabledItems.length) {
        return;
      }

      const direction = event.key === "ArrowDown" ? 1 : -1;
      const index = enabledItems.findIndex((item) => item.id === highlightedId);
      const item = enabledItems[(index + direction + enabledItems.length) % enabledItems.length];

      if (!item) {
        return;
      }

      setHighlightedValue(item.id);
      registered.get(item.id)?.element.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && !event.shiftKey) {
      if (!enabledItems.length && submitOnEmptySuggestions) {
        return;
      }

      event.preventDefault();
      const item = enabledItems.find((item) => item.id === highlightedId);

      if (item) {
        selectItem(item);
      }
    }
  };

  return createElement(
    ComposerSuggestionsContext.Provider,
    {
      value: {
        items,
        listId,
        highlightedId,
        registerItem,
        registerList,
        inputProps: {
          "aria-autocomplete": enabled ? "list" : undefined,
          "aria-haspopup": enabled ? "listbox" : undefined,
          "aria-controls": open ? listElement?.id || undefined : undefined,
          "aria-activedescendant":
            open && listElement && highlightedId !== undefined && highlightedId !== ""
              ? registered.get(highlightedId)?.element.id || undefined
              : undefined,
          onKeyDown,
        },
        highlightItem: (value) => {
          setHighlightedValue(value.id);
        },
        selectItem,
      },
    },
    createElement(
      PopoverPrimitive.Root,
      {
        open,
        onOpenChange: (nextOpen: boolean) => {
          if (!nextOpen) {
            setHighlightedValue(undefined);
          }

          onOpenChange(nextOpen);
        },
      },
      children,
      createElement(
        "span",
        {
          role: "status",
          "aria-atomic": true,
          style: {
            position: "absolute",
            width: 1,
            height: 1,
            padding: 0,
            margin: -1,
            overflow: "hidden",
            clipPath: "inset(50%)",
            whiteSpace: "nowrap",
          },
        },
        open && listElement && enabledItems.length
          ? getSuggestionsAnnouncement(enabledItems.length)
          : "",
      ),
    ),
  );
};

const useComposerItem = (value: ComposerItemValue | undefined, disabled: boolean) => {
  const suggestions = useComposerSuggestionsContext();
  const registerItem = suggestions?.registerItem;
  const id = value?.id;

  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (id !== undefined) {
        registerItem?.(id, element ? { element, disabled } : null);
      }
    },
    [id, disabled, registerItem],
  );

  const highlighted = id !== undefined && id === suggestions?.highlightedId;

  return {
    ref,
    highlighted,
    props: {
      id:
        id !== undefined && suggestions
          ? `${suggestions.listId}-${encodeURIComponent(id)}`
          : undefined,
      role: suggestions ? "option" : undefined,
      tabIndex: suggestions ? -1 : undefined,
      "aria-selected": suggestions ? highlighted : undefined,
      "aria-disabled": disabled || undefined,
      "data-highlighted": highlighted ? "" : undefined,
      "data-disabled": disabled ? "" : undefined,
      onPointerMove: () => {
        if (!disabled && value) {
          suggestions?.highlightItem(value);
        }
      },
      onClick: () => {
        if (!disabled && value) {
          suggestions?.selectItem(value);
        }
      },
      onMouseDown: (event: MouseEvent<HTMLButtonElement>) => {
        if (suggestions) {
          event.preventDefault();
        }
      },
    },
  };
};

const focusComposerInput = (event: MouseEvent<HTMLFormElement>, preventDefault: boolean): void => {
  if (event.defaultPrevented || !(event.target instanceof Element)) {
    return;
  }

  const interactive = event.target.closest(
    "button, a, input, select, textarea, label, summary, [data-slot='composer-input'], [contenteditable], [role='button'], [role='combobox'], [role='menuitem'], [tabindex]:not([tabindex='-1'])",
  );

  if (
    interactive &&
    interactive !== event.currentTarget &&
    event.currentTarget.contains(interactive)
  ) {
    return;
  }

  const input = event.currentTarget.querySelector<HTMLElement>('[data-slot="composer-input"]');

  if (!input || input.matches(":disabled, [aria-disabled='true']")) {
    return;
  }

  if (preventDefault) {
    event.preventDefault();
  }

  input.focus();
};

const useComposerInputLayout = () => {
  const editor = useComposerEditorContext();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState<HTMLElement | null>(null);
  const scheduleMeasureRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    for (const host of editor?.tokenHosts ?? []) {
      const fallback = host.previousElementSibling;

      if (fallback instanceof HTMLElement) {
        fallback.hidden = true;
      }
    }
  }, [editor?.tokenHosts]);
  useLayoutEffect(() => {
    const scroll = scrollRef.current;

    if (!scroll || !input) {
      return (): void => undefined;
    }

    const frame = scroll.closest<HTMLElement>('[data-slot="composer"]');
    const controls = new Set<HTMLElement>();
    let animationFrame: number | null = null;

    const scheduleMeasure = (): void => {
      if (animationFrame !== null) {
        return;
      }

      animationFrame = requestAnimationFrame(() => {
        animationFrame = null;
        measure();
      });
    };

    const observer = new ResizeObserver(scheduleMeasure);

    const measure = (): void => {
      if (!scroll || !input) {
        return;
      }

      const nextControls = new Set(
        frame?.querySelectorAll<HTMLElement>(
          ':scope > [data-slot="composer-actions"] > [data-slot="composer-action-group"]',
        ),
      );

      for (const control of controls) {
        if (!nextControls.has(control)) {
          observer.unobserve(control);
          controls.delete(control);
        }
      }

      for (const control of nextControls) {
        if (!controls.has(control)) {
          observer.observe(control);
          controls.add(control);
        }
      }

      const style = getComputedStyle(input);

      const lineHeight =
        Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;

      const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);

      for (const [property, value] of [
        ["--composer-line-height", `${lineHeight}px`],
        ["--composer-input-padding", `${padding}px`],
      ] as const) {
        if (scroll.style.getPropertyValue(property) !== value) {
          scroll.style.setProperty(property, value);
        }
      }

      if (!frame || frame.dataset.layout !== "adaptive" || !controls.size) {
        delete frame?.dataset.multiline;

        return;
      }

      const minRows = Number.parseFloat(style.getPropertyValue("--composer-min-rows"));

      if (minRows > 1) {
        frame.toggleAttribute("data-multiline", true);

        return;
      }

      delete frame.dataset.multiline;
      const minHeight = input.style.getPropertyValue("min-height");
      const minHeightPriority = input.style.getPropertyPriority("min-height");
      input.style.setProperty("min-height", "0px", "important");
      const contentHeight = input.scrollHeight;

      if (minHeight) {
        input.style.setProperty("min-height", minHeight, minHeightPriority);
      } else {
        input.style.removeProperty("min-height");
      }

      frame.toggleAttribute("data-multiline", contentHeight > lineHeight * 1.5 + padding);
    };

    scheduleMeasureRef.current = scheduleMeasure;
    measure();
    observer.observe(input);

    if (frame) {
      observer.observe(frame);
    }

    input.addEventListener("input", scheduleMeasure);
    window.addEventListener("resize", scheduleMeasure);
    document.fonts.addEventListener("loadingdone", scheduleMeasure);

    return () => {
      scheduleMeasureRef.current = null;

      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame);
      }

      observer.disconnect();
      input.removeEventListener("input", scheduleMeasure);
      window.removeEventListener("resize", scheduleMeasure);
      document.fonts.removeEventListener("loadingdone", scheduleMeasure);
    };
  }, [input]);
  useLayoutEffect(() => {
    scheduleMeasureRef.current?.();
  });

  return { scrollRef, inputRef: setInput };
};

export {
  type ComposerChangeDetails,
  type ComposerItemValue,
  type ComposerPart,
  type ComposerQuery,
  type ComposerTokenPart,
  type ComposerTrigger,
  type ComposerValue,
  getComposerText,
  useComposerFilter,
} from "@landing/hooks/use-composer-editor";

export type { ComposerEditorOptions };

export {
  ComposerEditorProvider,
  focusComposerInput,
  useComposerAnchorContext,
  useComposerContext,
  useComposerEditorContext,
  useComposerInputLayout,
  useComposerItem,
  useComposerSuggestionsContext,
};
