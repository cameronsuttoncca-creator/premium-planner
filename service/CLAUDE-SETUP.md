# Letting Claude use your planner

After this, you can ask Claude things like "What's on my planner Friday?" or "Add the dentist on Tuesday at 3".
You do it once, on a computer. There are no passwords or secrets to copy.

Button names change now and then, so look for the closest match. If something looks different from what's written here, stop and ask Claude before going on.

**Before you start:** in the planner, open **Settings → Devices & sync** and check that sync is on.

## Part 1: Google

This tells Google where it may send you back after signing in. It goes first because it can take from 5 minutes to a few hours to start working.

1. Open https://console.cloud.google.com and choose the project you made for Premium Planner.
2. Open the menu, then **Google Auth Platform → Clients**, and click the planner's web client.
3. Under **Authorized redirect URIs**, press **Add URI** and paste exactly this:

   ```
   https://planner-sign-in.cameron-sutton-cca.workers.dev/google
   ```

4. Save.

Keep the address that's already there. **Don't add, disable or delete a client secret:** the planner is using one.

## Part 2: Cloudflare

This puts the new code in the service that already keeps you signed in and sends your reminders.

1. Open [the new code](https://github.com/cameronsuttoncca-creator/premium-planner/blob/main/service/paste-into-cloudflare.js) and press the **Copy raw file** button (two small squares, above the code).
2. Open https://dash.cloudflare.com, then **Workers & Pages**, then `planner-sign-in`, and press **Edit code**.
3. Click in the code, select all of it (Ctrl+A, or Cmd+A on a Mac), paste, and press **Deploy**.
4. Open https://planner-sign-in.cameron-sutton-cca.workers.dev. It should show all of these:

   `"version":6` `"ready":true` `"reminders":"ready"` `"claude":"ready"`

5. Check that nothing else changed: on your phone, open the planner, then **Settings → You → Reminders**, and press **Send a test**. (Skip this if you don't use reminders.)

**If anything is wrong,** go back to the version before: in the Worker, open **Deployments**, find the one before the newest, and choose **Rollback**. The planner then works as it did.

## Part 3: the planner

1. Open the planner. If a new version bar appears, press **Reload**.
2. Go to **Settings → Claude** and switch on **Let Claude use the planner**.
3. Leave the planner open until it says it has synced.

## Part 4: Claude

1. On the computer, open https://claude.ai/customize/connectors.
2. Press **Add**, then **Add custom connector**. (Claude's free plan allows one.)
3. Fill in:
   - Name: `Premium Planner`
   - Address (URL):

     ```
     https://planner-sign-in.cameron-sutton-cca.workers.dev/mcp
     ```

   Leave everything else as it is, and press **Add**. Press **Connect** if it's shown.
4. A page asks **Let Claude use your planner?** Check that its address starts with `planner-sign-in.cameron-sutton-cca.workers.dev`, then press **Continue to Google**.
5. Choose the Google account you use for the planner. If Google says it hasn't verified the app, choose **Advanced**, then continue. If there's a box for the planner's own data in Google Drive, make sure it's ticked.
6. You come back to Claude, connected.
7. Open the connector's **Tool permissions**:
   - **Look at days**, **Find** and **Changes made by Claude** only look, so **Always allow** is fine.
   - For the other five, choose **Always ask** if it's there, or else **Needs approval**. In Claude's Auto mode, tools set to **Needs approval** can run without asking.

## Part 5: try it

1. Start a new chat. Press **+**, then **Connectors**, and check that Premium Planner is on.
2. Ask: **What's on my planner tomorrow?**
3. Ask: **Add a task called Connector test for tomorrow.**
4. Open the planner. After it syncs, a message says what Claude did.
5. Go to **Settings → Claude → What Claude changed** and press **Undo**.

It then works in the Claude app on your phone too.

## If something goes wrong

| What you see | What to do |
|---|---|
| Google says `redirect_uri_mismatch` | Part 1 isn't in place yet. Check the address letter by letter, wait an hour, and try again. |
| "That isn't the Google account this planner belongs to" | Start again from Claude and pick the other account. |
| "leave that box ticked" | Start again from Claude, and tick the Google Drive box. |
| "Claude can't reach the server" or similar | Open the address from Part 2, step 4. If it shows `"claude":"ready"`, tell Claude Code what the message said. |
| Claude says the planner isn't sharing anything | Do Part 3 again, and leave the planner open until it has synced. |
| Claude added something, but it isn't in the planner | Open the planner and give it a moment to sync. Changes are only made while it's open. |

## Stopping

- **For now:** switch it off in **Settings → Claude**. That deletes the list Claude reads.
- **For good:** also remove the connector at https://claude.ai/customize/connectors.
- **If you think someone else got in:** open https://myaccount.google.com/connections and remove the planner's access. That shuts Claude out, and also signs the planner out on all your devices, so you'd sign in again on each.

Don't use **Delete hidden app data** in Google Drive's own settings. That would delete the planner's synced copy.

## What is kept where

- **The list Claude reads** is in the planner's hidden Google Drive folder: titles, days, times and repeats of tasks and calendar items, and the names and dates of your trips. Tasks under Finance, titles with an amount in them and names the planner recognizes as money are left out.
- **The service** keeps nothing about this. Cloudflare may keep its own record of visits for up to 7 days, in your Cloudflare account. It shows addresses visited, including Google's one-time sign-in code, which has already been used, but not what Claude asked or was told.
- **Anything Claude looks up** becomes part of that chat.
- **Google's permission** covers the planner's whole hidden folder, including its full synced copy. The connector's code never opens that copy, but Google can't enforce that.
