# ZeroAuth — Open Source Roblox Luau Authentication & Script Protection

[![License: MIT](https://img.shields.io/badge/License-MIT-8B5CF6.svg)](./LICENSE)
[![Free Forever](https://img.shields.io/badge/Pricing-100%25%20Free%20Forever-34D399.svg)](#free-forever)
[![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6.svg)](https://www.typescriptlang.org/)


## Project Status — Abandoned

ZeroAuth has been officially abandoned by its original creator.

I built this project with my own time, effort, and dedication, but I have decided to discontinue development. The source code remains publicly available, and anyone is free to use, study, modify, or fork it under the terms of the license.

**Important notice:**
- This project is no longer maintained or supported by me.
- I will not provide updates, bug fixes, troubleshooting, or support.
- I am not responsible for how anyone uses, modifies, deploys, or redistributes this project, or for any outcomes resulting from that use.
- The code is provided as-is, without any guarantee that it is secure, functional, or suitable for any particular purpose.

Any continued development, hosting, deployment, or support is entirely the responsibility of whoever chooses to use or maintain their own copy.

---

**ZeroAuth** is an open-source, **100% Free Forever** authentication, licensing, and script-delivery platform built for Roblox Luau creators and developer communities. Host protected scripts, run checkpoint key systems, enforce SHA-256 hardware-ID (HWID) binding, obfuscate payloads with ZeroLua VM, and manage buyer keys directly through Discord — all self-hostable with zero paywalls.

---

## Key Features

- **100% Free Forever**: No paid plans, credit cards, or feature gates. Every creator gets full access to all platform capabilities.
- **Protected Luau Script Hosting & ZeroLua Obfuscation**: Host and serve versioned Luau/Lua scripts with SHA-256 checksums, release history, and ZeroLua VM obfuscation (`/api/v1/obfuscate`, `/api/v1/scripts/[scriptId]`).
- **Checkpoint Key System & Anti-Bypass**: Configurable multi-step key portals (`/get-key/[slug]`) supporting LootLabs, Linkvertise, Work.ink, chained providers, timing/referrer verification, and optional Cloudflare Turnstile gates.
- **Hardware ID (HWID) Locking**: Bind keys to up to multiple devices via SHA-256 HWID fingerprints with instant cooldown-free resets and device tracking.
- **Anti-Fetch Shield & Challenge Handshakes**: Inspect user-agents, block browser/proxy fetchers, enforce sliding-window rate limits, verify HMAC-signed challenge handshakes, and quarantine abusive IP hashes.
- **Discord Bot Gateway & Failover**: `/api/v1/bot` supports `/panel`, `/genkey`, `/lookup`, `/reset-hwid`, `/revoke`, DM OTP account onboarding, and automatic main-to-backup Discord server failover.
- **Flexible Persistence**: Works with Firebase Authentication + Firestore security rules out of the box, with optional Supabase PostgREST and Neon PostgreSQL/Realtime integrations.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router), React 19, TypeScript 5.9
- **Styling & Motion**: Tailwind CSS v4, Radix UI, Lucide Icons, Motion (`motion/react`)
- **Validation & Security**: Zod, Node `node:crypto` (HMAC-SHA256, `timingSafeEqual`), Firestore Security Rules (`@firebase/eslint-plugin-security-rules`)
- **Data & Auth**: Firebase Auth + Cloud Firestore, optional Supabase PostgREST (`supabase/schema.sql`), optional Drizzle ORM + Neon PostgreSQL

---

## Repository Structure

```text
.
├── app/                      # Next.js App Router pages & REST API endpoints
│   ├── api/v1/               # Public & authenticated API routes (verify, redeem, loader, bot, keysystem, etc.)
│   ├── dashboard/            # Developer console
│   ├── docs/                 # Interactive API, SDK, & Discord Bot documentation
│   ├── get-key/[slug]/       # Public checkpoint key portal
│   ├── features/             # Platform capabilities overview
│   ├── pricing/              # Free Forever plan breakdown
│   └── status/               # Live gateway health & incident monitor
├── components/
│   ├── dashboard/            # Lazy-loaded console tabs & modular settings panels
│   ├── motion/               # GPU-composited motion primitives & reduced-motion support
│   └── ui/                   # Reusable Radix + Tailwind primitives
├── lib/                      # Verification engine, HTTP helpers, Turnstile, Discord & DB adapters
├── public/                   # Static assets
├── scripts/                  # Smoke tests (e.g., ZeroLua integration check)
├── supabase/                 # Optional PostgreSQL / PostgREST schema
├── .env.example              # Safe environment variable template (no real secrets)
├── firestore.rules           # Hardened Firestore security rules
├── firebase-blueprint.json   # Firestore schema blueprint
└── LICENSE                   # MIT License
```

---

## Quick Start (Local & Self-Hosted)

### 1. Prerequisites

- Node.js 20+ (or Bun 1.x)
- A Firebase project (for Authentication & Firestore)
- Optional: Cloudflare Turnstile keys, Discord Bot application, ZeroLua API endpoint, Supabase/Neon credentials

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in only the integrations you want to enable:

```bash
cp .env.example .env.local
```

> **Security Note**: Never commit `.env`, `.env.local`, service role keys, webhook secrets, or bot tokens. Server-only secrets must never use the `NEXT_PUBLIC_` prefix.

Key optional variables in `.env.example`:

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `APP_URL` | Server | Public origin URL for loader snippets and callbacks |
| `ZEROAUTH_ADMIN_EMAIL` / `NEXT_PUBLIC_ADMIN_EMAIL` | Server / Client | Optional bootstrap admin email (recommended: use Firestore `/admins/{uid}` in production) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY` | Client / Server | Optional Cloudflare Turnstile verification (skipped gracefully if unset) |
| `ZEROLUA_API_URL` & `ZEROLUA_API_KEY` | Server | ZeroLua obfuscation service endpoint and token |
| `NEXT_PUBLIC_DISCORD_CLIENT_ID` | Client | Your Discord Application ID for one-click bot invite links |
| `DISCORD_BOT_TOKEN` & `DISCORD_BOT_API_SECRET` | Server | Discord bot DM OTP dispatch & gateway auth |
| `SUPABASE_REST_URL` & `SUPABASE_SERVICE_ROLE_KEY` | Server | Optional Supabase PostgREST cold-start persistence |
| `DATABASE_URL` | Server | Optional PostgreSQL / Neon connection string |

### 4. Firebase & Admin Setup

1. Create or connect a Firebase project with **Google Sign-In** enabled in Firebase Authentication.
2. Add your local/production hostnames under **Authentication -> Settings -> Authorized domains**.
3. Deploy `firestore.rules` to your Firestore database.
4. To grant administrator access in production, create an empty document at `/admins/{your-firebase-uid}` in Firestore (and optionally set `ZEROAUTH_ADMIN_EMAIL` / `NEXT_PUBLIC_ADMIN_EMAIL` for local bootstrapping).

### 5. Run Development & Production Builds

```bash
# Development server (port 3000)
npm run dev

# Typecheck & lint (including Firestore rules security linting)
npm run check

# Production build & start
npm run build
npm run start
```

---

## Core API Endpoints

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/v1/verify` | `POST` | Verify license key + SHA-256 HWID fingerprint |
| `/api/v1/redeem` | `POST` | Redeem and activate a timed/subscription key |
| `/api/v1/loader` | `POST` | Serve verified script release with Anti-Fetch protection |
| `/api/v1/scripts/[scriptId]` | `GET` / `POST` | Hosted script delivery & bootstrap loader |
| `/api/v1/keysystem` | `GET` / `POST` | Checkpoint session init, advancement, and key claiming |
| `/api/v1/obfuscate` | `POST` | ZeroLua VM script transformation & obfuscation |
| `/api/v1/bot` | `GET` / `POST` | Discord bot gateway commands, failover & DM OTP queue |
| `/api/v1/health` | `GET` | Real-time platform & component health check |

---

## Security & Open-Source Hygiene

- **No Hardcoded Secrets**: All API keys, bot tokens, database credentials, and admin identifiers are read exclusively from environment variables or Firestore `/admins/{uid}`.
- **Cryptographic Verification**: Timing-safe comparisons (`crypto.timingSafeEqual`) and HMAC-SHA256 signatures protect checkpoint callbacks, webhooks, and bot gateways; ephemeral signing secrets fall back to `crypto.randomBytes(32)` in memory if unset.
- **Responsible Disclosure**: If you discover a security issue, please avoid posting live exploits publicly and open a private security advisory or report it to the project maintainers first.

---

## Contributing

Contributions are welcome!

1. Fork the repository and create a feature branch (`git checkout -b feat/my-feature`).
2. Keep secrets and personal credentials out of commits and tests.
3. Run `npm run check` (`tsc --noEmit` + ESLint) and `npm run build` before opening a pull request.

---

## License

ZeroAuth is open-source software licensed under the [MIT License](./LICENSE).
