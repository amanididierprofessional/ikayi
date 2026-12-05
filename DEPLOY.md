# Ikayi Yange deploy

Repo: **amanididierprofessional/ikayi** (full app)  
Domain: https://ikayi-yange.vercel.app

## Vercel env (your Supabase project)

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Use the **Ikayi** project (not an old Stoke project). Code fallback in `src/lib/supabase.ts` should match the same project.

## Supabase setup

1. SQL Editor → run `supabase/schema.sql`
2. Auth → Email → **Confirm email = OFF** (faster signup like phone)
3. Site URL = `https://ikayi-yange.vercel.app`
4. Redirect URLs: `https://ikayi-yange.vercel.app/**`
5. Email templates: see `EMAIL_TEMPLATES.md`

## Manual MoMo review and backup PIN issuance

1. In the Ikayi Supabase test project, apply `supabase/backup_pin_payments.sql` after the base schema. It adds the account-free request queue and PIN issuance without changing legacy backups.
2. Enable Google as the only social sign-in provider for this dashboard setup in Supabase Auth. Configure the Google OAuth client with the Supabase callback URL and allow the website's `/admin` redirect in Supabase. Have each of the three staff members use **Continue with Google** at `/admin` once. Confirm their Google identity in **Authentication > Users** and add those three Auth user IDs to `public.app_admins`. Staff then have identical payment-review permissions.
3. For a private test deployment, set `VITE_MOMO_MERCHANT_CODE` to a test value. Leave it unset in production until the Android app can redeem the new PINs and the real merchant code is confirmed.
4. Submit a test request from `/cloud-backup` while signed out. In `/admin`, match the transaction reference and amount against the merchant record. Approve it, then copy the PIN and send it manually to the contact number. The PIN is shown once and expires one calendar month or year after approval, using Kigali time.

Android PIN redemption, backup storage, and renewals against the same ledger are separate from this payment-review setup.

## Android APK

Primary download (website + Actions release):

`https://github.com/amanididierprofessional/ikayi/releases/download/android-latest/ikayi-yange.apk`

Welcome page (`/welcome`) uses that URL for **Shyiramo app**.

### Capacitor / system splash (saved playbook)

If the APK shows a **Capacitor** logo for a second on cold start, see:

**→ [`docs/ANDROID_LAUNCH_FIX.md`](docs/ANDROID_LAUNCH_FIX.md)**

Summary: after `cap sync` + Ikayi icons, run `npm run android:fix-startup` (already in CI on `main`), rebuild APK, **uninstall** old app, install new one.

## Usage analytics (owner only)

1. Run `supabase/schema.sql` (creates `usage_daily` + `app_admins`).
2. In Supabase → Authentication → Users, copy your user id, then:
   `insert into public.app_admins (user_id) values ('YOUR-USER-UUID');`
3. Open `/admin` while signed in to see users and page usage.

Each device records page views locally and uploads at most once per day when online. No credit / debtor data is tracked.


### Android paid PIN and payment phone

1. Run `supabase/paid_backup_pin_phone_check.sql` after `supabase/android_paid_backup_pin.sql`.
2. Redeploy the `device-pairing` Edge Function immediately after the SQL. Deploy these together because the migration drops the old two-argument RPC and the updated function calls the new three-argument RPC.
3. Release the rebuilt APK after both Supabase updates. The old APK cannot activate a plan because it sends no payment phone.

To unblock a phone, open **Admin → Payments → Blocked PIN numbers** and click **Unblock** next to the number. For troubleshooting, call `unblock_paid_backup_phone` from an authenticated Google backup admin session with the original MoMo phone as `p_phone`. A Supabase owner can also delete the matching normalized phone row from `private.paid_backup_phone_guard` in the dashboard.
