# Docs

How the documents under `docs/` are organized, written and drawn in the app.

## Two paths, and each goes deeper

Docs opens on a page with two paths. Each path starts wide and lets the reader choose to go deeper.

- **Guides** (`docs/guides/`) are for a person who uses reeve. They name what is on the screen. They never name a
  file, a function, an operation or a table of the code.
- **Technical** (`docs/technical/`) is for a person who wants to know how reeve works, or to change it. Its
  overview is readable without the code open. The pages after it each explain one idea. Only the pages under "In
  depth" name modules and files.
- **Rules** (`docs/rules/`) and plans (`docs/specs/`) are for whoever changes the code. They stay last in the technical path.

A page goes deeper in the same order: what it is in a sentence or two, then what most readers need, then details
folded in a `More`, then links to the next page down. Say a thing once, on the page that owns it, and link to it.

`apps/web/src/docs/contents.ts` lists every document, in reading order. The sidebar, the phone's contents, and
the previous and next links read it. A document that is missing there fails the test.

Enforced by: `apps/web/src/docs/contents.test.ts`

## One page, one job

- A guide is a how-to: its title is a task ("Connect a bank"), its steps are commands, and the reader sees what each step does.
- A page about a screen says what the screen is for, then how to do the common things there.
- A technical page explains: it says why, and what was given up.
- Write in the voice of the `technical-writing` and `unslop` skills. No em dashes. Sentence-case headings. Use the app's own words for its buttons, in bold.

## A document can hold live parts

Markdown stays Markdown. Where a page needs more, it uses an island: a directive that the app draws with its own component. This does
the work of MDX without React ([look](look.md), [code](code.md)) and without code inside a document. `apps/web/src/docs/islands.ts` declares each
island and its attributes, and the build fails on a name or a value that is not declared there.

| Write                                 | To get                                                            |
| ------------------------------------- | ----------------------------------------------------------------- |
| `:::More{title="…"}` … `:::`          | Details folded under their title                                  |
| `::::Steps` with `:::Step{title="…"}` | Numbered steps; the outer fence has one more colon than the inner |
| `:::Note` and `:::Careful`            | An aside, and a warning that comes before the step it guards      |
| `:::Links` around a list of links     | Rows that lead on: each item is a link, then one sentence         |
| `::::Paths` with `:::Path{track="…"}` | The two paths on the front page of the docs                       |
| `:Go[Budget]{page="budget"}`          | A link to a page of the app                                       |
| `:Key{name="undo"}`                   | A shortcut, as `keys/keys.ts` has it                              |
| `::SetupProgress`                     | What the open book has already, read from the book                |
| `::NameBook`                          | Name, currency and budget type of the open book                   |
| `::StarterCategories`                 | Common categories to add to the book                              |
| `::AddAccount`                        | A form that adds an account, and the accounts there are           |
| `::BankKey` and `::BankLinks`         | The bank setup of Settings                                        |

- A live part changes the open book through the same operations as the rest of the app, so undo reverses it and every
  page shows it. It reads the book, so a step that is done says so.
- Use a live part only in a guide, and where the reader would otherwise leave the page to do the same thing.
- On GitHub a directive shows as text. A page must still make sense there.

Enforced by: `apps/web/src/docs/contents.test.ts`, `apps/web/src/docs/live-parts.test.ts`, `packages/e2e/test/docs.e2e.ts`, `vite build`
