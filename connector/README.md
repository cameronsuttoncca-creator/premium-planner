# Planner connector (a trial)

Lets any Claude chat look at and change the planner: "add the dentist on Tuesday at 3 and move my reading to Wednesday".

**This is a trial. The connector itself isn't published, and it has only ever run with a made-up planner.** The planner's side (Settings → Claude, Step 265) is in the app, switched off until you turn it on.

Try it on a computer with `npm run connector:try`. That starts it at `http://localhost:4320/mcp` with a made-up planner and a pretend Google, and forgets everything when stopped. The checks run with `npm test`.

## How it works

1. The planner writes a **window**: a small list of tasks and calendar items for Claude. Titles, days, times and repeats only. No notes, steps, amounts, money items, health, journal or anything else.
2. Claude reads the window through the connector. When you ask for a change, the connector leaves a **note** beside it. It never writes to the planner's own data.
3. The next time the planner is opened, it makes the noted changes with its own rules, and remembers how to undo each one. The order is always: make the change, sync it, show it in the window, then throw the note away.

Why notes: Google Drive can't refuse a save that lands on top of another device's. If the connector saved the planner itself, it could cover something you just did. Notes are only ever added, so nothing is covered, and the same note can't be made twice.

## What Claude can do

| Only looks | Changes |
|---|---|
| `look_at_days`, `find`, `recent_changes` | `add_task`, `add_calendar_item`, `move`, `finish_task`, `undo_change` |

There is no tool that deletes. `undo_change` only undoes what Claude did, and only if you haven't changed the item since. Repeating or several-day calendar items can't be moved. Every day comes with its weekday, and the two must match, so a wrong date is caught.

## Signing in

You add the connector in Claude's settings once. It shows a page saying what Claude will and won't be able to do, then sends you to Google. Only the one allowed Google account gets in. The connector keeps nothing: Claude's key is Google's sign-in, locked so Claude can't read it. Each key lasts an hour and renews by itself. Removing the planner's access on your Google Account page stops it at once.

## Before it could be used for real

- **Done in Step 265:** the planner's side, and `driveStore.js`, which reads the window and leaves notes in the planner's hidden Drive folder. Both have only been tried with a pretend Drive.
- **Google's permission covers that whole hidden folder**, including the planner's sync copy. The connector's code doesn't open that file, but Google can't be told to forbid it.
- **A second Worker in Cloudflare**, with its own secrets, and its address added in Google Cloud. `ALLOW_THIS_COMPUTER` must stay off there.
- **Speed:** Cloudflare's free plan allows 10 ms of work per request. A crowded month (400 tasks, 80 of them daily) took 7 to 12 ms here.
- **Not tried:** claude.ai itself, a phone, real Google sign-in, and Cloudflare.
