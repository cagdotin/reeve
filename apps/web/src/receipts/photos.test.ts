import { describe, expect, it } from "vitest";
import { refusalToast } from "./photos.ts";

describe("refusalToast", () => {
  it("says nothing when every file was taken", () => {
    expect(refusalToast([])).toBeNull();
  });
  it("names each file refused, with why", () => {
    const text = { name: "notes.txt", reason: "Not a photo" };
    expect(refusalToast([text])).toMatchObject({
      title: "notes.txt was not attached",
      description: "Not a photo",
    });
    expect(refusalToast([text, { name: "a.heic", reason: "Needs macOS" }])).toMatchObject({
      title: "2 files were not attached",
      description: "notes.txt: Not a photo\na.heic: Needs macOS",
    });
  });
  it("names a file once when its reason already does", () => {
    const toast = refusalToast([
      { name: "a.txt", reason: "a.txt is no photo" },
      { name: "b.png", reason: "Can't reach reeve" },
    ]);
    expect(toast?.description).toBe("a.txt is no photo\nb.png: Can't reach reeve");
  });
});
