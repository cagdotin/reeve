import { assert, describe, it } from "@effect/vitest";
import { addressOf } from "./address.ts";

const refuse = () => "blocked" as const;

const hosted = (path = "/") => {
  const told: (readonly [string, boolean])[] = [];
  const asked: number[] = [];
  const popped: string[] = [];
  const address = addressOf(path, {
    onNavigate: ({ href, replace }) => {
      told.push([href, replace]);
    },
    onGo: (by) => {
      asked.push(by);
    },
  });
  address.history.listen((url) => {
    popped.push(url);
  });
  const allow = (href: string, replace: boolean) => {
    if (replace) {
      address.history.replace(href, null);
    } else {
      address.history.push(href, null);
    }
    return "navigated" as const;
  };
  const at = () => address.history.current().url;
  return { ...address, allow, asked, at, popped, told };
};

describe("the address a host keeps", () => {
  it("hears where reeve went, and not the same address twice", () => {
    const { history, told } = hosted();
    history.push("/budget", null);
    history.replace("/budget?month=2027-01", null);
    history.replace("/budget?month=2027-01", { kept: true });
    assert.deepStrictEqual(told, [
      ["/budget", false],
      ["/budget?month=2027-01", true],
    ]);
  });

  it("is asked to step, and reeve moves only once the host has", () => {
    const { allow, asked, at, follow, history, popped } = hosted();
    for (const href of ["/budget", "/payees"]) {
      history.push(href, null);
    }
    history.go(-1);
    history.go(-1);
    assert.deepStrictEqual([asked, at(), popped], [[-1, -1], "/payees", []]);
    follow("/", undefined, allow);
    assert.deepStrictEqual([at(), popped], ["/", ["/"]]);
  });

  it("moves reeve back and forward when the host's own buttons do", () => {
    const { allow, at, follow, history, popped, told } = hosted();
    history.push("/budget", null);
    told.length = 0;
    follow("/", undefined, allow);
    follow("/budget", undefined, allow);
    assert.deepStrictEqual([at(), popped, told], ["/budget", ["/", "/budget"], []]);
  });

  it("opens an address the host pushed without telling it back, unless reeve redirects", () => {
    const { allow, at, follow, history, told } = hosted();
    follow("/payees", undefined, allow);
    assert.deepStrictEqual([at(), told], ["/payees", []]);
    follow("/accounts", false, () => {
      history.push("/accounts/all", null);
      return "navigated";
    });
    assert.deepStrictEqual([at(), told], ["/accounts/all", [["/accounts/all", true]]]);
  });

  it("puts the host back when unsaved edits hold reeve", () => {
    const { asked, at, follow, popped, told } = hosted("/accounts/all");
    follow("/payees", undefined, refuse);
    assert.deepStrictEqual([asked, at()], [[-1], "/accounts/all"]);
    follow("/accounts/all", undefined, refuse);
    follow("/budget", true, refuse);
    assert.deepStrictEqual([popped, told], [[], [["/accounts/all", true]]]);
  });
});
