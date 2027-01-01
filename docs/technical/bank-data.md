# From a bank line to a transaction

A bank describes a purchase in its own words, such as a shop's name mixed with a card number and a time. This page follows one such line until it is a transaction with a payee and a category.

```mermaid
flowchart LR
  bank[Bank] --> line[Line, kept as sent]
  line --> payee[Payee]
  payee --> rules[Rules]
  rules --> match{Known already?}
  match -->|no| new[New transaction]
  match -->|yes| same[Same transaction]
```

## The line arrives

Lines come in two ways. You import a file from your bank, or reeve fetches them through [Enable Banking](https://enablebanking.com), a company that connects to banks. Both ways lead to the same steps.

For fetching, you register with Enable Banking yourself, and the key stays on your computer. reeve has no server in the middle that could see your data. reeve only reads, and it never asks for the right to make a payment. What you give up is a one-click setup.

reeve takes booked lines and leaves pending ones. A bank can still change or drop a pending line, and then your book would be wrong for a while. The price is that a purchase shows up when the bank books it, often a day or more later.

## reeve keeps what the bank sent

reeve stores a fetched line whole, exactly as it came, and never changes it. Everything after this step is reeve's reading of the line. If that reading is wrong, the original is still in your book, on your computer.

## The payee

For a transfer, the bank usually names the other party. For a card payment, it often sends only text:

> TABAK TRAFIK 4100 K2 04.11. 16:20

Used as it is, every visit would be a new payee, because the time changes. So reeve removes the parts that change from one purchase to the next, such as days, times, card numbers, and amounts. It knows the formats of some banks and uses general rules for the others. The notes keep the full text.

The goal is the same name every time, even if it is not a pretty one. You rename it once, and reeve renames the later ones for you. reeve does not use a paid service for nicer names, because such a service would see every purchase you make.

## The rules

Your rules run next. They can set the category, rename the payee, split the amount, or turn the line into a transfer. A rule can also look at the other party's account number, which only a fetched line has.

Text from a bank is written by strangers. Anyone can send you one cent with any message they like. reeve treats that text as data only, and it tells agents to do the same.

## The same purchase twice

You may have typed a purchase in by hand, or imported a file that overlaps the last one. For each line, reeve looks for a transaction that is already there:

1. One with the same id from the bank.
2. One that an earlier import made from the same row.
3. The closest one with the same amount, within 7 days.

A match keeps your transaction, with your category. Otherwise the line becomes a new one.

reeve cannot always be sure. When it has to choose between a possible double and a lost purchase, it accepts the double and tells you. You can see a double and merge it. You cannot see a purchase that is missing.

:::More{title="What if I delete a transaction from the bank?"}

reeve remembers each line an account has taken. If you delete the transaction, the next fetch leaves that line out, so it does not come back by surprise. You can bring it back yourself. Actual Budget imports a deleted line again by default.

:::

:::More{title="What if reeve cannot read a line?"}

reeve never guesses an amount or a date. In a file, it names the row and the problem. In a fetch, the other lines still come in, and reeve says which could not. If the dates in a file can be read in more than one order, it asks you which is right.

:::

:::More{title="How often does reeve fetch?"}

Each linked account gets four fetches a day, the limit that banks set for a fetch with no person present. You can go past the limit yourself, and then the bank may refuse. reeve fetches by itself only if you turn that on, and then every 6 hours while it runs.

:::

## Next

:::Links

- [Connect a bank](../guides/connect-a-bank.md) Set up fetching, step by step.
- [Bank payees](bank-payees.md) How reeve finds a shop's name, in depth.
- [Bank rules](../rules/bank.md) Every decision, for people who change the code.

:::
