# Undo, back up and restore

You can take back almost any change in reeve, and reeve copies your book by itself once a day. Read this page before you need it, and keep one copy somewhere other than this computer.

## Take back a change

Press :Key{name="undo"}. Press it again to go further back, up to the last 100 changes. To bring a change back, press :Key{name="redo"}. Without a keyboard, open search and choose **Undo** or **Redo**.

Undo takes back the latest change to the book, whoever made it. That includes an agent, the terminal and a bank sync. A change that touched many transactions at once comes back in one step.

If you undo and then change something else, you can no longer redo what you undid.

:::More{title="What can't I undo?"}

- A deleted book. Its automatic backups stay on this computer.
- Connecting, linking or unlinking a bank. Do the opposite in :Go[Banks]{page="banks"}.
- Your choice of light or dark, which belongs to this computer and not to the book.

If you undo a bank sync, its transactions go, and later syncs leave those same lines out.

:::

## Know where your money data is

A book is one file on this computer. To see where it is, go to :Go[General]{page="general"} and look at **File**. The automatic backups are in a folder named `backups`, beside the folder that holds your books.

:::Careful

Never copy or move a file over a book's own file. It can damage the book. Restore the backup as a new book instead, as shown below.

:::

## Let reeve make the daily backups

There is nothing to switch on. On each day that a book is open, reeve copies it once, and it keeps the latest 7 days. It also makes a copy before an update changes the book, and keeps the latest 5 of those.

These copies are on the same disk as the book. If the disk fails, both are gone, so make a copy of your own from time to time.

:::More{title="What does a backup warning in Settings mean?"}

:Go[Books]{page="books"} shows a warning under a book when a backup failed, when the book is damaged, or when it holds far less than it did. While a book is damaged, reeve deletes none of its older backups. If the book shrank because you removed things yourself, there is nothing to do.

:::

## Make a copy of your own

The app has no button for this yet. Use the terminal, in the folder you run reeve from:

```sh
bin/reeve export book ~/Desktop/my-budget.sqlite
```

Put the file on another disk. It is not encrypted, so keep it somewhere private. Or [ask an agent](agents.md) to export your book.

If you only want your transactions in a spreadsheet, show one account in :Go[Transactions]{page="transactions"}, open **Account actions** and choose **Export CSV**. That file is not a backup.

## Restore a copy

```sh
bin/reeve books restore ~/Desktop/my-budget.sqlite --name "Restored"
```

reeve adds the copy as a new book, and the one you have stays as it is. Open the new book from the menu with your book's name and check it.

A restored book is not connected to your bank, and it starts with nothing to undo. [Connect the bank](connect-a-bank.md) again if you keep it.

:::More{title="How do I restore an automatic backup?"}

List your books to find the id, then list the backups of that book:

```sh
bin/reeve books list
bin/reeve books check my-budget
```

The second command also checks the book for damage. Give the `path` of the backup you want to `bin/reeve books restore`.

:::

:::More{title="How do I move to another computer?"}

1. Export the book on the old computer.
2. Copy the file to the new computer.
3. Install reeve there, the same version or a newer one.
4. Restore the file, and open the restored book.
5. Connect your banks again.

After that, work on one computer. reeve does not keep two copies of a book in step.

:::

## Next

:::Links

- [Let an agent or the terminal help](agents.md) More that you can do with commands.
- [Connect a bank](connect-a-bank.md) Link your accounts again after a restore.

:::
