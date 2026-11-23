# Ghoraghuri web

The website version of Ghoraghuri: the same trips, people and money as the phone app, online only. Next.js (App Router) and TypeScript, talking straight to Supabase from the browser. Row security in the database decides what each person may read and write; the site only hides buttons the rules would refuse.

Every number comes from the phone's own code in `../src/money`, `../src/summary` and `../src/services/tourService.ts` (imported through the `@core/*` path, see `tsconfig.json` and `next.config.ts`). Nothing is copied, so the web and the phone cannot disagree.

This folder is its own package with its own `package-lock.json`. It is not an npm workspace: installing here never touches the phone app's `node_modules`.

## Run

```sh
cd web
npm install
cp .env.example .env.local   # then fill in the two values
npm run dev                  # http://localhost:3000
npm test                     # vitest: row mapping, approval rules, the owe page
npm run build                # also type-checks
```

Without the two env values the site still builds and runs; every page says "Not set up yet".

## Env

| Name | From |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → anon public key |

Both are public by design. Never put the `service_role` key in this project: the site does not need it ("See what you owe" reads through the `invite_view` database function instead).

## Supabase settings the site needs

- **Auth → URL configuration:** Site URL `https://<project>.vercel.app`; add `https://<project>.vercel.app/auth/callback` and `http://localhost:3000/auth/callback` to the redirect URLs.
- **Auth → Providers → Google:** turn on, with the Google Cloud OAuth client ID and secret. In Google Cloud, the authorised redirect URI is the one Supabase shows on that page.
- **Auth → Email:** the sign-in email template must include `{{ .Token }}` so people get a code to type (the site signs in with a 6-digit code, not a link). Set up custom SMTP (for example Resend): the built-in sender allows only a few emails an hour.
- Run the migrations in `../supabase/migrations` (the site uses `invite_view` and `pending_claims` from `20261124010000_invite_view.sql`).

## Deploy to Vercel Hobby

1. Import the GitHub repo in Vercel. Set **Root Directory** to `web`. Keep "Include source files outside of the Root Directory" on (the default): the build imports `../src`.
2. Framework: Next.js (detected). Add the two env values for Production and Preview.
3. Deploy. The site is at `https://<project>.vercel.app`.

**The project name must not change after the first invite is sent.** Invite links are `https://<project>.vercel.app/j/<token>`; renaming the project changes the address and breaks every link already shared. There is no custom domain (design §13).

## Android App Links

`public/.well-known/assetlinks.json` lets invite links open the Android app (`com.ghoraghuri.app`) when it is installed. **It holds a placeholder fingerprint, `PLACEHOLDER_OWNER_MUST_REPLACE_WITH_RELEASE_SIGNING_SHA256`.** The owner must replace it with the SHA-256 fingerprint of the release signing key (Play Console → App integrity → App signing, or `keytool -list -v -keystore <release keystore>`), then redeploy. Until then links simply open the website. Check it with `https://<project>.vercel.app/.well-known/assetlinks.json` and Google's Statement List tester.

## Pages

| Path | What |
|---|---|
| `/` | Your trips, with your balance first |
| `/sign-in`, `/auth/callback` | Google or an emailed code; a username on first sign-in |
| `/t/<id>` | Overview: your balance, spending, everyone's balance |
| `/t/<id>/expenses`, `/t/<id>/expense/<id or new>` | List, add, edit, delete |
| `/t/<id>/people` | Treasurers shown to all; the owner adds, searches, links, merges, approves claims, copies invite links |
| `/t/<id>/settle` | Who pays whom, with the bKash amount; record a payment |
| `/t/<id>/activity` | Every change |
| `/t/<id>/approvals` | "Waiting for treasurer": approve or reject (treasurers and the owner) |
| `/j/<token>` | Invite: "See what you owe" for a personal link, "Which one is you?" for a trip link |
| `/how-it-works` | Plain-language explainer |
