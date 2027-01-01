# JARVIS: talking freely, and the Draco voice

After this, JARVIS understands your own words, and answers in a lifelike voice.
You do it once, on a computer, in about 15 minutes. After that, each device has its own switch.

Button names change now and then, so look for the closest match. If something looks different from what's written here, stop and ask Claude before going on.

**What it costs:** Claude charges a small amount for each question, about a tenth of a cent. At 20 questions a day that's roughly $0.50 to $1.50 a month. The smallest amount you can buy is $5, and it expires after a year. Draco is free for about 20 short answers a day; after that, your device's own voice takes over until the next day. On Cloudflare's free plan it can't charge you.

**You only want the voice?** Do Part 2, and then Part 3 without step 1.

## Part 1: your key for Claude

This is separate from a Claude subscription.

1. Open https://platform.claude.com and sign in, or make an account.
2. **Add credit.** Open https://platform.claude.com/spending/billing, press **Buy credits**, and buy $5. Leave **auto-reload** off, so it can never charge you by itself.
3. **Set a limit.** Open https://platform.claude.com/spending/spend-limits and set the **Monthly spend limit** to a small amount, such as $5.
4. **Make the key.** Open https://platform.claude.com/keys/api-keys and press **Create key**. If it offers other ways to connect, choose **Somewhere else**. Name it `Premium Planner`.
5. Copy the key. It's only shown once. **Don't paste it into a chat, a file or the planner:** it only goes into Cloudflare, in Part 3.

## Part 2: the new code

1. Open [the new code](https://github.com/cameronsuttoncca-creator/premium-planner/blob/main/service/paste-into-cloudflare.js) and press the **Copy raw file** button (two small squares, above the code).
2. Open https://dash.cloudflare.com, then **Workers & Pages**, then `planner-sign-in`, and press **Edit code**.
3. Click in the code, select all of it (Ctrl+A, or Cmd+A on a Mac), paste, and press **Deploy**.

## Part 3: the key and the voice

1. In the same Worker, open **Settings → Variables and Secrets** and press **Add**. Choose the type **Secret**, name it `ANTHROPIC_API_KEY` (exactly, in capitals), paste the key as its value, and press **Deploy**.
2. Open **Bindings** (it may be under **Settings**), press **Add**, choose **Workers AI**, and name it `AI` (exactly, in capitals). Press **Deploy** if it asks.
3. Open https://planner-sign-in.cameron-sutton-cca.workers.dev. It should show all of these:

   `"version":8` `"ready":true` `"jarvis":"ready"` `"voice":"ready"` `"web":"ready"` `"models":["haiku","sonnet"]`

   - `"jarvis":"no-key"`: the name in step 1 isn't exactly `ANTHROPIC_API_KEY`.
   - `"voice":"no-voice"`: the name in step 2 isn't exactly `AI`.
   - No `jarvis` or no `web` at all: the new code from Part 2 isn't in place.

**If anything else stops working,** go back to the version before: in the Worker, open **Deployments**, find the one before the newest, and choose **Rollback**.

## Part 4: the planner

On each device where you want it:

1. Open the planner. If a new version bar appears, press **Reload**.
2. Go to **Settings → JARVIS → Claude** and switch on **Talk freely**. The voice changes to Draco, unless you had picked one yourself; then choose **Draco** on the **Voice** tab.
3. On the **Voice** tab, press **Test** to hear it.
4. Wake JARVIS and say "How does my week look?"

Notes and journal, money, health, the web, Google Calendar and deleting are all off until you switch them on, on the **Access** tab. **Everything** switches on all of them at once.

## Searching the web

This was added later (Step 277). If you set up JARVIS before that, do Part 2 once more: the page in Part 3 then shows `"version":8` and `"web":"ready"`. Your key and the voice stay as they are.

Each search costs about 1 cent, from the same credit, and there can be at most 60 a day. If JARVIS says that web search is switched off, switch it on at https://platform.claude.com/settings/capabilities.

## Answering sooner

This was added in Step 279. If the page in Part 3 shows `"version":6`, JARVIS works, but it can only start talking once Claude has written the whole answer. Do Part 2 once more, and it can get the first sentence's voice ready while the rest is still being written. Your key and the voice stay as they are.

## Haiku or Sonnet

This was added in Step 281. If the page in Part 3 doesn't show `"models":["haiku","sonnet"]`, do Part 2 once more; until then, Haiku answers everything. Your key and the voice stay as they are.

JARVIS starts with Haiku. Pick Sonnet under **Settings → JARVIS → Claude → Which Claude answers**, or say "switch to Sonnet" and "switch to Haiku". Each device has its own choice. For one question only, start with "Ask Sonnet", like "Ask Sonnet to plan my week".

Sonnet thinks better, takes longer, and costs about 20 times as much: roughly 2 to 10 cents a question. Check that your monthly limit at https://platform.claude.com/spending/spend-limits leaves room for it. Once the limit is reached, JARVIS goes by its own rules until the next month.

## Stopping it

- **On one device:** switch off **Talk freely**.
- **Everywhere:** delete the key at https://platform.claude.com/keys/api-keys. JARVIS then goes by its own rules, and nothing more can be charged.
