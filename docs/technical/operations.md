# One list of operations

Everything reeve can do is on one list, and every way into reeve is made from that list. That is why an agent or a command can do what the app does, with the same checks.

An operation is one named action, such as "create a transaction" or "show the budget". Its entry on the list says what it does, what it needs, what it gives back, and how it can fail. The code that does the work is written once.

## What the list becomes

| You use           | It gets from the list                                     |
| ----------------- | --------------------------------------------------------- |
| The app           | A typed call for each thing a page reads or writes        |
| The HTTP API      | An address for each operation, and an OpenAPI description |
| An agent over MCP | A tool for each operation                                 |
| The command line  | A command for each operation that makes sense to type     |
| The agent skill   | A written guide to the commands                           |

Written by hand, these would drift apart. Someone would add a field to the app and forget the command, or an agent would work from an old description. Here a new operation reaches every row of this table from one entry, and an entry with no code behind it fails the checks.

It costs some freedom. An operation has to make sense without a screen, and its input has to be plain data. Some operations need a list of structured items, which is awkward to type, so they have no command. Agents still get them through MCP.

## A change happens fully or not at all

An operation that changes the book runs in one transaction of the database. If it fails halfway, the book stays as it was. This holds for an import of a thousand lines as much as for one category.

Each such change is also one undo step. reeve does not have a written "opposite" for each operation, because many ways to write would mean many chances to get an opposite wrong. Instead, the database itself records how to reverse each row that changes. Undo plays that record back.

The record knows rows and not intentions. Undoing an import takes back the whole import, and you cannot pick one part of it. reeve keeps the last 100 steps of a book.

## A wrong input is an error

If a program sends a field that reeve does not know, reeve refuses the whole call and names the field. Ignoring it would be friendlier until an agent guesses a field name, gets a success back, and writes the wrong thing. With money, a clear error is better.

:::More{title="What does undo leave alone?"}

Undo does not reach your link with a bank, or reeve's memory of which bank lines it has already seen. If you undo a bank fetch, the transactions go, and reeve still remembers the lines. The next fetch then leaves them out, and you can bring them back yourself.

Undo works inside one book. Creating or deleting a book is not a step that undo can reverse.

:::

:::More{title="Can an agent undo my work by mistake?"}

A program can say who it writes for, and then ask to undo only its own latest step. If someone else made the latest step, reeve refuses and changes nothing. The agents of reeve's app in Pi Roam always ask this way.

A plain undo, from the app or the command line, reverses the latest step whoever made it.

:::

:::More{title="What about operations that talk to a bank?"}

A bank can take seconds to answer, and reeve does not hold the book closed while it waits. Such an operation fetches first and opens a transaction for each write afterward. If one account fails, the others still come in.

:::

## Next

:::Links

- [One server, one computer](processes.md) Where the operations run.
- [The web app](web-app.md) How a page uses them.
- [Boundaries](../rules/boundaries.md) How to add an operation, for people who change the code.

:::
