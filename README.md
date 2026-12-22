# KhajaOS — deployable export (GitHub + Netlify + Supabase)

The full KhajaOS restaurant platform: SaaS landing, auth & roles, owner
dashboard, menu builder, per-table / branch / takeaway QR ordering with staff
pop-up + sound alert, POS & billing (NPR), Table & Reservations cards with
4-digit codes and Receive Orders toggle, kitchen display (KDS), orders,
inventory with recipe deduction, staff, reports, super admin and
subscriptions.

- **Frontend:** React + TypeScript + Vite + Tailwind CSS
- **Backend:** one Netlify Function (`netlify/functions/api.ts`) running the
  same server actions as the Muse Space, with tenant isolation enforced on
  every call (session → user → restaurant membership → role/module)
- **Database:** Supabase Postgres via `SUPABASE_DATABASE_URL`
  (Transaction pooler). Schema + RLS in `supabase/schema.sql`
- **QR codes:** table/branch/takeaway QRs encode this site's own public
  origin — `https://your-site.netlify.app/?menu={slug}&table={tableId}` —
  so a phone camera scan opens that restaurant's menu locked to that table,
  no login. Pretty guest links `/menu/{slug}` also work. Settings → Public
  menu URL is only an override for a custom domain.

No secrets are in this code. The database connection string lives only in
Netlify environment variables (see `.env.example`).

## Deploy in ~10 minutes

### 1. Create the Supabase database
1. Go to [supabase.com](https://supabase.com) → **New project** (pick a region
   near Nepal, e.g. Singapore; save the database password).
2. Open **SQL Editor → New query**, paste the whole of
   `supabase/schema.sql`, and click **Run**. It creates all tables, indexes
   and Row Level Security policies. Safe to re-run.
3. Go to **Project Settings → Database → Connection string** and choose
   **Transaction pooler** (port **6543**). Copy that string — it looks like
   `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres`.

### 2. Deploy to Netlify
Option A — GitHub (recommended, auto-deploys on push):
1. Push this folder to a GitHub repository.
2. Netlify → **Add new site → Import an existing project → GitHub** → pick
   the repo. Build settings are read from `netlify.toml`
   (`npm run build`, publish `dist`, functions `netlify/functions`).

Option B — drag & drop:
1. Run `npm install && npm run build` locally.
2. Netlify → **Add new site → Deploy manually** → drop the project folder
   (Netlify CLI `netlify deploy --prod` also works and picks up functions).

### 3. Set environment variables
Netlify → your site → **Site settings → Environment variables → Add**:
- `SUPABASE_DATABASE_URL` = the Transaction pooler string from step 1.3
- *(optional)* `ALLOW_DEMO_LOGINS` = `true` to show one-tap demo logins
  while testing. Remove it (or set `false`) for production.

Then **Deploys → Trigger deploy → Deploy site** so the variables take effect.

### 4. First run
Open your site. On the first request the backend seeds subscription plans and
demo restaurants automatically (idempotent — it never overwrites your data).
Register your own restaurant from **Start Free Trial**, add menu items and
tables, then open **QR Codes**.

### 5. Verify a table QR (logged out)
1. In **QR Codes**, find a table code and read the link printed under it —
   it should start with your Netlify domain:
   `https://your-site.netlify.app/?menu=...&table=...`
2. Open that exact link in a private/incognito window (or decode the printed
   QR with your phone camera). The restaurant menu opens with
   “Table … — you are ordering for this table”, no login.
3. Place a test order. In the staff view (logged in), a pop-up
   “New order — Table … · QR order” appears with a sound chime, and the order
   shows in Orders and the Kitchen display.
4. Print the table codes and put them on the tables.

## Notes
- Payments (Cash / eSewa / Khalti / Fonepay) are recorded only after staff
  confirm receipt — no fake confirmations. Real wallet gateways need your
  merchant accounts and API keys; add them as Netlify env vars when ready.
- VAT/PAN fields are prepared; no IRD/CBMS certification is claimed.
- Uploaded menu images are stored on the item row as data URLs, so no
  separate storage bucket is needed.
- Local development: copy `.env.example` to `.env`, set
  `SUPABASE_DATABASE_URL`, run `npm install`, then `netlify dev`
  (frontend + functions together) or `npm run dev` for the frontend only.
