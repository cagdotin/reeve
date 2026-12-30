import { describe, expect, it } from "@effect/vitest";
import { KIT_FILES } from "./assets.ts";
import { KIT_GROUPS, sharperFile } from "./kit.ts";

describe("the brand kit", () => {
  it("lists every brand file in exactly one group, so a new file shows up", () => {
    const listed = KIT_GROUPS.flatMap(({ files }) => files);

    expect(KIT_FILES.length).toBeGreaterThan(0);
    expect(listed.toSorted()).toEqual(KIT_FILES.toSorted());
  });

  it("previews a small icon from the file twice its size", () => {
    expect(sharperFile("png/icon-dark-16.png")).toBe("png/icon-dark-32.png");
    expect(sharperFile("png/icon-dark-64.png")).toBe("png/icon-dark-128.png");
    expect(sharperFile("png/icon-dark-1024.png")).toBeNull();
    expect(sharperFile("svg/mark.svg")).toBeNull();
  });
});
