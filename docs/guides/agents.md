# Let an agent or the terminal help

An agent is an AI assistant that can read your budget and change it when you ask. Connect one to ask questions in plain words, hand over dull sorting, or do the same from the terminal yourself.

:::Careful

An agent you connect can read and change all of your books. What it reads goes to the AI service behind it. Connect only an agent you trust with your finances.

:::

## Connect an agent

The link between an agent and an app is called MCP. Most agents that run on your computer support it.

1. Keep reeve open.
2. Go to :Go[Agents]{page="agents"} in Settings and copy the **MCP server** address.
3. Add the address to your agent as an MCP server.
4. Ask it something small, such as "What did I spend on groceries last month?"

The agent works with the book that is the default. To choose which one that is, go to :Go[Books]{page="books"} and choose **Make default**.

:::More{title="How do I connect Claude Code?"}

Run this once, with the full path of your reeve folder:

```sh
claude mcp add reeve -- /path/to/reeve/bin/reeve mcp
```

Connected like this, the agent reaches your books even when reeve is closed.

:::

## Know what it can do

An agent can do almost everything you can: enter and sort transactions, move money in the budget, write rules, run reports, and fetch from a connected bank. It cannot approve a bank connection, because you do that at the bank.

Its changes show in the app at once. If you do not like one, press :Key{name="undo"}. Undo takes back the latest change first, so if you changed something after the agent did, yours goes first.

A few things cannot be undone, such as deleting a book. [Undo, back up and restore](undo-and-backups.md) lists them. Many agents ask before they use a tool, so leave that switched on for anything that deletes.

## Know who can reach it

reeve answers only programs on this computer. It has no password, so any program you run here can use it. Other devices on your network cannot, and reeve refuses requests from websites.

## Use the terminal

Run commands in the folder you run reeve from. This one lists all of them:

```sh
bin/reeve --help
```

These are good first ones:

```sh
bin/reeve accounts list
bin/reeve budget show
bin/reeve transactions ls
bin/reeve undo
```

They work on your real books, whether the app is open or not. To use a book other than the default, add `--book` and its id. `bin/reeve books list` shows the ids.

:::More{title="Can I teach my agent how reeve works?"}

Yes. reeve can write a skill, a file of instructions that many agents read. Go to the folder your agent works in and run:

```sh
/path/to/reeve/bin/reeve skills export
```

It writes `.agents/skills/reeve/SKILL.md` there. If your agent looks for skills somewhere else, name that folder with `--dir`.

:::

:::More{title="How do I read a bank file from the terminal?"}

Use `accounts list` to find your account's id. See what the file would add, then import it.

```sh
bin/reeve import preview statement.ofx --account <id>
bin/reeve import run statement.ofx --account <id>
```

:::

## Next

:::Links

- [Undo, back up and restore](undo-and-backups.md) Make a copy before you hand over a big job.
- [Use reeve in Pi Roam](pi.md) An accountant in a chat beside your budget.
- [One list of operations](../technical/operations.md) Why agents and the app can do the same things.

:::
