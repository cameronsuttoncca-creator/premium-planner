# Setting up the sign-in service

This keeps Premium Planner signed in to Google, can send reminders to your phone while the app is closed (its own part below), and can let Claude use the planner (`CLAUDE-SETUP.md`). Signing in takes about 15 minutes, once, on a computer.
Button names in Google Cloud and Cloudflare change now and then, so look for the closest match.

**Never put the Google secret in a chat, an email or this repository.** It goes from Google straight into Cloudflare.

## Part 1: Cloudflare

1. Create a free account at https://dash.cloudflare.com and confirm your email.
2. Open **Workers & Pages** (it may be under **Compute**) and create a Worker, starting from the "Hello World" example.
3. Name it `planner-sign-in` and press **Deploy**.
4. Press **Edit code**. Delete everything in the file, paste in all of `paste-into-cloudflare.js` from this folder, and press **Deploy**.
5. Note the Worker's address. It looks like `https://planner-sign-in.your-name.workers.dev`. This isn't a secret.

## Part 2: Google Cloud

1. Open https://console.cloud.google.com and choose the project you made for Premium Planner.
2. Go to **Google Auth Platform → Clients** (or **APIs & Services → Credentials**) and open the planner's web client.
3. Under **Authorized redirect URIs**, add exactly this, with the slash at the end, and save:

   `https://cameronsuttoncca-creator.github.io/premium-planner/`

4. Under **Client secrets**, add a new secret and copy it. Google may show it only once.
5. Go to **Branding** and fill in what's missing. Google keeps **Publish app** grey until this is done:
   - App name `Premium Planner`, your email as the support email, and your email under developer contact
   - Home page: `https://cameronsuttoncca-creator.github.io/premium-planner/`
   - Privacy policy: `https://cameronsuttoncca-creator.github.io/premium-planner/privacy.html`
   - Authorized domain: `cameronsuttoncca-creator.github.io`
   - Leave the logo and terms of service empty
6. Go to **Audience** (or **OAuth consent screen**) and press **Publish app**, so it says **In production**.
   If it stays in Testing, Google ends every sign-in after 7 days. You don't need to send the app for verification.

## Part 3: back in Cloudflare

1. Open the Worker, then **Settings → Variables and Secrets**.
2. Add two entries, both of type **Secret**:

   | Name | Value |
   |---|---|
   | `GOOGLE_CLIENT_SECRET` | the secret you copied from Google |
   | `ALLOWED_EMAIL` | the Google address you use for the planner |

3. Press **Deploy**.
4. Open the Worker's address in your browser. It should show `"ready":true`.

## Part 4: switching it on

Put the Worker's address in `index.html`, in the line with `sign-in-service`, and publish. Then sign in once on each device.
Google will say it hasn't verified the app, which is normal for a personal app: choose **Advanced**, then continue.

## Reminders while the app is closed (Step 208)

This adds reminders to the same Worker. It takes about 10 minutes, once, and fits Cloudflare's free plan.
Your two secrets stay as they are.

1. **The new code.** Open https://dash.cloudflare.com, then **Workers & Pages**, then `planner-sign-in`, and press **Edit code**.
   Delete everything in the file, paste in all of `paste-into-cloudflare.js` from this folder, and press **Deploy**.
2. **The storage.** Go to **Storage & Databases → KV** and create a namespace called `planner-reminders`.
   Then go back to the Worker, open its **Bindings** (they may be under **Settings**), add a **KV namespace**, and fill in:
   - Variable name: `REMINDERS` (exactly, in capitals)
   - KV namespace: `planner-reminders`

   Press **Deploy** if it asks.
3. **The timer.** In the Worker's **Settings**, find **Trigger events** (or **Triggers**), add a **Cron Trigger**, and give it the custom expression `* * * * *`, which means every minute.
4. **Check.** Wait up to 15 minutes (new timers can take a while to start), then open the Worker's address in your browser. It should show `"reminders":"ready"`.
   - `no-storage`: the variable name in step 2 isn't exactly `REMINDERS`.
   - `no-timer`: the timer hasn't run yet. Wait a little, then check step 3.
   - No `reminders` at all: the new code from step 1 isn't in place.

Then, on your phone: Home → the gear → **You** → **Reminders** → **Turn on…**, allow notifications, and press **Send a test**.

## Signing out everywhere

If a device is lost, open https://myaccount.google.com/connections, find the planner, and remove its access.
That ends the sign-in on every device; sign in again on the ones you still have.

Reminders are separate. After removing the access above, sign in again on a device you still have, open **Settings → You → Reminders**, and press **Stop on other devices**.
The lost phone can't sign up again, because the service asks Google first. This needs the service's code from Step 220 or later: its address shows `"version":3` or higher.
