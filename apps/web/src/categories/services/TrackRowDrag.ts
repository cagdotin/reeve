import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { treeOf } from "@reeve/ui/tree";
import { scrollStep } from "../autoscroll.ts";

export const RowDragFact = UiSchema.TaggedEnum({
  LiftedRow: { row: Schema.String },
  HoveredRow: { row: Schema.NullOr(Schema.String), fraction: Schema.Finite },
  DroppedRow: {},
  ReturnedRow: {},
});

type Fact = typeof RowDragFact.Type;

const HANDLE = "[data-drag-handle]";

const ROW = "[data-drag-row]";

const THRESHOLD = 4;

const STEP = 12;

const PARTS = 6;

const DROP_KEYS: ReadonlySet<string> = new Set([" ", "Enter", "Tab"]);

const ARROWS: ReadonlyMap<string, number> = new Map([
  ["ArrowDown", STEP],
  ["ArrowUp", -STEP],
]);

interface Drag {
  readonly row: string;
  readonly by: "pointer" | "keyboard";
  readonly middle: number;
  readonly left: number;
  readonly top: number;
  readonly startX: number;
  readonly startY: number;
  x: number;
  y: number;
  lifted: boolean;
  over: string;
  frame: number;
}

const scrollerOf = (element: Element): Element | null =>
  element.closest("[data-slot=scroll-area-viewport]");

const rowAt = (table: HTMLElement, y: number) => {
  for (const row of table.querySelectorAll<HTMLElement>(ROW)) {
    const { bottom, height, top } = row.getBoundingClientRect();
    if (top <= y && y < bottom) {
      return { row: row.dataset.dragRow ?? null, fraction: (y - top) / height };
    }
  }
  return { row: null, fraction: 0 };
};

const handleAt = (event: Event): HTMLElement | null =>
  event.target instanceof Element ? event.target.closest<HTMLElement>(HANDLE) : null;

const fixedOrigin = (table: HTMLElement) => {
  const tree = treeOf(table);
  return tree instanceof ShadowRoot ? tree.host.getBoundingClientRect() : { left: 0, top: 0 };
};

interface Tracking {
  drag: Drag | null;
}

const swallow = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};

const trackRows = (table: HTMLElement, tell: (fact: Fact) => void) => {
  const now: Tracking = { drag: null };
  const scroller = scrollerOf(table);
  const show = (drag: Drag) => {
    table.style.setProperty("--drag-x", `${drag.left + drag.x - drag.startX}px`);
    table.style.setProperty("--drag-y", `${drag.top + drag.y - drag.startY}px`);
    const { fraction, row } = rowAt(table, drag.middle + drag.y - drag.startY);
    const over = `${row ?? ""}/${Math.floor(fraction * PARTS)}`;
    if (over !== drag.over) {
      drag.over = over;
      tell(RowDragFact.HoveredRow({ row, fraction }));
    }
  };
  const edges = () => scroller?.getBoundingClientRect() ?? { top: 0, bottom: 0 };
  const follow = () => {
    const { drag } = now;
    if (drag === null) {
      return;
    }
    const step = scrollStep(edges(), drag.y);
    if (step !== 0 && scroller !== null) {
      scroller.scrollTop += step;
      show(drag);
    }
    drag.frame = globalThis.requestAnimationFrame(follow);
  };

  const lift = (drag: Drag) => {
    drag.lifted = true;
    tell(RowDragFact.LiftedRow({ row: drag.row }));
    show(drag);
    if (drag.by === "pointer") {
      drag.frame = globalThis.requestAnimationFrame(follow);
    }
  };

  const finish = (fact: Fact) => {
    const { drag } = now;
    now.drag = null;
    if (drag?.lifted === true) {
      globalThis.cancelAnimationFrame(drag.frame);
      tell(fact);
    }
  };

  const begin = (handle: HTMLElement, by: Drag["by"], startX: number, startY: number) => {
    const row = handle.closest<HTMLElement>(ROW);
    if (row === null) {
      return null;
    }
    const box = row.getBoundingClientRect();
    const origin = fixedOrigin(table);
    now.drag = {
      row: row.dataset.dragRow ?? "",
      by,
      middle: box.top + box.height / 2,
      left: (handle.offsetParent?.getBoundingClientRect().left ?? box.left) - origin.left,
      top: box.top - origin.top,
      startX,
      startY,
      x: startX,
      y: startY,
      lifted: false,
      over: "",
      frame: 0,
    };
    return now.drag;
  };

  const stepBy = (drag: Drag, by: number) => {
    const { bottom, top } = edges();
    const next = drag.middle + drag.y - drag.startY + by;
    if (scroller !== null && (next < top + STEP || next > bottom - STEP)) {
      scroller.scrollTop += by;
    } else {
      drag.y += by;
    }
    show(drag);
  };

  const onPointerDown = (event: PointerEvent) => {
    const handle = handleAt(event);
    if (handle !== null && event.isPrimary && event.button === 0 && now.drag === null) {
      begin(handle, "pointer", event.clientX, event.clientY);
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    const { drag } = now;
    if (drag?.by !== "pointer") {
      return;
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (drag.lifted) {
      show(drag);
    } else if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= THRESHOLD) {
      globalThis.getSelection()?.removeAllRanges();
      lift(drag);
    }
  };

  const onPointerUp = () => {
    if (now.drag?.by === "pointer") {
      finish(RowDragFact.DroppedRow());
    }
  };
  const onCancel = () => {
    finish(RowDragFact.ReturnedRow());
  };
  const onSelect = (event: Event) => {
    if (now.drag !== null) {
      event.preventDefault();
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { drag } = now;
    if (drag === null) {
      const handle = handleAt(event);
      if (handle !== null && (event.key === " " || event.key === "Enter")) {
        swallow(event);
        const lifted = begin(handle, "keyboard", 0, 0);
        if (lifted !== null) {
          lift(lifted);
        }
      }
      return;
    }

    if (event.key === "Escape") {
      swallow(event);
      onCancel();
    } else if (drag.by === "keyboard") {
      const by = ARROWS.get(event.key);
      if (by !== undefined) {
        swallow(event);
        stepBy(drag, by);
      } else if (DROP_KEYS.has(event.key)) {
        swallow(event);
        finish(RowDragFact.DroppedRow());
      }
    }
  };
  const stop = new AbortController();
  const listening = { signal: stop.signal };
  table.addEventListener("pointerdown", onPointerDown, listening);
  document.addEventListener("pointermove", onPointerMove, listening);
  document.addEventListener("pointerup", onPointerUp, listening);
  document.addEventListener("pointercancel", onCancel, listening);
  document.addEventListener("selectstart", onSelect, listening);
  const heardIn = treeOf(table);
  heardIn.addEventListener(
    "keydown",
    (event) => {
      if (event instanceof KeyboardEvent) {
        onKeyDown(event);
      }
    },
    { ...listening, capture: true },
  );
  globalThis.addEventListener("resize", onCancel, listening);
  return () => {
    globalThis.cancelAnimationFrame(now.drag?.frame ?? 0);
    stop.abort();
  };
};

export const TrackRowDrag = Mount.makeStream("TrackRowDrag", {}, (table: HTMLElement) =>
  Stream.callback<Fact>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        trackRows(table, (fact) => {
          Queue.offerUnsafe(queue, fact);
        }),
      ),
      (stop) => Effect.sync(stop),
    ),
  ),
);
