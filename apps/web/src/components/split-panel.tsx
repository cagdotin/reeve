/* oxlint-disable jsx-a11y/prefer-tag-over-role -- the resize handle is a focusable separator, which an hr cannot be. */
import { useBlocker } from "@tanstack/react-router";
import { useActor } from "@xstate/react";
import { XIcon } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@reeve/ui/components/alert-dialog";
import { Button } from "@reeve/ui/components/button";
import { ScrollArea } from "@reeve/ui/components/scroll-area";
import { useIsMobile } from "@reeve/ui/hooks/use-media-query";
import { cn } from "@reeve/ui/lib/utils";
import { PageAlert, PageAlertSlot } from "@/components/page-alert";
import { overlayOpen, useHotkeys } from "@/lib/hotkeys";
import { splitPanelWidth } from "@/lib/prefs";
import { paneSaveMachine } from "@/machines/pane-save";
import { inBackground } from "@/lib/background";

const MIN = 320;

const MAX = 640;

const DEFAULT = 400;

const HANDLE = 8;

export const PAGE_MIN = 600;

export type PaneMode = "docked" | "overlay" | "screen";

const paneMode = (mobile: boolean, room: number): PaneMode => {
  if (mobile) {
    return "screen";
  }

  if (room >= MIN) {
    return "docked";
  }

  return "overlay";
};

interface Guard {
  readonly dirty: boolean;
  readonly save: () => Promise<unknown>;
}

interface Task {
  readonly unsaved: () => boolean;
  readonly saving: () => boolean;
  readonly track: (guard: Guard | null) => void;
  readonly settle: () => void;
  readonly close: () => void;
  readonly commit: (save?: () => Promise<unknown>) => Promise<boolean>;
  readonly reset: () => void;
}

interface Host {
  readonly slot: HTMLElement | null;
  readonly show: (task: Task) => () => void;
  readonly leave: (then: () => void) => void;
}

const HostContext = createContext<Host>({
  slot: null,
  show: () => (): void => undefined,
  leave: (then) => {
    then();
  },
});

const TaskContext = createContext<Task | null>(null);

const FooterContext = createContext<HTMLElement | null>(null);

const SavingContext = createContext(false);

const savedWidth = () => {
  const saved = Number(splitPanelWidth.get());

  return Number.isFinite(saved) && saved >= MIN && saved <= MAX ? saved : DEFAULT;
};

const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

const containTab = (pane: HTMLElement) => (event: globalThis.KeyboardEvent) => {
  if (event.key !== "Tab") {
    return;
  }

  const items = [...pane.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (each) => each.offsetParent !== null,
  );

  const [first] = items;
  const last = items.at(-1);

  if (first === undefined || last === undefined) {
    event.preventDefault();

    return;
  }

  const active = document.activeElement;

  if (
    event.shiftKey ? active === first || !items.includes(active as HTMLElement) : active === last
  ) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
};

const useLeaveGuard = () => {
  const current = useRef<Task | null>(null);
  const [open, setOpen] = useState(false);

  const pending = useRef<{ answer: Promise<boolean>; resolve: (leave: boolean) => void } | null>(
    null,
  );

  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);

  const confirmLeave = useCallback((): boolean | Promise<boolean> => {
    if (current.current?.saving() === true) {
      return false;
    }

    if (current.current?.unsaved() !== true) {
      return true;
    }

    if (pending.current === null) {
      let resolve: (leave: boolean) => void = (): void => undefined;

      const answer = new Promise<boolean>((done) => {
        resolve = done;
      });

      pending.current = { answer, resolve };
      setAsking(true);
    }

    return pending.current.answer;
  }, []);

  const leave = useCallback(
    (then: () => void) => {
      const ok = confirmLeave();

      if (typeof ok === "boolean") {
        if (ok) {
          then();
        }
      } else {
        void ok.then((yes) => {
          if (yes) {
            then();
          }
        });
      }
    },
    [confirmLeave],
  );

  useBlocker({
    shouldBlockFn: () => {
      const ok = confirmLeave();

      return typeof ok === "boolean" ? !ok : ok.then((yes) => !yes);
    },
    enableBeforeUnload: () =>
      current.current?.saving() === true || current.current?.unsaved() === true,
  });

  const answer = (leaving: boolean) => {
    const task = current.current;

    if (leaving && task !== null) {
      task.settle();
      task.close();
    }

    pending.current?.resolve(leaving);
    pending.current = null;
    setAsking(false);
  };

  const saveAndLeave = async () => {
    setSaving(true);

    try {
      answer((await current.current?.commit()) ?? true);
    } finally {
      setSaving(false);
    }
  };

  const dialog = (
    <AlertDialog
      open={asking}
      onOpenChange={(open) => {
        if (!open && !saving) {
          answer(false);
        }
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Save your changes?</AlertDialogTitle>
          <AlertDialogDescription>
            This editor has changes that are not saved yet.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => {
              answer(false);
            }}
          >
            Keep editing
          </Button>
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => {
              answer(true);
            }}
          >
            Discard changes
          </Button>
          <Button
            loading={saving}
            onClick={() => {
              inBackground(saveAndLeave());
            }}
          >
            Save and continue
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );

  const show = useCallback((task: Task) => {
    current.current = task;
    setOpen(true);

    return () => {
      if (current.current !== task) {
        return;
      }

      current.current = null;
      setOpen(false);
    };
  }, []);

  const leaveTask = () => {
    const task = current.current;

    if (task !== null) {
      leave(task.close);
    }
  };

  return { open, show, leave, leaveTask, dialog };
};

export const SplitPanelHost = ({ children }: { children: ReactNode }) => {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(savedWidth);
  const [hostWidth, setHostWidth] = useState(() => window.innerWidth);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const openers = useRef<HTMLElement[]>([]);
  const mobile = useIsMobile();
  const { open, show, leave, leaveTask, dialog } = useLeaveGuard();

  const room = Math.min(MAX, hostWidth - HANDLE - PAGE_MIN);
  const mode = paneMode(mobile, room);
  const shown = Math.min(width, room);

  useLayoutEffect(() => {
    const element = hostRef.current;

    if (element === null) {
      return (): void => undefined;
    }

    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setHostWidth(entry.contentRect.width);
      }
    });

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  const host = useMemo(() => ({ slot, show, leave }), [slot, show, leave]);

  useEffect(() => {
    if (slot === null) {
      return (): void => undefined;
    }

    const remember = (event: FocusEvent) => {
      const { target } = event;

      if (target instanceof HTMLElement && !slot.contains(target)) {
        openers.current = [...openers.current.slice(-7), target];
      }
    };

    document.addEventListener("focusin", remember);

    return () => {
      document.removeEventListener("focusin", remember);
    };
  }, [slot]);

  useEffect(() => {
    if (slot === null) {
      return;
    }

    if (open) {
      if (!slot.contains(document.activeElement)) {
        slot.querySelector<HTMLElement>("[data-slot=pane-title]")?.focus({ preventScroll: true });
      }

      return;
    }

    const back = openers.current.findLast((each) => each.isConnected && !slot.contains(each));

    if (
      back !== undefined &&
      (document.activeElement === document.body || slot.contains(document.activeElement))
    ) {
      back.focus({ preventScroll: true });
    }
  }, [open, slot]);

  const resize = (next: number) => {
    const clamped = Math.min(Math.max(next, MIN), room);
    setWidth(clamped);
    splitPanelWidth.set(String(clamped));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, w: shown };
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) {
      resize(drag.current.w + drag.current.x - event.clientX);
    }
  };

  const onPointerUp = () => {
    drag.current = null;
    setDragging(false);
  };

  const onHandleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = event.shiftKey ? 64 : 16;

    const next = {
      ArrowLeft: shown + delta,
      ArrowRight: shown - delta,
      Home: MAX,
      End: MIN,
      Enter: DEFAULT,
    }[event.key];

    if (next === undefined) {
      return;
    }

    event.preventDefault();
    resize(next);
  };

  const covering = open && mode !== "docked";
  useEffect(() => {
    if (slot === null || !covering) {
      return (): void => undefined;
    }

    const onKeyDown = containTab(slot);

    slot.addEventListener("keydown", onKeyDown);

    return () => {
      slot.removeEventListener("keydown", onKeyDown);
    };
  }, [slot, covering]);

  const pane = (
    <section
      aria-label="Panel"
      data-mode={mode}
      ref={setSlot}
      className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background md:rounded-2xl md:border md:shadow-xs/5"
    />
  );

  return (
    <HostContext.Provider value={host}>
      <div
        ref={hostRef}
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 md:pe-2",
          dragging && "cursor-col-resize select-none",
        )}
      >
        <div data-slot="pane-page" className="flex min-h-0 min-w-0 flex-1" inert={covering}>
          {children}
        </div>
        <div
          className={cn(
            {
              docked: "flex shrink-0",
              overlay:
                "absolute inset-y-2 right-2 z-40 flex w-[min(28rem,calc(100%-1rem))] [&_section]:shadow-lg/10",
              screen: "fixed inset-0 z-50 flex bg-background pt-[env(safe-area-inset-top)]",
            }[mode],
            !open && (mode === "docked" ? "hidden" : "pointer-events-none invisible"),
          )}
          style={mode === "docked" ? { width: shown + HANDLE } : undefined}
        >
          {mode === "docked" && (
            <div
              role="separator"
              tabIndex={open ? 0 : -1}
              aria-label="Resize panel"
              aria-orientation="vertical"
              aria-valuemin={MIN}
              aria-valuemax={Math.round(room)}
              aria-valuenow={Math.round(shown)}
              className="group/handle relative flex w-2 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none before:absolute before:inset-y-0 before:-inset-x-1"
              onDoubleClick={() => {
                resize(DEFAULT);
              }}
              onKeyDown={onHandleKey}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <span
                className={cn(
                  "h-8 w-1 rounded-full bg-muted-foreground/24 transition-[height,background-color] group-hover/handle:bg-muted-foreground/48 group-focus-visible/handle:bg-ring",
                  dragging && "h-14 bg-info",
                )}
              />
            </div>
          )}
          <div
            className={cn(
              "flex min-w-0 flex-1",
              mode === "docked" && "animate-in duration-200 fade-in-0 slide-in-from-right-4",
            )}
          >
            {pane}
          </div>
        </div>
        {mode === "overlay" && (
          <div
            aria-hidden
            className={cn(
              "absolute inset-0 z-30 bg-black/24 transition-opacity duration-200",
              open ? "opacity-100" : "pointer-events-none opacity-0",
            )}
            onClick={leaveTask}
          />
        )}
      </div>
      {dialog}
    </HostContext.Provider>
  );
};

export const usePaneLeave = () => useContext(HostContext).leave;

export const SplitPanel = ({
  title,
  actions,
  onClose,
  children,
}: {
  title: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) => {
  const { slot, show, leave } = useContext(HostContext);
  const [snapshot, send, actor] = useActor(paneSaveMachine);
  const feedback = snapshot.context.error;
  const saving = snapshot.matches("saving");
  const [alerts, setAlerts] = useState<HTMLElement | null>(null);
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });
  const guard = useRef<Guard | null>(null);
  const settled = useRef(false);

  const [task] = useState<Task>(() => ({
    unsaved: () => guard.current?.dirty === true && !settled.current,
    saving: () => actor.getSnapshot().matches("saving"),
    track: (next) => {
      guard.current = next;
    },
    settle: () => {
      settled.current = true;
    },
    close: () => {
      onCloseRef.current();
    },
    reset: () => {
      settled.current = false;
      send({ type: "reset" });
    },
    commit: (save = guard.current?.save) =>
      save === undefined
        ? Promise.resolve(true)
        : new Promise<boolean>((resolve) => {
            send({
              type: "submit",
              save,
              settled: (saved) => {
                if (saved) {
                  settled.current = true;
                }

                resolve(saved);
              },
            });
          }),
  }));

  useLayoutEffect(() => show(task), [show, task]);

  const close = () => {
    leave(task.close);
  };

  useHotkeys({ escape: close });

  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (slot === null) {
      return (): void => undefined;
    }

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || overlayOpen()) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
    };

    slot.addEventListener("keydown", onKeyDown);

    return () => {
      slot.removeEventListener("keydown", onKeyDown);
    };
  }, [slot]);

  if (slot === null) {
    return null;
  }

  return createPortal(
    <TaskContext.Provider value={task}>
      <FooterContext.Provider value={footer}>
        <SavingContext.Provider value={saving}>
          <div className="flex min-h-0 flex-1 flex-col" aria-busy={saving || undefined}>
            <header className="flex h-12 shrink-0 items-center gap-2 border-b ps-4 pe-2">
              <h2
                data-slot="pane-title"
                tabIndex={-1}
                className="min-w-0 flex-1 truncate text-sm font-medium outline-none"
              >
                {title}
              </h2>
              {actions}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close panel"
                disabled={saving}
                onClick={close}
              >
                <XIcon />
              </Button>
            </header>
            <div
              ref={setAlerts}
              data-slot="pane-alerts"
              className="flex shrink-0 flex-col empty:hidden"
            />
            <PageAlertSlot slot={alerts}>
              {feedback !== null && <PageAlert variant="error" title={feedback} />}
              <ScrollArea className="min-h-0 flex-1">
                <fieldset disabled={saving} className="contents">
                  <div className="p-4">{children}</div>
                </fieldset>
              </ScrollArea>
              <fieldset
                ref={setFooter}
                disabled={saving}
                data-slot="pane-footer"
                className="shrink-0 border-t px-4 py-3 empty:hidden"
              />
            </PageAlertSlot>
          </div>
        </SavingContext.Provider>
      </FooterContext.Provider>
    </TaskContext.Provider>,
    slot,
  );
};

export const usePaneTask = ({
  dirty,
  save,
  done,
}: {
  dirty: boolean;
  save: () => Promise<unknown>;
  done: () => void;
}) => {
  const task = useContext(TaskContext);
  const saving = useContext(SavingContext);
  useLayoutEffect(() => {
    task?.track({ dirty, save });
  });
  useLayoutEffect(() => {
    const subscribe = (current: NonNullable<typeof task>) => {
      current.reset();

      return () => {
        current.track(null);
      };
    };

    return task === null ? undefined : subscribe(task);
  }, [task]);

  if (task === null) {
    throw new Error("usePaneTask runs inside a SplitPanel");
  }

  return {
    saving,
    submit: (other?: () => Promise<unknown>) => {
      inBackground(
        task.commit(other).then((ok) => {
          if (ok) {
            done();
          }
        }),
      );
    },
    cancel: () => {
      task.settle();
      task.close();
    },
  };
};

export const PaneFooter = ({ children }: { children: ReactNode }) => {
  const footer = useContext(FooterContext);

  return footer === null ? null : createPortal(children, footer);
};
