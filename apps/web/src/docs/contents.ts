interface ContentsGroup {
  readonly label: string;
  readonly files: readonly string[];
}

interface ContentsSection extends ContentsGroup {
  readonly groups?: readonly ContentsGroup[];
}

export interface DocTrack {
  readonly id: "guides" | "technical";
  readonly label: string;
  readonly home: string;
  readonly sections: readonly ContentsSection[];
}

export const DOCS_HOME = "README.md";

export const TRACKS: readonly DocTrack[] = [
  {
    id: "guides",
    label: "Guides",
    home: "guides/README.md",
    sections: [
      {
        label: "Start here",
        files: ["guides/README.md", "guides/set-up.md", "guides/find-your-way.md"],
      },
      {
        label: "Bring your money in",
        files: ["guides/accounts.md", "guides/connect-a-bank.md", "guides/import-a-file.md"],
      },
      {
        label: "Day to day",
        files: ["guides/transactions.md", "guides/reconcile.md"],
      },
      {
        label: "Plan your month",
        files: ["guides/budget.md", "guides/categories.md", "guides/targets.md"],
      },
      {
        label: "Let reeve do the sorting",
        files: ["guides/payees.md", "guides/rules.md", "guides/schedules.md"],
      },
      {
        label: "See where it goes",
        files: ["guides/dashboards.md", "guides/reports.md"],
      },
      {
        label: "Keep it safe, take it further",
        files: [
          "guides/undo-and-backups.md",
          "guides/shortcuts.md",
          "guides/agents.md",
          "guides/pi.md",
        ],
      },
    ],
  },
  {
    id: "technical",
    label: "Technical",
    home: "technical/README.md",
    sections: [
      {
        label: "How it works",
        files: [
          "technical/README.md",
          "technical/ledger.md",
          "technical/budget.md",
          "technical/operations.md",
          "technical/processes.md",
          "technical/bank-data.md",
          "technical/web-app.md",
        ],
      },
      {
        label: "In depth",
        files: ["technical/packages.md", "technical/bank-sync.md", "technical/bank-payees.md"],
      },
      {
        label: "Work on reeve",
        files: ["technical/contributing.md", "technical/testing.md"],
      },
      {
        label: "Rules for changes",
        files: ["rules/README.md", "rules/scope.md"],
        groups: [
          {
            label: "The money",
            files: [
              "rules/model.md",
              "rules/ledger.md",
              "rules/budget.md",
              "rules/rules-and-payees.md",
              "rules/bank.md",
              "rules/purchases.md",
            ],
          },
          {
            label: "The app",
            files: [
              "rules/shell.md",
              "rules/panes-and-alerts.md",
              "rules/look.md",
              "rules/reports.md",
              "rules/docs.md",
              "rules/pi.md",
            ],
          },
          {
            label: "The code",
            files: ["rules/boundaries.md", "rules/code.md", "rules/fence.md"],
          },
        ],
      },
      {
        label: "Plans",
        files: [
          "specs/bank-line-provenance.md",
          "specs/purchases-freeze.md",
          "specs/purchases-needs.md",
          "specs/purchases-reference.md",
        ],
      },
    ],
  },
];

export const filesOf = ({ sections }: DocTrack) =>
  sections.flatMap(({ files, groups = [] }) => [
    ...files,
    ...groups.flatMap((group) => group.files),
  ]);
