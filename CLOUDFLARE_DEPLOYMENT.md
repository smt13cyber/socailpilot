# SocialPilot Cloudflare Workers & D1 Deployment Guide

This application is structured so the frontend (`dist/`) builds via Vite and runs natively on **Cloudflare Workers Free Tier** (`worker.ts`) backed by **Cloudflare D1** (`d1/schema.sql`) and **Cron Triggers** (`wrangler.toml`), while remaining compatible with AI Studio's local Express server (`server.ts`).

---

## 1. Prerequisites

- Cloudflare account (Free plan supported)
- Node.js 20+ and `npm install` completed
- Wrangler CLI (`npx wrangler login`)

---

## 2. Create & Initialize the Cloudflare D1 Database

1. Create the D1 database:
   ```bash
   npx wrangler d1 create socialpilot-db
   ```
2. Copy the returned `database_id` into `/wrangler.toml` under `[[d1_databases]]`:
   ```toml
   [[d1_databases]]
   binding = "DB"
   database_name = "socialpilot-db"
   database_id = "<YOUR_D1_DATABASE_ID>"
   ```
3. Apply the SQL schema (`d1/schema.sql`) to your remote D1 database:
   ```bash
   npx wrangler d1 execute socialpilot-db --remote --file=./d1/schema.sql
   ```
   *(For local Wrangler testing, replace `--remote` with `--local`.)*

---

## 3. Configure Worker Secrets (Never Commit Secrets)

Run `wrangler secret put` for every required secret:

### Core Security & AI Secrets
```bash
# 32+ character random string used for AES-256-GCM encryption of stored OAuth tokens
npx wrangler secret put TOKEN_ENCRYPTION_KEY

# Server-side Gemini API key for AI Assistant generation
npx wrangler secret put GEMINI_API_KEY

# Canonical public URL of your deployed Cloudflare Worker (no trailing slash)
# Example: https://socialpilot.<your-subdomain>.workers.dev
npx wrangler secret put APP_URL
```

### Meta (Facebook Pages & Instagram Business/Creator)
```bash
npx wrangler secret put META_CLIENT_ID
npx wrangler secret put META_CLIENT_SECRET
```

### LinkedIn & X (Optional / Architecture Ready)
```bash
npx wrangler secret put LINKEDIN_CLIENT_ID
npx wrangler secret put LINKEDIN_CLIENT_SECRET

npx wrangler secret put X_CLIENT_ID
npx wrangler secret put X_CLIENT_SECRET
```

### Additional Platforms (Optional)
- `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET`
- `PINTEREST_CLIENT_ID` / `PINTEREST_CLIENT_SECRET`
- `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET`

---

## 4. Build & Deploy to Cloudflare Workers

```bash
npm run build
npx wrangler deploy
```

Or run the combined script:
```bash
npm run deploy:cf
```

### Free-Tier Compatibility Notes
- **Cron Trigger**: `wrangler.toml` sets `crons = ["* * * * *"]` (1-minute interval, up to 5 Cron Triggers allowed on Cloudflare Free Tier).
- **Worker Execution**: `worker.ts` verifies Firebase ID tokens natively using Web Crypto (`crypto.subtle` RS256 + Google JWKS) with zero Node-only dependencies (`firebase-admin` is not bundled into the Worker).
- **Atomic Scheduler Lock**: `runDueCronJobs()` uses `UPDATE scheduled_jobs SET status = 'Processing' WHERE id = ? AND status = 'Pending'` so concurrent runs never double-publish, and enforces the Free Plan limit of **5 published posts per connected account per UTC day**.

---

## 5. Manual Developer Portal Setup (Required by Application Owner)

### A. Meta App (Facebook Pages + Instagram Business / Creator)
1. Go to [Meta for Developers](https://developers.facebook.com/apps) and create a **Business** app.
2. Add **Facebook Login for Business** and **Instagram Graph API** products.
3. Under **Facebook Login > Settings > Valid OAuth Redirect URIs**, register:
   - `https://<your-worker-domain>/auth/callback/facebook`
   - `https://<your-worker-domain>/auth/callback/instagram`
4. Request and approve the following **Permissions / Scopes** (App Review required for non-admin public users in Live Mode):
   - `pages_show_list` — list Facebook Pages managed by the user
   - `pages_read_engagement` — read Page metadata & metrics
   - `pages_manage_posts` — publish text, photo, and video posts to Facebook Pages
   - `instagram_basic` — read linked Instagram Business/Creator profile metadata
   - `instagram_content_publish` — create and publish Instagram image and Reels video containers
   - `instagram_manage_insights` — read Instagram media & account insights
   - `business_management` — access Business Manager Page & IG assets
5. Users connecting Instagram must have an **Instagram Business or Creator account linked to a Facebook Page** they manage.
6. Set your Meta App ID & App Secret as `META_CLIENT_ID` and `META_CLIENT_SECRET`.

### B. LinkedIn Developer Portal
1. Create an app at [LinkedIn Developers](https://www.linkedin.com/developers/apps).
2. Enable **Sign In with LinkedIn using OpenID Connect** and **Share on LinkedIn** products (`openid`, `profile`, `email`, `w_member_social`).
3. Register redirect URI: `https://<your-worker-domain>/auth/callback/linkedin`.
4. Set `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`.

### C. X (Twitter) Developer Portal
1. Create a Project & App at [X Developer Portal](https://developer.x.com/en/portal/dashboard) with **OAuth 2.0** (Confidential Client, PKCE enabled).
2. Enable Read and Write permissions (`tweet.read`, `tweet.write`, `users.read`, `offline.access`).
3. Register redirect URI: `https://<your-worker-domain>/auth/callback/x`.
4. Set `X_CLIENT_ID` and `X_CLIENT_SECRET`.
