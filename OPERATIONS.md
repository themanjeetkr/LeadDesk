# LeadDesk Operations Guide (For Non-Developers)

This guide explains what LeadDesk does automatically, how to spot a problem, and what to do if something stops working.

## What Runs Automatically

1. **Qualified Lead Alert (Webhook)**
   Whenever someone on the team changes a lead's status to **qualified**, LeadDesk automatically sends that lead's details to the connected external tool (such as a CRM, Slack, or automation tool), if one is configured. If the first try fails, LeadDesk tries up to **3 times** automatically before stopping.

2. **Daily Summary Check**
   Once a day, a scheduled task asks LeadDesk for a count of all new leads created yesterday (India time), grouped by status and budget.

## How to Tell If Something Failed

- **Qualified Lead Alert failed:**
  Open the LeadDesk Admin dashboard (`/admin`). Look under the lead's status dropdown. If you see a red **"webhook failed"** label and a **"Retry webhook"** button, the automatic alert did not go through. Click **Details** on that row to see the short error note and the last time LeadDesk tried.

- **Daily Summary failed:**
  The daily scheduler will report an error code instead of a success message:
  - **401 error:** The secret password between the scheduler and LeadDesk does not match.
  - **500 error:** LeadDesk or its database ran into an unexpected error while counting yesterday's leads.

- **Where to see error logs:**
  1. Sign in to **Render** (render.com).
  2. Open the **LeadDesk** service.
  3. Click **Logs** in the left menu.
  4. Look for recent lines mentioning `error` or `webhook`.

## Step-by-Step Fixes

### If you see a red "webhook failed" badge
1. Wait a minute in case the receiving service had a brief hiccup.
2. Click the **"Retry webhook"** button next to the badge.
3. If the badge turns green (**"webhook sent"**), you're done.
4. If it stays red:
   - Check that the external tool (Zapier, Make, CRM, etc.) is turned on and accepting messages.
   - Ask your technical contact to verify that **`WEBHOOK_URL`** in Render's **Environment** settings is exact and has no typos or extra spaces.

### If the daily summary returns 401
1. Open the LeadDesk service in **Render** -> **Environment**.
2. Find the setting named **`CRON_SECRET`**.
3. Open your scheduler (Render Cron Job or external scheduler tool).
4. Make sure the `x-cron-secret` header matches **`CRON_SECRET`** exactly.
5. Re-run the scheduled job once to confirm it returns success (200).

### If the daily summary returns 500 or the website won't load
1. Check **Render -> Logs** for recent error messages.
2. Check **MongoDB Atlas** to make sure the database cluster is online and not paused.
3. Do not delete or change settings like `MONGODB_URI`, `SESSION_SECRET`, or `ADMIN_PASSWORD` unless instructed.

## Who to Contact

- **Day-to-day lead or status questions:** Sales / Ops Team Lead (`TODO: add name & email`).
- **Webhook, Render, or database issues:** Developer / Tech Contact (`TODO: add name & email`).

