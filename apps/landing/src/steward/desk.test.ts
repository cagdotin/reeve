import { assert, describe, it } from "@effect/vitest";
import * as fc from "fast-check";
import {
  attach,
  chatGroups,
  createProject,
  liveReply,
  MOST_FILES,
  newChat,
  openChat,
  OPENING,
  openProject,
  retry,
  send,
  sizeOf,
  stop,
  titleOf,
  writeOn,
} from "#steward/desk";
import type { Desk } from "#steward/desk";

const words = fc.string({ minLength: 1, maxLength: 80 }).filter((text) => text.trim() !== "");

const finish = (desk: Desk): Desk => (liveReply(desk) === undefined ? desk : finish(writeOn(desk)));

const repliesOf = (desk: Desk) =>
  openChat(desk)?.lines.filter((line) => line.from === "steward") ?? [];

const lastReply = (desk: Desk) => repliesOf(desk).at(-1);

describe("the Steward's desk", () => {
  it("writes every reply out to its last letter, forward only", () => {
    fc.assert(
      fc.property(words, (ask) => {
        let desk = writeOn(send(OPENING, ask));
        let shown = 0;

        while (liveReply(desk) !== undefined) {
          desk = writeOn(desk);
          const next = lastReply(desk)?.shown ?? 0;

          assert.isAbove(next, shown);
          shown = next;
        }

        assert.strictEqual(shown, lastReply(desk)?.text.length);
      }),
    );
  });

  it("answers one question at a time", () => {
    fc.assert(
      fc.property(words, words, (first, second) => {
        const asked = send(OPENING, first);

        assert.strictEqual(send(asked, second), asked);
        assert.lengthOf(repliesOf(finish(send(finish(asked), second))), 3);
      }),
    );
  });

  it("ignores an empty question", () => {
    assert.strictEqual(send(OPENING, "  \n"), OPENING);
  });

  it("starts a chat on top, named after the question, and takes the files along", () => {
    const desk = send(
      attach(newChat(OPENING, null), [{ name: "a.pdf", bytes: 3000 }]),
      "where did all of my money go?",
    );

    assert.strictEqual(desk.chats[0]?.title, "Where did all of my money…");
    assert.deepStrictEqual(desk.files, []);
    assert.deepStrictEqual(openChat(desk)?.lines[0], {
      id: "ask-1",
      from: "person",
      text: "where did all of my money go?",
      files: [{ name: "a.pdf", size: "3 KB" }],
    });
    assert.isTrue(lastReply(desk)?.text.startsWith("I've read **a.pdf**."));
  });

  it("keeps what was written when stopped, and says so when nothing was", () => {
    const thinking = send(OPENING, "Hello");

    assert.strictEqual(lastReply(stop(thinking))?.text, "Stopped.");
    assert.strictEqual(lastReply(stop(writeOn(writeOn(thinking))))?.text, "I'd read");
  });

  it("writes a reply again from its own question", () => {
    const desk = retry(OPENING, "receipt-reply");

    assert.isNull(lastReply(desk)?.shown);
    assert.include(lastReply(desk)?.text, '"Add this one."');
  });

  it("opens a new project with a color no other uses, until all are used", () => {
    let desk = OPENING;

    for (const name of ["A", "B", "C", "D", "E", "F"]) {
      desk = createProject(desk, name);
    }

    assert.deepStrictEqual(
      desk.projects.map(({ tone }) => tone),
      [0, 1, 2, 3, 4, 0],
    );
    assert.strictEqual(openProject(desk)?.name, "F");
    assert.strictEqual(createProject(desk, "  "), desk);
  });

  it("files a chat under the project it was started in", () => {
    const desk = send(createProject(OPENING, "Holiday"), "Hotel");

    assert.strictEqual(openProject(desk)?.name, "Holiday");
    assert.strictEqual(openProject({ ...desk, project: null })?.name, "Holiday");
  });

  it("holds five files at most", () => {
    const picked = Array.from({ length: 7 }, (_none, index) => ({ name: `${index}`, bytes: 1 }));

    assert.lengthOf(attach(OPENING, picked).files, MOST_FILES);
  });

  it("finds chats by title and keeps their groups", () => {
    assert.deepStrictEqual(
      chatGroups(OPENING, " D").map(([group, chats]) => [group, chats.length]),
      [
        ["Today", 1],
        ["Yesterday", 1],
      ],
    );
  });

  it("names a chat with one word, and sizes in the closest unit", () => {
    assert.strictEqual(titleOf(" hi, "), "Hi");
    assert.deepStrictEqual([12, 3000, 1_300_000].map(sizeOf), ["12 B", "3 KB", "1.2 MB"]);
  });
});
