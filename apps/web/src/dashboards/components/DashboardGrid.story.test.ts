import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { OpenBook } from "#books/components/OpenBook";
import { book, widget } from "#testing/fixtures";
import { Notify } from "#toasts/services/Notify";
import { ArrangeWidgets } from "../services/ArrangeWidgets.ts";
import { DashboardGrid, DashboardGridMessage } from "./DashboardGrid.ts";

const WIDTH = 1188;

const above = widget("account-balances", { id: "a", width: 12, height: 2 });

const below = widget("category-pace", { id: "b", y: 2, width: 12, height: 2 });

const props = { widgets: [above, below], dashboards: [], editing: true };

const grid = Story.make(DashboardGrid, props).pipe(
  Effect.map((story) =>
    story.shared(OpenBook, book).send(DashboardGridMessage.Measured({ width: WIDTH })),
  ),
);

const swapped = {
  params: { book: "b1" },
  payload: {
    widgets: [
      { id: "b", x: 0, y: 0, width: 12, height: 2 },
      { id: "a", x: 0, y: 2, width: 12, height: 2 },
    ],
  },
};

describe("DashboardGrid", () => {
  it.effect("saves a drag once, when it is dropped", () =>
    Effect.gen(function* drags() {
      const story = yield* grid;

      story
        .send(DashboardGridMessage.Grabbed({ id: "b", kind: "move", x: 50, y: 300 }))
        .send(DashboardGridMessage.Dragged({ x: 50, y: 180 }))
        .send(DashboardGridMessage.Dragged({ x: 50, y: 76 }));
      expect(story.pending).toEqual([]);

      story.send(DashboardGridMessage.Dropped()).expectExact(ArrangeWidgets.make(swapped));
      expect(story.model.drag).toBeNull();
      story.resolve(ArrangeWidgets, []);
    }),
  );

  it.effect("saves nothing for a drag let go where it began, or cancelled", () =>
    Effect.gen(function* cancels() {
      const story = yield* grid;
      const grabbed = DashboardGridMessage.Grabbed({ id: "b", kind: "move", x: 50, y: 300 });

      story
        .send(grabbed)
        .send(DashboardGridMessage.Dropped())
        .send(grabbed)
        .send(DashboardGridMessage.Dragged({ x: 50, y: 0 }))
        .send(DashboardGridMessage.CancelledDrag())
        .send(DashboardGridMessage.Dropped());
      expect(story.pending).toEqual([]);
      expect(story.model).toMatchObject({ drag: null, pending: null, saving: 0 });
    }),
  );

  it.effect("moves by arrow keys, says where to, and puts it back when the save fails", () =>
    Effect.gen(function* arrows() {
      const story = yield* grid;

      story
        .send(DashboardGridMessage.PressedArrow({ id: "b", direction: "up", resize: false }))
        .expectExact(ArrangeWidgets.make(swapped));
      expect(story.model.announcement).toBe("Row 1, column 1, 12 columns wide, 2 rows tall");
      expect(story.model.pending?.map(({ id }) => id)).toEqual(["b", "a"]);

      story
        .fail(ArrangeWidgets, new HttpApiClientError.HttpApiClientError({ kind: "TransportError" }))
        .expectExact(Notify)
        .resolve(Notify, Component.noop);
      expect(story.model).toMatchObject({ pending: null, saving: 0 });
    }),
  );

  it.effect("swaps places in a phone's one column, where left and right do nothing", () =>
    Effect.gen(function* stacks() {
      const story = yield* grid;

      story
        .send(DashboardGridMessage.Measured({ width: 358 }))
        .send(DashboardGridMessage.PressedArrow({ id: "a", direction: "right", resize: false }));
      expect(story.pending).toEqual([]);

      story
        .send(DashboardGridMessage.PressedArrow({ id: "a", direction: "down", resize: false }))
        .expectExact(ArrangeWidgets)
        .resolve(ArrangeWidgets, []);
      expect(story.model.announcement).toBe("Position 2 of 2");
    }),
  );
});
