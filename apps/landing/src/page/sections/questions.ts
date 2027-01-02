import type { Html } from "effect/ui/html";
import { BANK_GUIDE } from "../links.ts";
import { Head, Link } from "../pieces.ts";

export const Questions = <M>(h: Html.H<M>) => {
  const answers = [
    {
      question: "Does the demo keep what I type?",
      answer:
        "Only in your browser, until the month ends or you reset it. The demo runs inside the page and sends nothing to a server. Its money is made up.",
    },
    {
      question: "Does an AI see my budget?",
      answer:
        "Only if you connect one. An agent sends what it reads to the company that runs its model, so connect one you trust with your finances.",
    },
    {
      question: "Which banks can it read?",
      answer: [
        "reeve reads banks through Enable Banking, which covers banks in Europe. You register an application with them, free of charge, and link your own accounts to it. The ",
        Link(h, BANK_GUIDE, "bank sync guide"),
        " has the steps. For any other bank, import the files it lets you download.",
      ],
    },
    {
      question: "Can I bring my history from another app?",
      answer:
        "If that app exports transactions as CSV, you can import them into reeve account by account. Budgets and rules do not come along.",
    },
    {
      question: "Can I use it on my phone?",
      answer:
        "Not directly, because reeve answers only on the computer it runs on. If you use Pi Roam, you can open reeve there from your other devices.",
    },
    {
      question: "Does it run on Linux or Windows?",
      answer:
        "The desktop app is packaged for macOS. The automated tests run on Linux, and you can use reeve there in a browser. Windows is untested.",
    },
    {
      question: "Does it track investments?",
      answer:
        "You can keep an investment account off the budget and update its balance, and it counts toward your net worth. reeve does not track holdings or market prices yet. Portfolio tracking is planned.",
    },
  ];
  return h.section
    .attr("id", "questions")
    .children(
      Head(h, "Questions", null),
      h.div
        .class("faq")
        .children(
          answers.map(({ answer, question }) =>
            h.details.key(question).children(h.summary(question), h.p(answer)),
          ),
        ),
    );
};
