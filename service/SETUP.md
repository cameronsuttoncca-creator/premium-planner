# Setting up the sign-in service

This keeps Premium Planner signed in to Google. It takes about 15 minutes, once, on a computer.
Button names in Google Cloud and Cloudflare change now and then, so look for the closest match.

**Never put the Google secret in a chat, an email or this repository.** It goes from Google straight into Cloudflare.

## Part 1: Cloudflare

1. Create a free account at https://dash.cloudflare.com and confirm your email.
2. Open **Workers & Pages** (it may be under **Compute**) and create a Worker, starting from the "Hello World" example.
3. Name it `planner-sign-in` and press **Deploy**.
4. Press **Edit code**. Delete everything in the file, paste in all of `worker.js` from this folder, and press **Deploy**.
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

## Signing out everywhere

If a device is lost, open https://myaccount.google.com/connections, find the planner, and remove its access.
That ends the sign-in on every device; sign in again on the ones you still have.
