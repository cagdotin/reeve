# How reeve works

reeve is a budgeting app that runs on one computer and keeps your money in a file you own. This page shows the whole system in a few minutes.

```mermaid
flowchart LR
  app[The app] --> ops[Operations]
  agents[Commands and agents] --> ops
  bank[Your bank] -->|read only| ops
  ops --> book[(Your book)]
  book --> budget[Budget and reports]
```

**Everything is in a book.** A book is one SQLite file. It holds your accounts, transactions, budget, rules, and reports. There is no cloud copy and no account to sign in to.

**The book is a ledger.** Every transaction says where money came from and where it went, and the two sides add up to zero. Your categories are part of that ledger, so a payment cannot leave an account without arriving somewhere.

**The budget is worked out from the ledger.** reeve stores what you assign to each category and computes what is left each time you look. If you correct an old transaction, every later month is right at once.

**There is one list of things reeve can do.** Adding a transaction is one operation. The app, the command line, and an agent all use the same ones, and you can undo each change to your money, whoever made it.

**One server looks after the book.** It runs on your computer and answers only programs on that computer. After each change it tells every open window to refresh.

**Bank data comes in and nothing goes out.** reeve can read booked transactions from your bank. It cannot move money. It keeps each line as the bank sent it, then works out the payee.

The price of this design is that reeve has no sync of its own. One computer owns the data. Another device gets in only through Pi Roam, which handles who may sign in.

## Next

:::Links

- [Every cent has two sides](ledger.md) Why money cannot go missing.
- [The budget is computed](budget.md) What is stored and what is worked out.
- [One list of operations](operations.md) Why agents can do what the app does.
- [One server, one computer](processes.md) What runs, and where your data is.
- [From a bank line to a transaction](bank-data.md) How a purchase gets its payee.
- [The web app](web-app.md) One app on every screen.

:::
