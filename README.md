# AI Account Tracker

A standalone Next.js + Supabase web app for tracking shared **Claude** and **Cursor** subscriptions, team seat assignments, weekly & 5-hour usage limits, renewals, and billing — with **automatic Claude Code usage reporting** via a one-line Terminal or background setup.

---

## How It Works

1. **Admins** sign in (with **Email & Password** or **Google**), add shared Claude/Cursor subscription plans and accounts, and add team members in **Admin → People**.
2. **Team members** log in, see which accounts are free or assigned to them, and open **Set up auto usage** (from the menu or their **Profile**).
3. They copy and paste **one Terminal command** (Mac/Linux bash or Windows PowerShell).
4. Whenever they use Claude Code (Terminal, VS Code extension, or Desktop), the script automatically reads their active account usage and reports it to `/api/tracker/usage-report` using their personal token:
   - Updates the account's **weekly usage %**, **5-hour session %**, and **reset countdown** on the board.
   - Automatically keeps **"Assigned to"** in sync with whoever is actively using each Claude account.

---

## Step 1: Create Your Supabase Project & Get Keys / Project ID

1. Go to [supabase.com](https://supabase.com), sign in, and click **New project**.
2. Pick an organization, enter a **Project name** (e.g. `ai-account-tracker`), set a strong **Database Password** *(save this password — you will need it for `DATABASE_URL`)*, choose a region, and click **Create new project**.
3. Wait ~1–2 minutes for the database to finish provisioning.

### Where to find your Supabase Project ID & API keys
- **Supabase Project ID (Reference ID)**:
  - Look at your browser URL while inside the project: `https://supabase.com/dashboard/project/<YOUR_PROJECT_ID>`
  - Or go to **Project Settings** (gear icon at bottom-left) → **General** → **Reference ID**.
- **API URL & Keys**:
  - Go to **Project Settings → API** (or **API Keys**):
  - Copy **Project URL** → `SUPABASE_URL` (e.g. `https://<YOUR_PROJECT_ID>.supabase.co`).
  - Copy **service_role / secret** key → `SUPABASE_SERVICE_ROLE_KEY`.
  - *(Optional, needed only if you also enable Google sign-in)* Copy **anon / public** key → `SUPABASE_ANON_KEY`.
  > **Important:** Keep `SUPABASE_SERVICE_ROLE_KEY` server-side only. Never add `NEXT_PUBLIC_` to any of these keys.
- **Database Connection String (`DATABASE_URL`)**:
  - Click the **Connect** button in the top bar of your Supabase project and copy the **Session pooler** or **Transaction pooler** URI:
    ```text
    postgresql://postgres.<YOUR_PROJECT_ID>:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:5432/postgres
    ```
  - Replace `[YOUR-PASSWORD]` with your database password.
  > **Tip:** If your password contains special characters like `@`, `#`, `$`, `%`, or `/`, URL-encode them (e.g. `@` → `%40`).

---

## Step 2: Configure `.env` (or `.env.local`)

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in your values:

```env
SUPABASE_URL=https://<YOUR_PROJECT_ID>.supabase.co
SUPABASE_ANON_KEY=eyJ...            # optional unless using Google login
SUPABASE_SERVICE_ROLE_KEY=eyJ...
DATABASE_URL=postgresql://postgres.<YOUR_PROJECT_ID>:YOUR_PASSWORD@aws-0-ap-south-1.pooler.supabase.com:5432/postgres

# Optional: auto-provisions this email as Admin on first Google sign-in
INITIAL_ADMIN_EMAIL=you@gmail.com

# Optional: public URL for auto-usage scripts (set in production on Render)
APP_URL=

# Optional: support email shown on login/invites
ACCESS_EMAIL=
```

---

## Step 3: Install, Migrate Database & Create Your Admin Login

```bash
npm install
npm run db:migrate
npm run admin:add -- --email "you@example.com" --name "Your Name" --password "YourPassword123"
npm run dev
```

1. `npm run db:migrate` creates all 11 tables (`members`, `member_credentials`, `member_profiles`, `subscriptions`, `accounts`, `account_members`, `account_requests`, `activity_log`, `settings`, `usage_reporters`, `client_errors`), security locks (RLS enabled), `service_role` grants, and database functions (`set_usage`, `reassign_member`).
2. `npm run admin:add` creates your admin login with an email and password.
3. Open [http://localhost:3000](http://localhost:3000) and sign in with your email and password!

---

## Step 4 (Optional): Enable Google Cloud OAuth Sign-In

Email + password login works out of the box without Google Cloud setup. If you also want **"Continue with Google"**:

1. Open [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Configure the **OAuth consent screen** (External or Internal), then click **+ Create Credentials → OAuth client ID → Web application**.
3. Under **Authorized redirect URIs**, add:
   ```text
   https://<YOUR_SUPABASE_PROJECT_ID>.supabase.co/auth/v1/callback
   ```
4. In **Supabase Dashboard → Authentication → Providers → Google**, toggle **Enable Sign in with Google** ON and paste your Google **Client ID** and **Client Secret**.
5. In **Supabase → Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:3000` (or your Render URL in production)
   - **Redirect URLs**: add `http://localhost:3000/auth/callback` (and `https://<your-render-service>.onrender.com/auth/callback` for production).

---

## Step 5: Deploy to Render

1. Push this `ai-subscription-tracker` folder to its own GitHub repository *(make sure `.env` is NOT committed — `.gitignore` excludes `.env*` while keeping `.env.example`)*.
2. Go to [dashboard.render.com](https://dashboard.render.com/) → **New +** → **Web Service**.
3. Connect your repository and configure:
   - **Language / Runtime**: `Node`
   - **Build Command**:
     ```bash
     npm install && npm run build
     ```
   - **Start Command**:
     ```bash
     npm run start
     ```
4. Under **Environment Variables**, add the values from `.env`:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL`
   - `SUPABASE_ANON_KEY` *(if using Google login)*
   - `INITIAL_ADMIN_EMAIL` *(optional)*
   - `AUTH_SECRET` *(optional — any long random string)*
   - `APP_URL` = `https://<your-render-service>.onrender.com`
   - `ACCESS_EMAIL` *(optional)*
5. Click **Deploy Web Service**.
6. If using Google login, add `https://<your-render-service>.onrender.com/auth/callback` to **Supabase → Authentication → URL Configuration → Redirect URLs** and update **Site URL**.

---

## Step 6: Using the Tracker & Automatic Usage Setup

1. **Add Team Members**: Go to **Admin panel → People → Add person**, enter their name, email, and an optional password (or leave blank for Google-only).
2. **Add Subscriptions & Accounts**: On `/tracker`, admins can create billing plans (Claude / Cursor, monthly / annual, USD / INR) and add shared accounts.
3. **Connect Auto Usage (Per Developer)**:
   - Each developer signs in and clicks **Set up auto usage** (in the banner, account menu, or **Profile**).
   - They choose **Terminal** mode (reports after every Claude Code CLI message) or **Background** mode (runs every 5 minutes via `launchd` on Mac or Task Scheduler on Windows for VS Code & Desktop).
   - They paste the one-line command into their terminal; weekly usage %, 5-hour session %, reset countdowns, and active account assignments update automatically.

---

## Available Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start local development server (`http://localhost:3000`) |
| `npm run build` | Build production Next.js bundle |
| `npm run start` | Start production Next.js server (used by Render) |
| `npm run check` | Run TypeScript check, ESLint, and Vitest unit tests |
| `npm run db:generate` | Generate Drizzle SQL migration from schema changes |
| `npm run db:migrate` | Apply Drizzle SQL migrations to `DATABASE_URL` |
| `npm run db:studio` | Open Drizzle Studio database viewer |
| `npm run admin:add` | Create or promote an admin member (`--email`, `--name`, `--password`) |
| `npm run seed` | Bulk-import accounts/subscriptions from CSV (`npm run seed -- data/sheet.csv --dry-run`) |
