# The night watch

A regular check that Premium Planner works, that what's online is what's in the code, and that the backups
in Google Drive are real ones. It started because two blank backups were saved on Dec 27, 2026 and nothing noticed.

`npm run night-watch` does the checking. It only looks, and it prints how many things a backup holds, never what they are.

## How to run it

1. Be on the latest `main`, then `npm ci`.
2. In Google Drive, find the folder **Premium Planner Backups** and download its three newest files into a new
   empty folder **outside this repository**. Only read from Drive. If Drive can't be reached, go on without them.
3. `npm run night-watch -- --backups <that folder>` (without `--backups` if there are no files).
   It takes a few minutes, most of it the browser checks. If a browser check fails, run it once more:
   one that fails only once is worth a mention, not a fix.
4. Delete the downloaded backups.

## What to report

A few lines in plain words: what's fine in one sentence, then each problem with what it means and what to do.
Say what wasn't checked. If everything is fine, say so in one or two sentences.

- Never repeat anything written in a backup. This repository is public: nothing from a backup, no amounts and no
  names go in a commit, a branch, a pull request or a file here.

## What may be done about a problem

- **The code:** find the cause and prepare a fix with a test, on a branch of its own. Then stop and say what it does.
  A night watch fix is published only after Cameron says yes. (The rule in `CLAUDE.md` about merging without asking is
  for work Cameron asked for.)
- **Backups:** say what to press. For a missing, late or blank one that is Settings → Backups → **Back up now**, on the
  device that has everything. Never delete, move or change files in Drive.
- **The sign-in and reminders service:** say what's wrong and point to `service/SETUP.md`. Only Cameron can change it.

## What each line means

| Line | Checks |
|---|---|
| Code style, Logic checks, Build, Browser checks | The same tests as before publishing |
| Known security holes in libraries | npm's list of reported problems |
| Live site | Every file online is the one this code makes |
| Live site in a browser | It opens, and opens again with no internet |
| Sign-in and reminders service | It answers, has its settings, and runs this version |
| Backups in Google Drive | The newest one is full, can be restored, is at most 37 days old, and isn't suddenly much smaller |

It can't see the sync file itself: Google keeps it in a hidden place that only the planner can open.
