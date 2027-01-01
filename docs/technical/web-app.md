# The web app

reeve has one app, and you meet it in a browser, in a desktop window, on a phone, and inside Pi Roam. A page that exists in one of them exists in all of them.

## One app in four places

- **In a browser**, the reeve server sends the app to you.
- **On the desktop**, a window built with Electron shows that same app. It adds what a browser cannot do, such as starting the server.
- **On a phone**, the app changes its layout when the screen is narrow. There is no second, smaller app. A phone reaches it through Pi Roam, because the server itself answers only its own computer.
- **In Pi Roam**, the app fills the main area with a chat beside it, and its agents work on the same book.

Actual Budget has separate pages for phones. reeve shares them, so a page cannot be missing on one of the two. In exchange, every page has to work at two widths. A few things stay on the computer, such as dragging categories in the budget.

## How a page reads and writes

The app does not hold your book. It asks the server for what a page shows, and it sends each change as an operation. These are the same operations that commands and agents use.

The figures come from the server too. If the app computed its own report totals, an agent that asks for the same report could get another number. The app draws what the server worked out.

This means the app needs the server. If the connection drops, the app says so and tries again. You cannot keep budgeting while the server is gone.

## How it stays fresh

The app listens to the server for news. After any change to a book, the server says which book changed, and the app reads the figures on the screen again. Your own change, an agent's change, and an undo from the command line all work like this.

reeve refreshes the whole book and does not try to work out which figures a change could touch. That is more reading than strictly needed. A missed figure would be worse, and the server is on the same computer.

## The docs are part of the app

You can read these pages in the app. They are plain text files, so they also read well outside it.

Some guides have live parts, such as a form that adds an account. A live part uses the same operations as the rest of the app. What you do there changes your open book, and undo reverses it.

:::More{title="What is the app built with?"}

The app is written in TypeScript with Effect, as the server is. The desktop window is Electron. It uses no React. Only the small part that plugs into Pi Roam does, because Pi Roam's own pages are React.

One language and one library from the ledger to the screen means that the app and the server share their definitions. If an operation changes, the parts of the app that use it stop compiling until someone fixes them.

:::

:::More{title="What happens to my typing if the server stops?"}

The desktop app shows the problem over the page and leaves the page in place. What you typed is still there when the server answers again.

:::

## Next

:::Links

- [One server, one computer](processes.md) What the app talks to.
- [Find your way around](../guides/find-your-way.md) A tour of the screens.
- [Shell](../rules/shell.md) The frame, the pages, and the phone layout, for people who change the code.

:::
