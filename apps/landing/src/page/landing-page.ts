import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import darkLogo from "../../../../docs/logo-dark.svg?url";
import lightLogo from "../../../../docs/logo-light.svg?url";
import { DEMO, REPOSITORY } from "./links.ts";
import { AppWindow, Link } from "./pieces.ts";
import { PageRoute } from "./routes.ts";
import { Accounts } from "./sections/accounts.ts";
import { Agents } from "./sections/agents.ts";
import { Budget } from "./sections/budget.ts";
import { Data } from "./sections/data.ts";
import { Purchases } from "./sections/purchases.ts";
import { Questions } from "./sections/questions.ts";
import { Reports } from "./sections/reports.ts";
import { Run, SETUP } from "./sections/run.ts";
import { CopyText, WaitWhileCopied } from "@reeve/web/copy-text";
import { SwitchTheme } from "./switch-theme.ts";

const CopySchema = Schema.Literals(["Copy", "Copied", "Copy failed"]);

const LandingMessage = UiSchema.TaggedEnum({
  ClickedTheme: {},
  ClickedCopy: {},
  CompletedCopy: { shown: CopySchema },
  CompletedWait: {},
});

const Logo = <M>(h: Html.H<M>) =>
  h.a
    .class("logo")
    .attrs({ href: import.meta.env.BASE_URL, "aria-label": "reeve" })
    .children(
      [
        { className: "in-light", src: lightLogo },
        { className: "in-dark", src: darkLogo },
      ].map(({ className, src }) =>
        h.img.key(className).class(className).attrs({ src, alt: "", width: "1210", height: "256" }),
      ),
    );

const SUN_RAYS =
  "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41";

const MOON = "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z";

const ThemeIcons = <M>(h: Html.H<M>) => [
  h.svg
    .class("in-light")
    .attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" })
    .children(h.path.attr("d", MOON)),
  h.svg
    .class("in-dark")
    .attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" })
    .children(h.circle.attrs({ cx: "12", cy: "12", r: "4" }), h.path.attr("d", SUN_RAYS)),
];

const SECTIONS = {
  agents: "Agents",
  budget: "Budget",
  accounts: "Accounts",
  purchases: "Purchases",
  reports: "Reports",
  data: "Your data",
};

const Header = <M>(h: Html.H<M>, clickedTheme: M) =>
  h.header.class("wrap").children(
    Logo(h),
    h.nav
      .attr("aria-label", "On this page")
      .children(Object.entries(SECTIONS).map(([id, name]) => Link(h, `#${id}`, name).key(id))),
    h.div.class("links").children(
      h.button
        .class("button outline theme")
        .attrs({
          type: "button",
          "aria-label": "Switch between light and dark",
          title: "Switch between light and dark",
        })
        .on("click", clickedTheme)
        .children(ThemeIcons(h)),
      Link(h, REPOSITORY, "GitHub").class("button outline"),
    ),
  );

const Hero = <M>(h: Html.H<M>) =>
  h.div
    .class("hero")
    .children(
      h.h1(
        h.span.class("by-hand").children("Your"),
        " budget on ",
        h.span.class("by-agent").children("your"),
        " computer",
      ),
      h.p(
        "reeve is budgeting for the agentic era. You get dashboards, budgets, and receipts to work in. Your agents get tools for the same book. It is free and open source, with no account to sign in to.",
      ),
      h.div
        .class("actions")
        .children(
          Link(h, DEMO, "Try the demo").class("button"),
          Link(h, "#run", "Run reeve").class("button outline"),
        ),
    );

const Footer = <M>(h: Html.H<M>) =>
  h.footer
    .class("wrap")
    .children(
      Logo(h),
      h.p(
        "Free and open source, under the ",
        Link(h, `${REPOSITORY}/blob/master/LICENSE`, "MIT license"),
        ". The figures in the screenshots are invented.",
      ),
      h.nav
        .attr("aria-label", "Project")
        .children(
          Link(h, REPOSITORY, "GitHub"),
          Link(h, `${REPOSITORY}/blob/master/docs/README.md`, "Docs"),
          Link(h, `${REPOSITORY}/issues`, "Issues"),
        ),
    );

const copySetup = CopyText.make({ text: SETUP }).pipe(
  Command.match({
    onSuccess: () => LandingMessage.CompletedCopy({ shown: "Copied" }),
    onFailure: () => LandingMessage.CompletedCopy({ shown: "Copy failed" }),
  }),
);

export const LandingPage = Html.component({
  name: "LandingPage",
  props: Schema.Struct({ route: PageRoute }),
  model: Schema.Struct({ copy: CopySchema }),
  message: LandingMessage,
}).make({
  init: () => ({ copy: "Copy" }),
  update: {
    ClickedTheme: ($) => $.run(SwitchTheme.make().pipe(Command.asNoop)),
    ClickedCopy: ($) => $.run(copySetup),
    CompletedCopy: ($, { shown }) =>
      $.evolve({ copy: shown }).run(
        WaitWhileCopied.make().pipe(Command.map(() => LandingMessage.CompletedWait())),
      ),
    CompletedWait: ($) => $.evolve({ copy: "Copy" }),
  },
  view: (h, { copy }) =>
    h.div(
      h.a.class("skip").attr("href", "#main").children("Skip to content"),
      Header(h, LandingMessage.ClickedTheme()),
      h.main
        .class("wrap")
        .attr("id", "main")
        .children(
          Hero(h),
          AppWindow(h, {
            name: "budget",
            alt: "The budget for October to December 2026. November is overbudgeted by 85.00, and the categories that ran over are red.",
            height: 1480,
          }),
          Agents(h),
          Budget(h),
          Accounts(h),
          Purchases(h),
          Reports(h),
          Data(h),
          Run(
            h,
            h.button
              .class("button outline")
              .attr("type", "button")
              .on("click", LandingMessage.ClickedCopy())
              .children(copy),
          ),
          Questions(h),
        ),
      Footer(h),
    ),
});
