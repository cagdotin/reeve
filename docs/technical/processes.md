# One server, one computer

reeve is a small server and the programs that talk to it, all on your own computer. This page says what runs, where your data is, and what happens when something stops.

```mermaid
flowchart LR
  desk[Desktop app] --> srv[reeve server]
  web[Browser] --> srv
  cli[Commands and agents] --> srv
  pi[Pi Roam] --> srv
  srv --> books[(Your books)]
```

## Who starts the server

Only one server runs for your data at a time.

- **The desktop app** looks for a running server and uses it. If there is none, the app starts one and stops it when you quit.
- **Pi Roam** does the same when you first open reeve there.
- **`reeve serve`** starts one by hand, and you use reeve in a browser at `http://127.0.0.1:4620`.
- **Commands and local agents** use a running server too. Without one, they open the book themselves, do the work, and need nothing else running.

A server that starts leaves a small file with its address next to your books. That is how the others find it. A lock makes sure that a second server cannot start by accident, and the system releases the lock even if the server crashes.

If a server is there but does not answer, or is a version that does not fit, a command says so and stops. It does not change the book while that server may be using it.

## Changes show up at once

After each change, the server announces which book changed. Every open window hears it and reads that book's figures again. So when an agent categorizes a purchase, you see it on your screen without a reload.

A command that works on the book without a server has nobody to announce it. The change is safe in the book, and a window shows it the next time it reads.

## Where your data is

Everything is in one folder, called the **home**. It is `~/.config/reeve` unless you choose another with `REEVE_HOME`.

| In the home   | What it holds                                           |
| ------------- | ------------------------------------------------------- |
| `books`       | One SQLite file for each book                           |
| `backups`     | The copies that reeve makes by itself                   |
| `bank`        | The key to your bank provider, which is never in a book |
| `config.json` | Which book opens by default                             |
| `server.json` | The address of the running server                       |

## Backups happen by themselves

reeve copies a book the first time it opens on a day, and keeps the copies of the latest 7 days. It also makes a copy before an update changes the format of a book. Without that copy, the update does not run.

Each copy has to pass a check before an older one goes. reeve also keeps the fullest older copy for as long as the book has less in it, so a loss does not push out the good copy.

These copies are on the same disk as the book. They help with a mistake and do not help with a broken disk, so save a backup somewhere else too. Do not copy a file over a book yourself, because that can damage it. Restore the backup instead. reeve then makes a new book from it.

## What this gave up

reeve has no sign-in and no sync. The server listens only on your own computer and refuses requests that other websites make. In return there is no merge of two versions of your budget, and no password to lose.

It also means that any program you run on the computer can reach your book, as it can reach your other files. To use reeve from a phone or with someone else, go through Pi Roam. It signs people in and decides what each may do.

:::More{title="What if two programs open one book?"}

A command that runs without a server can meet another program on the same book. SQLite makes them take turns, so the book stays correct. If one waits more than 10 seconds for the other, it gives up with an error.

:::

:::More{title="What if the server crashes?"}

The desktop app and Pi Roam start their server again. After five failures in a row, the desktop app stops trying and shows the reason.

A change that was under way is not half done. It either finished before the crash or never happened.

:::

## Next

:::Links

- [One list of operations](operations.md) What the server answers.
- [The web app](web-app.md) What the windows show and how they refresh.
- [Undo and backups](../guides/undo-and-backups.md) How to save a backup and bring one back.

:::
