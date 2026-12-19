# ATX Cleaning crew app

Scheduling for ATX Cleaning Co: you send job requests, crews accept them or suggest other times
from their phones, everything lands on each crew's calendar, and Notion stays in sync both ways.

## What it does

**You (admin, laptop or phone)**
- Home: jobs needing a time picked, today's cleans, requests waiting on a crew, and an activity feed of everything that happened.
- New job request: client, date/time, estimated hours, clean type, add-ons, price, and crew pay (an exact amount or a range).
  It goes to the client's regular crew, one crew you pick, or all crews (first to accept gets it). It shows whether each crew is already busy then.
- Calendar: every crew's week side by side, including the busy blocks for their own outside jobs.
- Clients: set a regular crew per client. Crews: add people (phone + password logins), and **Try it as this crew** to click through what they see.
- Alerts (text + feed) when a crew accepts, suggests other times, or finishes a job. The "finished" alert includes the time taken, the price, and how the client pays.

**Crews (phone, Spanish or English)**
- My schedule: their ATX jobs and their own outside jobs, two weeks at a time.
- Requests: home size, address, date/time, add-ons, and pay. **Accept** puts it on their calendar. **Suggest other times** texts the client the options through Quo, and you confirm the client's pick in the app.
- Job day: **Start** starts a timer, **I'm done** stops it, and they can take or upload photos.
- Add my own job: their non-ATX cleans, once or repeating weekly, every 2 weeks, or monthly. They show as busy to you.

**Online booking on atxcleaningco.com**
- Clients pick a clean type, home size, how often, and add-ons, and see the price as they go.
- They see live open start times. A time is open when a crew is free for the whole job plus the travel buffer on both sides,
  counting ATX jobs, requests waiting on that crew, bookings waiting on you, the crew's own outside jobs, and their Google Calendar.
  Job length comes from the clean type, size and add-ons (`lib/pricing.ts`).
- Clients are recognized by phone or email. An existing client only sees their regular crew's openings, and their booking goes
  straight to that crew (or onto the calendar, or to you, per **Settings → Online booking**).
- New clients land on your Home screen as **New online bookings** with the price calculated. Approve picks the crew, creates the
  client (and pushes them to Notion), and either sends the request or puts it on the calendar. The client gets a confirmation text
  once a crew has it.
- Settings: days, hours, travel buffer, minimum notice, how far ahead, closed dates, default crew pay %, and an on/off switch.

**Test mode** (on by default): every text, to crews and clients, goes to your phone instead, labeled with who it was meant for.

## Setup (about 45 minutes, once)

### 1. Database: Supabase (free)
1. Create a project at supabase.com.
2. **Connect** → Transaction pooler → copy the URI (port 6543) and put your DB password in it. This is `DATABASE_URL`.
3. **Project Settings → API**: copy the Project URL (`SUPABASE_URL`) and the `service_role` secret (`SUPABASE_SERVICE_KEY`). These are for photos.

The tables create themselves the first time the app runs.

### 2. Hosting: a second Netlify site (free)
1. Netlify → Add new site → Import from GitHub → `atx-cleaning-co`.
2. **Base directory: `crew-app`**. Netlify detects Next.js on its own.
3. Add the environment variables below, then deploy.
4. **Domain management → Add a domain → `app.atxcleaningco.com`.** The booking form on the main site talks to the app through this address (see `/_redirects` at the repo root), so it's required for online booking.

### 3. Environment variables

| Name | What it is |
|---|---|
| `DATABASE_URL` | From Supabase step 2 |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | From Supabase step 3 (photo storage) |
| `SESSION_SECRET` | Any long random string (32+ characters) |
| `CRON_SECRET` | Another random string (protects the 5-minute Notion sync) |
| `APP_URL` | The app's address, e.g. `https://app.atxcleaningco.com` (goes in the login text to crews) |
| `ADMIN_PHONE` | Your cell. Test-mode texts and alerts go here |
| `TEST_MODE` | `true` to start. Set `false` to go live |
| `NOTION_TOKEN` | Step 5 |
| `GOOGLE_SERVICE_ACCOUNT_JSON`, `ADMIN_GOOGLE_EMAIL` | Step 6 |
| `QUO_API_KEY`, `QUO_FROM_NUMBER` | Step 7 |

### 4. First login
Open the app. The first visit shows **First-time setup**, where you create your admin login (your phone + a password).
Then on **Crews**, add each crew (e.g. Helen, Yemi). Set "Name in Notion's Cleaner column" so past cleans match up.

### 5. Notion (two-way sync)
1. Go to notion.so/profile/integrations → New integration (internal) → copy the secret into `NOTION_TOKEN`.
2. In Notion, open **ATX Cleaning Co** → `•••` → Connections → add the integration.
3. In the app, **Settings → Sync from Notion now**. After that it syncs every 5 minutes.
   - App changes are written to Notion right away.
   - Notion changes reach the app within 5 minutes.
   - A **Crew** column is added to your Notion Clients database, which is the "regular crew" setting.
   - A **Pending** cleaning you add in Notion becomes a request in the app and texts that crew.
   - To remove a job, set it to Cancelled. Deleting a Notion page doesn't remove it from the app.

### 6. Google Calendar
1. console.cloud.google.com → new project → enable **Google Calendar API**.
2. IAM & Admin → Service accounts → create one → Keys → Add key → JSON. Paste the whole file into `GOOGLE_SERVICE_ACCOUNT_JSON`.
3. `ADMIN_GOOGLE_EMAIL` = your Gmail. Each crew calendar is shared with you, so they all appear in your Google Calendar.
4. In the app, **Crews → Crew settings → Create this crew's Google Calendar** (new crews get one automatically).

### 7. Quo texting
1. In Quo: Settings → API → create a key → `QUO_API_KEY`.
2. `QUO_FROM_NUMBER` = your Quo number, like `+15125551234`.
3. Texting through the API may require Quo's business texting (A2P) registration. Quo will tell you if it's needed.

### 8. Go live
1. Test as each crew with **Try it as this crew**.
2. Add each person on Crews and use **Text them the app link**.
3. Set `TEST_MODE=false` and redeploy.

## Running it locally
```
cd crew-app
npm install
cp .env.example .env.local   # fill in DATABASE_URL and SESSION_SECRET at minimum
npm run dev
```
