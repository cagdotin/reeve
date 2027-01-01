// @effect-diagnostics asyncFunction:off globalTimers:off -- Pi's members and hooks are promises, and the plugin holds no Effect runtime.
import {
  allow,
  arr,
  constant,
  deny,
  map,
  method,
  nullable,
  obj,
  PersonId,
  SessionId,
  str,
  uuidv7,
} from "@earendil-works/pi-roam/v1";
import type {
  Admit,
  CallerKey,
  Ctx,
  FacetHost,
  ParamsOf,
  PiRoamPrincipal,
  Presence,
} from "@earendil-works/pi-roam/v1";
import { callerKey, Gives, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import {
  Ask,
  AskAnswer,
  LedgerId,
  LedgerKind,
  OpenPage,
  PageShown,
  Shown,
  ReevePage,
  SHOW_FIELDS,
} from "./contract.ts";
import { reevePlugin } from "./plugin.ts";

const ANSWER_WITHIN_MS = 10_000;

const PAGE_OF = { page: str(), person: PersonId };

const ShowArgs = obj({ ledger: LedgerId, session: SessionId, ...SHOW_FIELDS });

export const OpenPages = reevePlugin.local("open-pages", {
  version: 1,
  params: {},
  members: {
    told: method(obj({ ledger: LedgerId, session: SessionId }), arr(OpenPage)),
    asks: map(arr(Ask)),
    said: method(obj({ ...PAGE_OF, shown: nullable(PageShown) })),
    answered: method(obj({ ...PAGE_OF, answer: AskAnswer })),
    show: method(ShowArgs, Shown),
  },
});

type Held = Presence<typeof ReevePage, PiRoamPrincipal>;

interface Said {
  readonly person: PersonId;
  readonly shown: PageShown;
}

interface Waiting {
  readonly person: PersonId;
  readonly settle: (answer: Omit<AskAnswer, "ask">) => void;
}

const personOf = (held: Held) =>
  held.principal?.kind === "person" ? held.principal.person : undefined;

const WHY: Readonly<Record<AskAnswer["outcome"], string>> = {
  done: "It is on their screen.",
  offered:
    "They have unsaved edits, so their page offers it and they choose. Do not ask them again.",
  failed: "Their page did not take it. Say in words where to find it instead.",
};

const mayBeElsewhere = (person: PersonId | null, does: Ask["does"]) =>
  person !== null && (does.kind === "open" || does.kind === "point");

const NOT_BESIDE = {
  outcome: "failed",
  why: "Nobody has reeve open beside this chat. A page elsewhere is not read or filled in.",
  seen: null,
  open: null,
} as const;

const NO_PAGE = {
  outcome: "failed",
  why: "Nobody has reeve open now. Say where to find it instead.",
  seen: null,
  open: null,
} as const;

const mayWriteTo = async (session: SessionId, key: CallerKey, ctx: Ctx<PiRoamPrincipal>) => {
  const { answer } = await ctx.get(SessionAccess, { session, callerKey: key });
  return answer.value?.ticks.includes("send") === true;
};

export const servePages = (host: FacetHost<PiRoamPrincipal>) => {
  host.serve(OpenPages, (_params, self) => {
    const references = host.references(ReevePage);
    const said = self.writable<readonly (readonly [string, Said])[]>([]);
    const asks = self.writable<Readonly<Record<string, Ask[]>>>({});
    const waiting = new Map<string, Waiting>();

    const latestLast = (held: readonly Held[]) =>
      said.value.flatMap(([page, { person, shown }]) => {
        const hold = held.find((each) => each.params.page === page && personOf(each) === person);
        return hold?.principal?.kind === "person"
          ? [
              {
                ledger: hold.params.ledger,
                key: callerKey(hold.principal),
                open: { page, person, name: hold.principal.name, shown },
              },
            ]
          : [];
      });

    const toldTo = async (ledger: LedgerId, session: SessionId, ctx: Ctx<PiRoamPrincipal>) => {
      const pages = latestLast(references.value).filter((each) => each.ledger === ledger);
      const told = await Promise.all(
        pages.map(async ({ open, key }) => ((await mayWriteTo(session, key, ctx)) ? [open] : [])),
      );
      return told.flat();
    };

    const withdraw = (page: string, ask: string) => {
      const { [page]: own = [], ...others } = asks.value;
      const left = own.filter((each) => each.ask !== ask);
      asks.set(left.length === 0 ? others : { ...others, [page]: left });
    };

    return {
      told: async ({ ledger, session }, ctx) => await toldTo(ledger, session, ctx),
      asks: self.derive([asks], ([all]) => all),
      // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
      said: async ({ page, person, shown }) => {
        const held = new Set(references.value.map(({ params }) => params.page));
        const others = said.value.filter(([each]) => each !== page && held.has(each));
        said.set(shown === null ? others : [...others, [page, { person, shown }]]);
        return null;
      },
      // oxlint-disable-next-line require-await -- a member or hook of Pi answers with a promise, and this one has it at once.
      answered: async ({ person, answer }) => {
        const waits = waiting.get(answer.ask);
        if (waits?.person === person) {
          waits.settle(answer);
        }
        return null;
      },
      show: async ({ ledger, session, person, does }, ctx) => {
        const told = await toldTo(ledger, session, ctx);
        const pages = told.filter((open) => person === null || open.person === person);
        const beside = pages.findLast(({ shown }) => shown.session === session);
        const target = beside ?? (mayBeElsewhere(person, does) ? pages.at(-1) : undefined);
        if (target === undefined) {
          return pages.length === 0 ? NO_PAGE : NOT_BESIDE;
        }
        const ask = uuidv7();
        const { promise, resolve } = Promise.withResolvers<Omit<AskAnswer, "ask">>();
        const giveUp = () => {
          resolve({ outcome: "failed", why: null, seen: null });
        };
        const timer = setTimeout(giveUp, ANSWER_WITHIN_MS);
        ctx.abortSignal?.addEventListener("abort", giveUp, { once: true });
        waiting.set(ask, { person: target.person, settle: resolve });
        asks.set({
          ...asks.value,
          [target.page]: [...(asks.value[target.page] ?? []), { ask, does }],
        });
        const { outcome, why, seen } = await promise;
        clearTimeout(timer);
        ctx.abortSignal?.removeEventListener("abort", giveUp);
        waiting.delete(ask);
        withdraw(target.page, ask);
        return { outcome, why: why ?? WHY[outcome], seen, open: target };
      },
    };
  });

  const ALLOWED = allow({});
  const DENIED = deny("cagin.reeve: only people who may see the budget");
  const readers: Admit<typeof ReevePage, PiRoamPrincipal> = (
    { budget, ledger }: ParamsOf<typeof ReevePage>,
    principal,
    self,
  ) => {
    if (principal.kind !== "person") {
      return constant(DENIED);
    }
    const { answers } = self.get(Gives, { workspace: budget, callerKey: callerKey(principal) });
    return self.derive([answers], ([given]) => {
      const answer = given[ledger];
      return answer?.kind === LedgerKind.name && answer.ticks.includes("read") ? ALLOWED : DENIED;
    });
  };
  host.serve(
    ReevePage,
    ({ page }, principal, _admitted, self) => {
      const pages = self.get(OpenPages, {});
      const person = principal.kind === "person" ? principal.person : undefined;
      const mine = () => {
        if (person === undefined) {
          throw new Error("cagin.reeve: a page is a person's");
        }
        return { page, person };
      };
      return {
        asks: self.derive([pages.asks], ([asks]) => asks[page] ?? []),
        shows: async (shown, ctx) => await pages.said({ ...mine(), shown }, ctx),
        answer: async (answer, ctx) => await pages.answered({ ...mine(), answer }, ctx),
      };
    },
    { admit: readers },
  );
};
