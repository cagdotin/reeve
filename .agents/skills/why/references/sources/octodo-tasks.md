# octodo tasks

## What this source contains

This repo tracks its own work in octodo, workspace `REE`, on the octodo server.

- The task body: the problem, the plan, decisions, and notes, often written before the code.
- Fields: `id` (such as `REE-12`), `title`, `status`, `list`, `priority`, `tags`, `due`, `created`, `updated`. The list says what area the task belongs to.
- Links: `blockedBy`, `blocks`, `mentions` and `mentionedIn` place the task in a larger effort.
- Git history up to December 2026 holds the same tasks as markdown files in `.octodo/`. It shows when an older task's plan changed, and tasks that were deleted.

## How to search it

Read tasks with `octo`, or the octodo MCP tools. Use git for the commits that mention a task, and for how older tasks read over time.

```bash
# Every task, closed ones too, and one task in full
octo list --all
octo show REE-12

# Commits that mention the task id
git log --all --oneline --grep 'REE-12'

# When text first appeared in an older task (the plan, a decision)
git log --all -S '<exact phrase>' --format='%h %cs %s' -- .octodo

# An older task's history by id, through moves and renames
git log --all -p --format='%h %cs %s' -- ':(glob).octodo/**/REE-12-*'

# A task file as it was just before the commit that deleted it
git show <deleting-commit>^:<path>
```

Read the whole task body, not just the title. For an older task, read its diffs too: a plan often changed after the code started.

## What good evidence looks like here

- A task body that states the problem the target code solves, or the approach it chose and why.
- A plan that changed between commits in the older history, showing a decision that was revised.
- A commit that names the task it finishes.
- Tags, a list or links that place the work in a larger effort.

## Common pitfalls

- **Ids, not titles or paths.** Titles, lists and old file paths change. Search by id.
- **The board is not the whole record.** A task deleted before the move to the server is only in git. No match on the board is not a null result until you have searched the history too.
- **One commit removed every file.** The commit that took `.octodo/` out of the repo deleted no task. Look for the deletion before it.
- **Stale plans.** A task written before the code may describe a plan that changed. Cross-check against the commits.

## What to return

For each relevant task: the id and title, the quoted motivation or decision from the body (with the commit where it appeared, if it came from git), its status and list, and the commits that link it to the target code.
