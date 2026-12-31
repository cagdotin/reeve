export const POSTINGS_PATH = "packages/engine/src/ledger/postings.ts";

const WRITE =
  /\b(?:insert(?:\s+or\s+\w+)?\s+into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from|drop\s+table(?:\s+if\s+exists)?)\s+(?:["`[]?main["`\]]?\s*\.\s*)?["`[]?(?:__new_)?postings\b/iu;

export const writesPostings = (sql: string) => WRITE.test(sql);

const CHECKED_MIGRATIONS = new Set([
  "packages/engine/drizzle/20261102231701_gifted_taskmaster/migration.sql",
]);

export const migrationWritesPostings = ({
  file,
  text,
}: {
  readonly file: string;
  readonly text: string;
}): readonly string[] =>
  writesPostings(text) && !CHECKED_MIGRATIONS.has(file)
    ? [
        `\`${file}\` writes postings. SQL in a migration goes past the balance check in \`${POSTINGS_PATH}\`. Fix: leave postings alone, or test that every transaction still sums to zero and add the file to \`CHECKED_MIGRATIONS\` in \`tools/oxlint/fence/postings-writes.ts\`.`,
      ]
    : [];
