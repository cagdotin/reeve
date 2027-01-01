# Use reeve in Pi Roam

If you use Pi Roam, reeve can run inside it, with an accountant in a chat beside your budget. You see the same books as in the desktop app, from any device where you are signed in to your Pi.

## Install it

Do this on the computer your Pi runs on.

:::Careful

A plugin can reach everything in your Pi. Read its code first if you do not know who wrote it.

:::

::::Steps

:::Step{title="Build the plugin"}

```sh
git clone https://github.com/cagdotin/reeve.git && cd reeve
mise run setup
pnpm package:pi
```

This makes a folder, `apps/pi/release`. Keep it, because Pi loads reeve from there.

:::

:::Step{title="Add it to Pi"}

Open Pi's Plugins page, choose **Add plugin**, and give it the full path of `apps/pi/release`.

:::

:::Step{title="Open reeve"}

Reload the page, then open the reeve tile on Pi's Home. The first time, the owner of the Pi has to open it.

:::

::::

## Talk to the accountant

Choose **Steward** in reeve's sidebar to open the chat. It knows which page you have open, so you can ask "Why is this so high?" and it can look. It can also open a page for you, or fill in a transaction and leave **Save** to you.

Reading and everyday changes happen without a question, and you can undo them. Some changes wait for your approval. The main ones are when it wants to:

- delete or merge something
- apply your rules to existing transactions
- connect a bank or fetch from it
- use files on the computer, or add, restore or delete a whole book

The chat then shows the change in words. Choose **Approve** or **No**. Only a person can answer, and the accountant never sees or sets your bank credentials.

:::More{title="Can it look over my budget by itself?"}

Yes, but this is off until you switch it on. Open **Chats**, choose **Settings**, and find **Review**. Choose **Every week** or **Every month**.

The first review comes at the start of the next week or month, while Pi is running. The accountant writes it in a chat of its own and changes nothing.

:::

:::More{title="Who else can see my budget?"}

Only you, until you share it in Pi. What another person may do depends on the role you give them. A Viewer can look. A Participant can also change the budget. An Admin can also use files, whole books and bank credentials.

:::

:::More{title="What if it says another version of reeve is running?"}

Quit the desktop app and press **Try again**. Both use the same books, and only one version of reeve can serve them at a time.

:::

:::More{title="How do I update or remove it?"}

To update, run these in the reeve folder. Then apply the change on Pi's Plugins page.

```sh
git pull
mise run setup
pnpm package:pi
```

To remove it, remove the plugin on the same page. Your books stay on the computer.

:::

## Next

:::Links

- [Let an agent or the terminal help](agents.md) Use another agent with the same books.
- [Find your way around](find-your-way.md) What each page of reeve is for.

:::
