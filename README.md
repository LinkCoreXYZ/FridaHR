# Frida HR

A simple HR workspace for the Frida familia team. Admin manages staff, attendance, leave, and the monthly salary sheet. Staff clock in, take breaks, clock out, and request leave. The app is mobile friendly and installs like a phone app (PWA).

## What is inside

**Admin**
- Overview of who is in today, who is on break, who is on leave, and pending requests
- Add staff with their email, password, job title, joining date, and monthly salary
- Edit staff details, reset a password, or pause and restore an account
- Attendance monitor for today or any past date
- Leave requests: approve or reject, with an optional note for the staff member
- Monthly salary sheet with automatic absence deduction, editable bonus and other deduction, save, and CSV export

**Staff**
- One-tap clock in and clock out
- Start and end breaks as many times as needed
- Live work timer that pauses during breaks
- Personal monthly attendance history
- Leave requests with live status and the admin’s note

**PWA**
- Installable on Android and iPhone
- Offline fallback page and cached app files
- HR data is never stored in the offline cache

## Setup (about 10 minutes)

You need a free GitHub account and a Vercel account. Vercel will create the database through Neon, so you do not need a separate database account.

### Step 1 — Put the app on GitHub

**Easy way (browser only)**

1. Unzip `frida-hr.zip` on your computer.
2. Go to [github.com/new](https://github.com/new).
3. Name the repository `frida-hr`. Choose **Private**. Click **Create repository**.
4. On the next page click **uploading an existing file**.
5. Open the unzipped `frida-hr` folder. Select everything inside it (`src`, `public`, `scripts`, `package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `.gitignore`, `.env.example`, `README.md`) and drag it into the GitHub upload box.
6. Click **Commit changes**.

> Do not upload `node_modules`, `.next`, or the `files` folder. They are not needed. The `.gitignore` file also keeps them out of Git.

**Command line way**

```bash
cd frida-hr
git init
git add .
git commit -m "Initial Frida HR app"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/frida-hr.git
git push -u origin main
```

### Step 2 — Import the repository into Vercel

1. Go to [vercel.com/new](https://vercel.com/new).
2. Find `frida-hr` and click **Import**. If you do not see it, click **Adjust GitHub App Permissions** and give Vercel access to the repository.
3. Keep the project name `frida-hr`. The framework should show **Next.js**. Do not change the build settings.
4. Click **Deploy**. The first build can finish without any settings. If it asks for environment variables, you can skip them for now and add them in the next steps.
5. After the deploy finishes, open the project dashboard. You can change the project name under **Settings → General** if you want a nicer `vercel.app` address.

### Step 3 — Add the database

1. In your Vercel project, open **Integrations** (or **Marketplace**) and find **Neon** — or open [vercel.com/marketplace/neon](https://vercel.com/marketplace/neon).
2. Click **Install**.
3. Choose **Create New Neon Account** (or sign in to Neon if you already have an account), pick the free plan, and choose a region near your team.
4. When asked which project to connect, choose `frida-hr`. Keep **Production** and **Preview** selected.
5. Finish the setup. Vercel automatically adds `DATABASE_URL` to your project.

If `DATABASE_URL` is not added automatically, open your Neon dashboard, click **Connect**, copy the connection string, and add it manually in Vercel under **Settings → Environment Variables**.

> The app creates its own tables on first use. You do not need to run any SQL.

### Step 4 — Add admin login and settings

In Vercel open **Settings → Environment Variables**. Add these for **Production** (and Preview if you want preview deployments to work):

| Name | Value | Notes |
| --- | --- | --- |
| `ADMIN_EMAIL` | `you@yourcompany.com` | Use the email you want to sign in with. |
| `ADMIN_PASSWORD` | a strong password | At least 12 characters is a good idea. |
| `APP_TIMEZONE` | `Asia/Dhaka` | Optional. Uses the timezone name from [this list](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones). Default is `Asia/Dhaka`. |
| `NEXT_PUBLIC_CURRENCY` | `BDT` | Optional. Default is `BDT`. You can use `USD`, `INR`, `EUR`, `GBP`, and so on. |
| `AUTH_SECRET` | a long random string | Optional but recommended. Example: run `openssl rand -base64 32` and paste the result. |
| `DATABASE_URL` | automatic | Added by the Neon integration. You can also paste it yourself. |

Click **Save** after each variable.

### Step 5 — Redeploy

Environment variable changes only apply to new deployments.

1. Open **Deployments** in Vercel.
2. On the newest deployment, click the three dots → **Redeploy** → **Redeploy**.
3. Wait for the green **Ready** status.

### Step 6 — Sign in and add staff

1. Open your app URL and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
2. Go to **Staff → Add staff**. Enter the person’s name, email, password, job title, joining date, and monthly salary.
3. Share their email and password with them privately. They sign in at the same URL and see their own staff workspace.

If a staff member forgets their password, open **Staff → Edit**, enter a new password, and save.

## Install the app on a phone

- **Android / Chrome / Edge:** sign in, then tap the install icon in the top bar (or the browser menu → **Install app** / **Add to Home screen**).
- **iPhone / iPad:** open the site in **Safari**, tap **Share**, then **Add to Home Screen**.

The app needs an internet connection to clock in, clock out, and save new requests. If the connection drops, it shows a clear offline page.

## How the salary sheet works

- **Base salary:** the staff member’s monthly salary.
- **Daily rate:** monthly salary ÷ number of Monday–Friday weekdays in the selected month.
- **Absent days:** completed weekdays with no clock-in and no approved leave. Today is not counted, so nobody gets a false deduction during the day.
- **Approved leave:** paid. Weekends inside a leave request are not counted as leave days. If the staff member clocked in on a leave day, that day is treated as a worked day.
- **Net salary:** monthly salary − (absent weekdays × daily rate) + bonus − other deduction.
- **Late joining:** absence is only counted from the joining date. The monthly salary is not prorated.
- **Saving:** bonus and other deduction are saved for the month. If attendance changes later, open the sheet again and save it again to update the numbers.
- **Export:** **Export CSV** downloads the current sheet and can be opened in Excel or Google Sheets.

Breaks are recorded and shown in attendance, but break time does not reduce pay. Weekend work does not create overtime in this version.

## Good to know

- One attendance record is allowed per staff member per day.
- If someone forgets to clock out, their open day is closed at 11:59 PM in `APP_TIMEZONE` the next time they open the app.
- Leave requests cannot overlap another pending or approved request, must start today or later, and can cover at most 90 days.
- A single leave request can be for a weekend, but it counts as zero working days.
- Staff accounts are paused, not deleted, so attendance history stays safe.
- Passwords are hashed with bcrypt. Login sessions are signed and stored in a secure, HTTP-only cookie.
- Changing `NEXT_PUBLIC_CURRENCY` changes the salary symbol. Redeploy after changing it.

## Run locally (optional)

```bash
npm install
cp .env.example .env.local
# Fill in DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Other commands:

```bash
npm run build      # production build
npm run typecheck  # TypeScript check
npm run icons      # regenerate PWA icons from public/logo.svg
```

## Project structure

```
src/app/            pages and API routes
src/components/     admin, staff, and shared interface components
src/lib/            database, auth, date, attendance, leave, and payroll logic
public/             logo, PWA icons, manifest, service worker, offline page
scripts/            icon generator
```
