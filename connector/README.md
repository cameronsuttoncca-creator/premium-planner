# Planner connector

Lets any Claude chat look at and change the planner: "add the dentist on Tuesday at 3 and move my reading to Wednesday".

**In use since December 29, 2026.** It runs inside the planner's sign-in service on Cloudflare (`worker.js` here joins the two). Setting it up is in [service/CLAUDE-SETUP.md](../service/CLAUDE-SETUP.md). After changing anything in this folder or in `service/worker.js`, run `npm run service:build`; a test fails if you forget.

Try it on a computer with `npm run connector:try`. That starts it at `http://localhost:4320/mcp` with a made-up planner and a pretend Google, and forgets everything when stopped. The checks run with `npm test`.

## How it works

1. The planner writes a **window**: a small list of tasks and calendar items for Claude. Titles, days, times and repeats only. Trips are in it as all-day items, with just their name and dates. No notes, steps, amounts, money items, health, journal or anything else.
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

## What to know

- **Same Worker as the sign-in service.** Both need the same Google secret. Google allows two secrets per app and shows each only once, so a second Worker could mean deleting one the planner uses. The connector answers its own addresses and leaves the rest alone.
- **Same Google app as the planner.** Another one would get its own, empty hidden folder.
- **Google's permission covers that whole hidden folder**, including the planner's sync copy. The connector's code doesn't open that file, but Google can't be told to forbid it.
- **Speed:** Cloudflare's free plan allows 10 ms of work per request. In Cloudflare's own engine, a very crowded month (400 tasks, 80 of them daily) took about 10 ms from start to finish, of which about 3 is the test itself.
- **Limits:** at most 40 changes wait at once. Reading them all takes 44 requests to Google, and the free plan allows 50.
- **Tried:** the very file that gets pasted, in Cloudflare's engine (workerd), with a pretend Google and the real planner in a browser. Since then for real too: Cloudflare, Google and Claude, looking, adding a task and undoing it.
