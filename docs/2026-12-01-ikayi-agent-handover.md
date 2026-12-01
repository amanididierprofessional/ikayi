# Ikayi Yange — Agent Handover and Engineering Change Log
## Work completed and decisions recorded on 1 December 2026

> **Audience:** the coding agent and future contributors working in this repository.  
> **Repository:** `amanididierprofessional/ikayi`  
> **Primary branch:** `main`  
> **Product:** Ikayi Yange — an offline-first personal and small-business credit/debt book for Android, with a public marketing website and an optional Premium Cloud Backup service.  
> **Purpose of this document:** preserve the product decisions, implementation history, important constraints, known risks, and follow-up work discussed across the three Ikayi conversations on 1 December 2026, from **“Friendly Greeting”** through **“Ikayi UI Connectivity Fix (1)”**. This is an agent handover, not a customer-facing feature description.

---

## 1. How an agent must use this document

1. Read this document before making further changes to the areas described below.
2. Treat explicit user decisions and constraints as product requirements. Do not casually reverse them while “cleaning up” or redesigning.
3. Inspect the current implementation and the relevant commit before changing it. Some items below are historical decisions; the code on `main` is the current source of truth for implementation.
4. Do not delete functionality simply because it is temporarily hidden or disabled. In particular, the website authentication form has now been disabled at the presentation layer, not deleted from the codebase.
5. Do not claim that Cloud Backup is live end-to-end until the correct Supabase project has received the SQL setup, the Edge Function has been deployed, and the full payment-to-pairing flow has been tested.
6. Preserve offline-first behaviour. A network interruption must not cause local credit records or payment history to be lost, blocked, or silently migrated to a cloud-only workflow.
7. Avoid unrelated redesigns. Make focused changes and preserve established visual decisions unless the user explicitly asks for a change.
8. When reporting work, distinguish clearly between:
   - code committed to GitHub;
   - CI/build verification;
   - Supabase backend deployment;
   - Vercel website deployment;
   - real-device end-to-end testing.
   
   These are separate states and must never be described as one completed task.

## 2. Product structure and core principles

Ikayi Yange has two related but distinct experiences:

- **The Android/native app:** the actual credit book. It must remain useful offline and store the user's working records locally.
- **The public website:** the marketing, download/install guidance, and Cloud Backup information/payment-request experience. It must not accidentally behave like a generic mobile webview that redirects people into the app.

Cloud Backup is a separate Premium service. The ordinary credit book remains available without a cloud subscription. Marketing copy must not imply that users need Cloud Backup to use the basic app or that their local records disappear when offline.

### Non-negotiable principles

- **Offline first:** users can continue entering and reviewing credit-book records without an internet connection.
- **Local data remains primary for normal app use:** do not replace the local-first app with a cloud-required experience.
- **Clear, honest service states:** distinguish local data, a submitted payment request, a manually approved Premium entitlement, and a successfully paired device.
- **No fake success:** do not show an active/verified state merely because a form was submitted.
- **Mobile-first usability:** controls must be reachable above the bottom navigation and respect device safe areas.
- **System theme support:** website and app surfaces should remain readable in both light and dark appearance.
- **Focused product design:** do not add unnecessary panels, crowded step cards, or decorative complexity.

## 3. UI decisions from the three conversations

### 3.1 Credit-book summary / Total Amount area

The user asked to restore the **Total Amount** card's background treatment and add a small illustration on its right side. The card should remain visually balanced: the amount and label must remain easy to scan, and the illustration is supporting artwork rather than the main information.

The page-transition indicator should retain its smooth, rounded-pill active-state treatment. Do not replace it with a sharp rectangular tab, static underline, or unrelated navigation pattern.

### 3.2 Connectivity state

The user explicitly required that the app should not switch to an offline state because of a momentary connection drop. Only show/confirm offline status after **30 seconds of continuous disconnection**. A brief network fluctuation must not cause repeated online/offline flicker.

Implementation guidance:
- Track the duration of continuous loss, not just one failed request or one browser connectivity event.
- Reset the pending offline timer if connectivity returns before 30 seconds.
- Keep local operations available throughout.
- Do not block data entry while the 30-second grace period is running.
- Do not introduce a bottom-navigation redesign as part of a connectivity-only fix.

### 3.3 Bottom navigation and Add Person action

The user later explicitly requested a more usable/taller bottom navigation and that the floating **Add Person** action sit clearly above it. This later request updates the earlier “do not redesign the bottom nav” constraint only to the extent needed for sizing, reachability, and interaction feedback. Do not interpret it as permission for an unrelated navigation redesign.

Current implementation decisions recorded in commits:
- Bottom navigation height uses a safe-area-aware value of approximately `84px + env(safe-area-inset-bottom)`.
- Navigation targets have more usable height and visible hover/focus/active feedback.
- The Add Person floating action is raised above the navigation using a safe-area-aware bottom offset (currently `bottom-[calc(100px+env(safe-area-inset-bottom))]`).
- In light mode, Add Person retains the dark/ink button treatment.
- In dark mode, Add Person becomes white with dark text, so it is clearly visible against the dark interface.
- Do not put the floating action underneath or directly on top of the navigation.
- Verify on narrow Android screens and with bottom safe-area insets.

### 3.4 Dark-mode contrast

The user found black or too-dark text on dark surfaces in multiple areas. Fixes were made in shared styles and marketing pages.

Rules:
- Text on dark surfaces must use readable light foregrounds.
- Do not globally force every text element to white if it sits on a white/light control. White controls may intentionally need dark text.
- Preserve contrast for muted labels, borders, inputs, buttons, selected states, and icons—not only headings.
- In dark mode, selected plan cards, payment-number panels, alerts, and navigation controls must remain readable.
- Avoid a CSS override that unintentionally changes the foreground of light controls inside a dark page.

### 3.5 Marketing site theme

The public marketing site should respect the operating system's light/dark appearance. Dark mode should use dark surfaces with white or light readable text, rather than leaving black text on dark backgrounds.

The Welcome/marketing page and Android installation guide received system-theme styling. Cloud Backup also uses a dedicated dark hero and explicit dark variants for light-themed cards.

### 3.6 Logo, favicon, and download affordances

The app mark was optimized and reused for fast loading:
- A lightweight 192px app mark was added for small logo/favicon contexts.
- The larger transparent app icon remains available where the full mark is required.
- The root document and app shell were adjusted to use the small mark for appropriate favicon/preload contexts.
- The download/PDF affordances were made more visible.
- The user specifically wanted the logo and download controls to render promptly and clearly.

Do not replace the optimized small asset with the large source image for favicon or small header contexts without a measured reason.

### 3.7 Keep website and app experiences separate

The public marketing site should not be treated as the app itself. A mobile browser opening the public site should see the marketing/download experience, not be indiscriminately redirected into an app shell. The app/native route should still route native users into the app's main experience where intended.

Relevant implementation areas include:
- `src/lib/app-mode.ts`
- `src/routes/welcome.tsx`
- `src/routes/index.tsx`
- `src/components/ikayi/Shell.tsx`

## 4. PDF credit reports and operation history

PDF export was improved as part of today's work.

### Intended behaviour

- Generate a usable credit report locally; do not make ordinary PDF export dependent on a cloud connection.
- Make the PDF/download action visible in the relevant app surfaces.
- Use native PDF and file-sharing dependencies for the Android experience where supported.
- Include consistent page footers.
- Give clear completion feedback after the export/share operation.
- Keep the report layout readable and suitable for the credit-book data.
- Do not show success feedback before the file has actually been generated/shared successfully.

### Operation counter / activity semantics

- Editing a person's contact details counts as a credit-book operation.
- Keep the operation counter statement grammatically and numerically clear.
- Do not accidentally count unrelated UI-only interactions as credit operations.

Relevant files include:
- `src/lib/credit-report.ts`
- `src/components/ikayi/CreditBook.tsx`
- `src/components/ikayi/SettingsPage.tsx`
- `package.json`

## 5. Cloud Backup — intended customer journey

Cloud Backup must be presented as a calm, professional, sequential journey. The earlier layout placed multiple mini-step cards, payment instructions, plan selection, and confirmation form together in a crowded two-column layout. The user explicitly asked to replace that crowded presentation with **separate, full-width step sections**, each with its own visual background and enough spacing to understand and complete one action at a time.

The current redesign is a single-column, four-stage sequence:

### Step 01 — Choose a plan

Two options:
- Monthly: **500 RWF** for one month.
- Yearly: **5,000 RWF** for twelve months.

The yearly option saves 1,000 RWF compared with twelve monthly payments (6,000 RWF). Keep this arithmetic consistent wherever pricing is displayed.

The chosen plan must have a visible selected state and remain the source for the amount shown in the payment section and the plan summary in the confirmation form.

### Step 02 — Send Mobile Money

The current displayed payment number is **079 691 9900** (formatted for display as 079 691 9900). The user sends the exact amount for the selected plan manually using Mobile Money in Rwanda.

Requirements:
- Make the payment number prominent and easy to copy.
- Show the selected amount beside the payment instructions.
- Keep copy feedback clear.
- Tell the user to return to the website after completing the transfer.
- Do not imply an embedded/automatic checkout exists. This is a manual Mobile Money transfer workflow.

### Step 03 — Submit payment details

The customer submits:
- name used for the Mobile Money transfer;
- phone number used for the transfer;
- selected plan.

The request is submitted for manual review. A submitted request is **pending**, not paid/active.

The current app/server logic checks for an existing pending request and returns clear errors for unavailable Cloud service, sign-in requirement, missing database setup, duplicate pending request, or submission failure.

### Step 04 — Verification and device linking

A human/admin verifies the payment. Only after approval does the account receive an active Cloud Backup entitlement. The website can then generate a secure five-digit code for linking an Android device.

The page explains:
- payment is manually reviewed;
- the pairing code is temporary and single-use;
- the code is used to link a replacement/additional phone;
- Cloud Backup activation is separate from payment submission.

### Visual design direction

- Use one main column for the steps; do not squeeze the workflow into a side-by-side checkout.
- Give each stage its own rounded section and clear background.
- Use a warm light surface for plan selection, a dark contrasting surface for payment instructions, a neutral card for payment submission, and a calm green-tinted surface for verification/activation.
- Use a strong step number, eyebrow label, heading, and short explanation at the start of each section.
- Keep section content spacious and aligned.
- Do not repeat three tiny step cards above the actual workflow.
- Maintain legibility in both light and dark themes.
- Keep the hero informative but not so tall that it pushes the actual payment process far down the page.

## 6. Website sign-in form — temporarily disabled, not deleted

**Latest user decision (1 December 2026):** remove the login form from the website for now, but do not delete the implementation. Disable/hide the website sign-in and account-creation form temporarily.

Current implementation approach:
- The Cloud Backup website no longer imports or renders `AuthCard` for an unauthenticated visitor.
- An unauthenticated visitor sees a calm explanatory notice that website sign-in is temporarily paused.
- The existing `src/components/ikayi/AuthCard.tsx` file remains in the repository.
- Do not delete the AuthCard component, authentication helpers, password recovery logic, or the app's existing authentication implementation as part of this temporary website-only change.
- Existing authenticated website sessions can still be recognized by the Cloud Backup page.
- An unauthenticated visitor can read the Cloud Backup steps but cannot submit a payment request that requires a user account.
- The payment API still requires authentication; do not weaken server-side authorization to make the form appear usable.
- This is a temporary product switch. Re-enable the website form only after the user explicitly requests it and the intended website account flow is ready.

This distinction is critical: **the website login UI is disabled; the authentication system is not removed.**

## 7. Cloud Backup technical implementation

### 7.1 Website route and payment flow

Main route:
- `src/routes/cloud-backup.tsx`

Supporting module:
- `src/lib/cloud-backup.ts`

The Cloud Backup page:
- detects whether it is running in a native app and routes native users back into the app;
- checks Supabase session state;
- reads pending payment status and current access entitlement;
- submits payment details through `submitCloudBackupPayment`;
- displays a pending state after submission;
- displays active state only when the access record is active and not expired;
- provides a refresh action for users waiting on manual approval;
- generates/copies a device pairing code only after an active entitlement is present.

The route's payment submission is not itself a payment processor. It stores a payment request for human verification.

### 7.2 Database setup

The consolidated SQL setup file is:
- `supabase/cloud_backup_setup.sql`

It is intended to be applied **after the existing `supabase/schema.sql`** in the correct Supabase project. It consolidates the Cloud Backup payment/access tables, device-pairing setup, rate-limit storage, and required admin table/policies.

Related SQL files:
- `supabase/cloud_backup_payments.sql`
- `supabase/device_pairing.sql`
- `supabase/device_pairing_rate_limit.sql`

Do not assume that committing SQL files applies them to the live database.

### 7.3 Pairing code security

The pairing code is now a **five-digit numeric code**, not the earlier ten-character/ten-digit style.

The Edge Function is:
- `supabase/functions/device-pairing/index.ts`

Security and lifecycle decisions:
- Generate codes using cryptographically secure randomness with unbiased numeric sampling.
- Validate exactly five numeric digits (`^\d{5}$`).
- Codes expire after approximately 10 minutes.
- Codes are single-use and must be consumed atomically.
- Code creation must verify the caller's authenticated session and active Cloud Backup entitlement.
- The website checks for an email-backed user before requesting a code, because the secure account-linking flow relies on that account identity.
- Redemption is allowed before the new phone has an authenticated session; the one-time code is the bootstrap credential for the pairing exchange.
- Redemption attempts are rate-limited using hashed IP identifiers. The intended limit is 8 attempts per 15 minutes.
- Rate limiting must fail closed if the rate-limit storage/table cannot be checked. Do not silently allow unlimited guesses when the protection cannot run.
- Do not log raw pairing codes, passwords, access tokens, or other credentials.
- Do not extend expiry or permit reuse as a convenience shortcut.

### 7.4 Supabase function JWT configuration

`supabase/config.toml` pins the CLI project reference to:
- `tngyfjxkpwayctrprftq`

It also configures:
```toml
[functions.device-pairing]
verify_jwt = false
```

This is intentional because the redemption action is called before the receiving phone has a session. The Edge Function must therefore enforce authentication itself for the **create** action, while **redeem** validates the one-time code and applies its rate limits. Do not remove handler-side authentication or change this to a design that prevents first-time device redemption without revisiting the full protocol.

The auth-link flow uses a Supabase admin-generated magic-link token hash and the app verifies it using `verifyOtp`. Do not assume this requires sending a real email to the user; the token hash is used as part of the controlled account-linking process.

### 7.5 Backend deployment is still a separate task

At the time of this handover:
- The target project reference is known and is pinned in the CLI config.
- The target project was not available in the connected Supabase project list during the earlier work.
- No SQL was intentionally applied to a different project.
- The Edge Function had not been deployed to the correct target project.
- Therefore, the repository contains the implementation and setup SQL, but live end-to-end pairing is **not yet verified**.

Required deployment sequence:
1. Connect to the Supabase project whose ref is exactly `tngyfjxkpwayctrprftq`.
2. Confirm it is the intended Ikayi production/staging project before making changes.
3. Apply `supabase/schema.sql` if that project does not already have the base schema.
4. Apply `supabase/cloud_backup_setup.sql`.
5. Deploy `supabase/functions/device-pairing/index.ts` with the config in `supabase/config.toml`.
6. Verify function secrets/environment and auth settings.
7. Test authenticated code creation, code expiry, single-use redemption, rate limiting, and entitlement checks.
8. Test the full user journey: payment request → admin approval → active entitlement → code generation → Android redemption → successful device link → backup/restore.
9. Record actual results. Do not mark the feature live merely because deployment commands succeeded.

**Never apply this SQL to a different Supabase project just because that project is the one currently connected.**

## 8. Route registration and Android CI

Cloud Backup route registration was repaired in the generated TanStack Router tree:
- `src/routeTree.gen.ts`

The route must remain registered at `/cloud-backup`. The generated file is normally managed by the router tooling; avoid hand-editing it unless the generator cannot be run, and then regenerate/verify it before finalizing.

The Android workflow:
- `.github/workflows/android-offline-build.yml`

It was updated to guard key behaviour and to build/verify the Android APK before publishing the latest APK release asset. CI checks include important route, theme, PDF, navigation, Cloud Backup, and pairing expectations.

A prior successful workflow run was recorded:
- Run: `46648043622`
- URL: https://github.com/amanididierprofessional/ikayi/actions/runs/46648043622
- Artifact ID: `15489200823`
- Release asset: https://github.com/amanididierprofessional/ikayi/releases/download/android-latest/ikayi-yange.apk
- SHA-256 at that earlier build: `4eb6d39484ec9e82c7e077194fd766648530c9c40318d003e73ff93f6bb89651`

That APK predates some later changes and **must not be presented as a build of the latest code**.

A later workflow run was being checked:
- Run: `46648597868`
- URL: https://github.com/amanididierprofessional/ikayi/actions/runs/46648597868

At the time of the earlier handover, APK packaging was still in progress. The Cloud Backup layout/sign-in changes in this document were committed after that earlier run, so they require fresh CI verification.

### APK signing caution

The debug signing key may rotate with the GitHub runner. An APK signed with a different debug certificate may not install as an in-place update over an existing local build. Do not casually tell the user to uninstall an existing app: local credit-book records may be at risk if data is not backed up. Stable release signing and a safe upgrade path remain important follow-up work.

## 9. Deployment and verification status

The following must be treated as separate:

| Area | Status at handover |
|---|---|
| Source changes | Committed to `main` |
| Cloud Backup route registration | Present in generated route tree |
| Website sign-in UI | Temporarily disabled; AuthCard source preserved |
| Cloud Backup page UX | Reworked into four sequential full-width sections |
| Payment request logic | Implemented in repository; manual MoMo verification |
| Five-digit pairing logic | Implemented in repository |
| Supabase SQL | Committed; not confirmed applied to target project |
| Supabase Edge Function | Committed; deployment to target project still required |
| Live pairing end-to-end | Not verified |
| Vercel deployment | Not verified in the earlier work; do not claim live site updated without checking |
| Latest Android APK | Must check the workflow after the newest commits; old APK digest is stale for latest source |

The earlier Vercel connection was not available through the connected account, and a direct page check returned an internal error. That is not sufficient evidence to claim the current live site is deployed or broken. Verify the Vercel project and deployment explicitly before reporting.

## 10. Today's verified commit trail

The following commits were found in the repository history during the 1 December 2026 review. They are grouped by engineering area for easier agent navigation. Each link points to the exact commit. The newest commits are at the top of the repository history; the list below is not intended to imply a precise chronological ordering within each thematic group.

### Latest Cloud Backup, pairing, and dark-mode work

- [`1851783aa3aa764a72378137a540acf0afc96a7b`](https://github.com/amanididierprofessional/ikayi/commit/1851783aa3aa764a72378137a540acf0afc96a7b) — Pin Supabase CLI configuration to the Ikayi project.
- [`4543885dbaafde62baf5b8b1c563857e9a941964`](https://github.com/amanididierprofessional/ikayi/commit/4543885dbaafde62baf5b8b1c563857e9a941964) — Keep Add Person button dark in light mode and white in dark mode.
- [`c2e218b7b2e3507d969cb30d3432715292c361b3`](https://github.com/amanididierprofessional/ikayi/commit/c2e218b7b2e3507d969cb30d3432715292c361b3) — Validate pairing eligibility before issuing a one-time code.
- [`252e748386689d28f9e68d6e0874059fbf81a3b8`](https://github.com/amanididierprofessional/ikayi/commit/252e748386689d28f9e68d6e0874059fbf81a3b8) — Require an email-backed account before creating a device pairing code.
- [`652712ce43799c3c1581865bae58d324db8cbc1d`](https://github.com/amanididierprofessional/ikayi/commit/652712ce43799c3c1581865bae58d324db8cbc1d) — Make pairing rate-limit enforcement fail closed.
- [`ab91dbba4c351c38ff0224d66e5616a3de625083`](https://github.com/amanididierprofessional/ikayi/commit/ab91dbba4c351c38ff0224d66e5616a3de625083) — Show Cloud Backup setup errors and add payment status refresh.
- [`22919fc2043340710db322d445c9da1224c5e285`](https://github.com/amanididierprofessional/ikayi/commit/22919fc2043340710db322d445c9da1224c5e285) — Configure unauthenticated one-time pairing redemption.
- [`7d93f67d5099f63b27f2caeb4e0e359c08548312`](https://github.com/amanididierprofessional/ikayi/commit/7d93f67d5099f63b27f2caeb4e0e359c08548312) — Provide one complete Cloud Backup database setup migration.
- [`69a603135817e4d72169c56c0b851d6eac16da96`](https://github.com/amanididierprofessional/ikayi/commit/69a603135817e4d72169c56c0b851d6eac16da96) — Update Android CI guards for mobile and Cloud Backup fixes.
- [`fa1e858e890cc66fccdb8cbdf086389bcdb34240`](https://github.com/amanididierprofessional/ikayi/commit/fa1e858e890cc66fccdb8cbdf086389bcdb34240) — Polish Cloud Backup dark theme and five-digit code display.
- [`ababb49161201154cfe52151fbb5c41fd75eff0a`](https://github.com/amanididierprofessional/ikayi/commit/ababb49161201154cfe52151fbb5c41fd75eff0a) — Correct five-digit pairing code validation.
- [`22e73c2c7b5e1a3000fd8a9c9e27d4845dfed98c`](https://github.com/amanididierprofessional/ikayi/commit/22e73c2c7b5e1a3000fd8a9c9e27d4845dfed98c) — Add rate-limiting storage for five-digit pairing codes.
- [`5c5826a6b155c111a7f9a6b417a65c4a785e3830`](https://github.com/amanididierprofessional/ikayi/commit/5c5826a6b155c111a7f9a6b417a65c4a785e3830) — Update phone pairing input to five numeric digits.
- [`4fa307fe9814dfa36527f60606f936b8ce7a72de`](https://github.com/amanididierprofessional/ikayi/commit/4fa307fe9814dfa36527f60606f936b8ce7a72de) — Use secure five-digit device pairing codes with redemption throttling.
- [`8de91e2b858407bcece9729e93e0ce8a10d8f964`](https://github.com/amanididierprofessional/ikayi/commit/8de91e2b858407bcece9729e93e0ce8a10d8f964) — Repair Cloud Backup website payment flow and add phone pairing codes.
- [`9a45e6422c5856a6df0e064d03e31abcc09ffafd`](https://github.com/amanididierprofessional/ikayi/commit/9a45e6422c5856a6df0e064d03e31abcc09ffafd) — Make marketing website respect system dark theme.
- [`0623bc57a0fb3050bcbfdbd706c5e510235e222e`](https://github.com/amanididierprofessional/ikayi/commit/0623bc57a0fb3050bcbfdbd706c5e510235e222e) — Improve bottom navigation sizing, hover feedback and dark-mode text contrast.
- [`6a5d16059dfa89a394462f1cf30269e2a58d92d0`](https://github.com/amanididierprofessional/ikayi/commit/6a5d16059dfa89a394462f1cf30269e2a58d92d0) — Lift Add Person action above the taller bottom navigation.
- [`965c2bc85e1a6a3a50aaec54bd5fa48f801033b9`](https://github.com/amanididierprofessional/ikayi/commit/965c2bc85e1a6a3a50aaec54bd5fa48f801033b9) — Preserve dark text on white app controls in dark mode.
- [`a73043fd6bedc3ebe59e29e4162abd5d3a04b2b3`](https://github.com/amanididierprofessional/ikayi/commit/a73043fd6bedc3ebe59e29e4162abd5d3a04b2b3) — Apply system dark theme to Android install guide.
- [`6558a9a15a6277736c76c28ec892011460a69bdd`](https://github.com/amanididierprofessional/ikayi/commit/6558a9a15a6277736c76c28ec892011460a69bdd) — Strengthen CI checks for the revised pairing and dark-mode controls.

### PDF, navigation, native theme, and route registration

- [`9720f5b2dc3d22f334ccd9785ebf4f788d7b88ec`](https://github.com/amanididierprofessional/ikayi/commit/9720f5b2dc3d22f334ccd9785ebf4f788d7b88ec) — Clarify PDF export completion feedback in Settings.
- [`7c8cfafba372c4921e0f4565b8e916b304d3c998`](https://github.com/amanididierprofessional/ikayi/commit/7c8cfafba372c4921e0f4565b8e916b304d3c998) — Clarify PDF export completion feedback in CreditBook.
- [`557d07ecd96dea9ad407823eb53c09b2e26c6943`](https://github.com/amanididierprofessional/ikayi/commit/557d07ecd96dea9ad407823eb53c09b2e26c6943) — Add consistent PDF page footers.
- [`ee22df440ec832afe1d4c0f7d28e014673c47ab0`](https://github.com/amanididierprofessional/ikayi/commit/ee22df440ec832afe1d4c0f7d28e014673c47ab0) — Correct Android day and night resource generation.
- [`feb2ff198318f971128e90ea473cca7b35b73575`](https://github.com/amanididierprofessional/ikayi/commit/feb2ff198318f971128e90ea473cca7b35b73575) — Add native PDF and file-sharing dependencies.
- [`2cacb0d69f40b1320e147d6a4cf3b7f6ed96baf3`](https://github.com/amanididierprofessional/ikayi/commit/2cacb0d69f40b1320e147d6a4cf3b7f6ed96baf3) — Follow system theme and make native PDF export reliable.
- [`c398eca3bff189b002a4d2ce40c8b755b80be42e`](https://github.com/amanididierprofessional/ikayi/commit/c398eca3bff189b002a4d2ce40c8b755b80be42e) — Complete Cloud Backup route registration and guard native build.
- [`97abd8f892c03e5c18906db017fb9fbd6ea33662`](https://github.com/amanididierprofessional/ikayi/commit/97abd8f892c03e5c18906db017fb9fbd6ea33662) — Register Cloud Backup route and verify Android APK before publishing.

### Device pairing, logo, website/app separation, and credit-book details

- [`0d10cf80766f83f4700f1479e8678a419ccc2162`](https://github.com/amanididierprofessional/ikayi/commit/0d10cf80766f83f4700f1479e8678a419ccc2162) — Harden device pairing for missing auth user response.
- [`f7d14485f43a2901cb039e13fec232c47131f0bb`](https://github.com/amanididierprofessional/ikayi/commit/f7d14485f43a2901cb039e13fec232c47131f0bb) — Add optimized app logo for fast loading.
- [`6334224254ef434c13b11afcede19aec222d6f56`](https://github.com/amanididierprofessional/ikayi/commit/6334224254ef434c13b11afcede19aec222d6f56) — Use a lightweight app mark for instant logo and favicon loading.
- [`21e64429d8ed452f45034f4f7e717525485ce03b`](https://github.com/amanididierprofessional/ikayi/commit/21e64429d8ed452f45034f4f7e717525485ce03b) — Fix bearer token parsing in device pairing function.
- [`89c5f66d03e541df277b0a0e665cbe989b1c3f36`](https://github.com/amanididierprofessional/ikayi/commit/89c5f66d03e541df277b0a0e665cbe989b1c3f36) — Add secure one-time Premium device pairing service.
- [`2aa35e36bb45fdc8e26dd03f9766586d92a38aeb`](https://github.com/amanididierprofessional/ikayi/commit/2aa35e36bb45fdc8e26dd03f9766586d92a38aeb) — Make PDF downloads visible and use app mark as favicon.
- [`4756edce316cdb4fa213b06669ba97c8c283e9ba`](https://github.com/amanididierprofessional/ikayi/commit/4756edce316cdb4fa213b06669ba97c8c283e9ba) — Fix marketing copy object punctuation.
- [`52ed93cde3b93f68bf75c026dd146b3a7ac04eda`](https://github.com/amanididierprofessional/ikayi/commit/52ed93cde3b93f68bf75c026dd146b3a7ac04eda) — Keep marketing website separate from generic mobile webviews.
- [`c0a47a3154caa2aec1c177b6eb91f636ad8bfcdd`](https://github.com/amanididierprofessional/ikayi/commit/c0a47a3154caa2aec1c177b6eb91f636ad8bfcdd) — Separate marketing site and app; add local PDF credit reports.
- [`d16af27be7964c2c67308966d556d88152b64bfa`](https://github.com/amanididierprofessional/ikayi/commit/d16af27be7964c2c67308966d556d88152b64bfa) — Remove the white Cloud Backup wrapper card.
- [`19f72bef8ddf996198aca1cbea1f37c726748e94`](https://github.com/amanididierprofessional/ikayi/commit/19f72bef8ddf996198aca1cbea1f37c726748e94) — Correct credit operation counter formatting.
- [`14b43cc63d874d45e97193a0adf6a8b367aa71fc`](https://github.com/amanididierprofessional/ikayi/commit/14b43cc63d874d45e97193a0adf6a8b367aa71fc) — Fix operation counter statement formatting.
- [`eea73cfd98dd1d0259bd659a7c3a1c8d1021da8d`](https://github.com/amanididierprofessional/ikayi/commit/eea73cfd98dd1d0259bd659a7c3a1c8d1021da8d) — Fix website login panel layout.
- [`c0349a6a4d2ae13dd83dbc9e05c15717ed767066`](https://github.com/amanididierprofessional/ikayi/commit/c0349a6a4d2ae13dd83dbc9e05c15717ed767066) — Improve login logo rendering.
- [`404ba8218f4827e68a4f178eba5b3a76148dfce6`](https://github.com/amanididierprofessional/ikayi/commit/404ba8218f4827e68a4f178eba5b3a76148dfce6) — Prioritize and size the website brand mark.
- [`5399cf56ca1fbbbac41ff1686efe17c96c6c290d`](https://github.com/amanididierprofessional/ikayi/commit/5399cf56ca1fbbbac41ff1686efe17c96c6c290d) — Count contact edits as a credit-book operation.
- [`5802b6c9ec59205376ae0a09ee534072ef915a63`](https://github.com/amanididierprofessional/ikayi/commit/5802b6c9ec59205376ae0a09ee534072ef915a63) — Remove unused app logout icon after removing app sign-in.
- [`36b5b834e09e15d98116413e501a562e8ff05a7b`](https://github.com/amanididierprofessional/ikayi/commit/36b5b834e09e15d98116413e501a562e8ff05a7b) — Fix favicon and preload link markup.
- [`9fd9c69dc48d2056fad4d0e77a47171a9592b77f`](https://github.com/amanididierprofessional/ikayi/commit/9fd9c69dc48d2056fad4d0e77a47171a9592b77f) — Fix website backup sign-in conditional formatting.
- [`3f31f79d516570416cd2d03085ad079c1eb93603`](https://github.com/amanididierprofessional/ikayi/commit/3f31f79d516570416cd2d03085ad079c1eb93603) — Fix favicon metadata and preload the app mark.
- [`a10c4726266f38a8c6ee80f5eebc098119a0fe69`](https://github.com/amanididierprofessional/ikayi/commit/a10c4726266f38a8c6ee80f5eebc098119a0fe69) — Put Cloud Backup sign-in directly on the website.

**Important note on the commit list:** this is the commit history found and inspected while preparing the handover. If the agent needs to prove that a commit belongs to the exact local calendar day, inspect the commit's author/committer timestamps from GitHub. Do not infer precise times from the ordering alone.

## 11. New changes in this handover

The following source commits were made after the preceding review and are part of the 1 December 2026 work:

- `9f6277ab2198af623052c92ffaf8977aa9c79cbb` — Disable website sign-in and redesign Cloud Backup as a guided flow.
- `33e0c0a74ce1f34fb5ea72616c44cdbbaf19903f` — Clean up Cloud Backup imports after layout refresh.
- `75ad659929817b0089acd077d289787c427101a2` — Fix Cloud Backup JSX template syntax after CI identified escaped template delimiters.

The handover document was added and then expanded in separate documentation commits. The source history inventory above intentionally covers the 105 product/source commits that preceded the documentation work.

### Current Cloud Backup page behaviour after these changes

- The former website `AuthCard` is no longer imported or rendered by `src/routes/cloud-backup.tsx`.
- The AuthCard source file remains intact.
- Unauthenticated users see a temporary sign-in-paused notice, not the login/signup form.
- Existing signed-in users still proceed through the payment submission UI.
- The page is now a single-column sequence of four large, separately styled sections.
- The selected plan amount is repeated in the Mobile Money section and in the confirmation summary.
- The final stage explains manual verification and five-digit device pairing.
- Existing backend status checks, payment submission, code generation, and copy handlers remain in place.

## 12. Remaining work and recommended verification order

### Priority A — verify the latest source build

1. Run the repository's normal typecheck/lint/build commands.
2. Run the Android GitHub Actions workflow on the latest `main` commit.
3. Check the actual workflow result and generated APK artifact.
4. Do not reuse the old APK digest as the latest build's digest.
5. Inspect the Cloud Backup route at mobile and desktop widths in both light and dark mode.
6. Verify that no login/signup form is visible to a signed-out website visitor.
7. Verify that the `AuthCard.tsx` source file and app authentication flows remain intact.
8. Verify that a signed-in user still sees the payment request form.
9. Verify that an unsigned visitor cannot submit a payment request and receives a clear explanation.

### Priority B — visual QA for Cloud Backup

Check each section independently:
- Plan section: selected/unselected states, amount, yearly savings statement.
- Payment section: high-contrast number, copy button, selected amount, dark theme.
- Confirmation section: labels, mobile keyboard behaviour, validation, disabled/busy state.
- Verification section: pending/active messaging, pairing code, expiry, copy action.
- Error states: Supabase not configured, missing migration, request pending, request failure, pairing failure.
- Responsive layout: no compressed side-by-side checkout; sections stack cleanly on phones.
- Accessibility: semantic headings, visible focus, keyboard-operable plan buttons, descriptive button labels, and readable contrast.

### Priority C — backend deployment and end-to-end pairing

Complete the deployment sequence in Section 7.5 only after the correct Supabase project is connected. Then test every security property, including one-time redemption, expiry, rate limiting, active entitlement, and unauthorized code creation.

### Priority D — website deployment

Verify the actual Vercel project connection and deploy the latest main branch. Confirm:
- `/welcome` renders correctly;
- `/install-android` renders correctly;
- `/cloud-backup` renders the new four-step flow;
- system dark mode works;
- website login is hidden but source is preserved;
- mobile and desktop layouts are readable.

### Priority E — stable Android release/update path

Investigate a stable signing keystore and safe upgrade path before telling users to replace an installed build. Protect local user data and make backup/restore expectations explicit.

## 13. Files an agent should inspect first

| File | Why it matters |
|---|---|
| `src/routes/cloud-backup.tsx` | Website Cloud Backup journey, sign-in pause, payment request, entitlement display, pairing-code UI |
| `src/components/ikayi/AuthCard.tsx` | Existing authentication UI; intentionally preserved while website display is paused |
| `src/lib/cloud-backup.ts` | Payment request client logic |
| `src/lib/auth.ts` | Authentication and recovery helpers; do not remove as part of hiding website login |
| `src/components/ikayi/CreditBook.tsx` | Add Person positioning, credit-book actions, PDF affordances |
| `src/components/ikayi/SettingsPage.tsx` | Pairing-code entry and settings/PDF actions |
| `src/styles.css` | Shared theme, dark-mode contrast, bottom navigation |
| `src/routes/welcome.tsx` | Public marketing page and system theme |
| `src/routes/install-android.tsx` | Android installation guide and system theme |
| `src/routeTree.gen.ts` | Generated route registration; Cloud Backup must be present |
| `src/lib/credit-report.ts` | Local PDF report generation and page footers |
| `src/lib/app-mode.ts` | Native vs public website mode distinction |
| `supabase/functions/device-pairing/index.ts` | Secure code creation/redemption |
| `supabase/cloud_backup_setup.sql` | Consolidated Cloud Backup database setup |
| `supabase/config.toml` | Target project pin and function JWT configuration |
| `.github/workflows/android-offline-build.yml` | CI guards, Android build, APK verification/publishing |

---

## 14. Final instruction to the next agent

Continue from the current `main` branch; do not recreate today's work from scratch. The intended direction is a dependable offline-first credit book with a polished public site and a carefully controlled Premium Cloud Backup journey.

The website sign-in form is **paused, not deleted**. Cloud Backup must read as a professional, sequential process rather than a crowded checkout panel. Payment remains manual and human-verified. Pairing codes are five numeric digits, one-time, short-lived, and rate-limited. The Supabase implementation is not considered live until it is deployed to the exact intended project and tested end-to-end.

Preserve the user's UI decisions, protect local data, verify builds honestly, and report exactly what changed, what passed, and what remains.


## 15. Earlier 1 December commits — the first two sessions and initial UI direction

The GitHub API was queried using the full UTC date range for 1 December 2026. It returned **105 repository commits made before this handover document was added**, followed by the three new commits in Section 11. The list in Section 10 covers the later subset. The following earlier commits complete the same-day commit inventory and are important because they capture the initial UI, login, Premium, and payment architecture decisions discussed in the earlier sessions.

### Initial app shell, bottom navigation, offline state, and summary card

- [`3e70eb5f9f57e6e7162a461c2763ee59f22e70ad`](https://github.com/amanididierprofessional/ikayi/commit/3e70eb5f9f57e6e7162a461c2763ee59f22e70ad) — Clean white UI: flat bottom tab bar + pure white background.
- [`2fddb79256ac660864af71e97385fc095ad84f66`](https://github.com/amanididierprofessional/ikayi/commit/2fddb79256ac660864af71e97385fc095ad84f66) — Restore full original i18n with long Kinyarwanda labels.
- [`9e1342e29b2d4fbde8c73cc215bb3b2ba0dec3b2`](https://github.com/amanididierprofessional/ikayi/commit/9e1342e29b2d4fbde8c73cc215bb3b2ba0dec3b2) — Clean white UI + original Kinyarwanda labels + black add button.
- [`9e0ce93845c5ec6e733fea3baa905bf1d9ecc8d7`](https://github.com/amanididierprofessional/ikayi/commit/9e0ce93845c5ec6e733fea3baa905bf1d9ecc8d7) — Restore i18n with short Kinyarwanda labels.
- [`c11f6a208adfbb108e10e345af84cdda7ad84255`](https://github.com/amanididierprofessional/ikayi/commit/c11f6a208adfbb108e10e345af84cdda7ad84255) — UI polish: short Kinyarwanda nav labels + clean bottom bar + fixed add button.
- [`c9fcdae3f9f6f5ca0e933de1b40caf4a175c9602`](https://github.com/amanididierprofessional/ikayi/commit/c9fcdae3f9f6f5ca0e933de1b40caf4a175c9602) — Clean white UI + short Kinyarwanda labels + black add button.
- [`8b42be0130f2fcc43ad937705b0a8ad93455a83e`](https://github.com/amanididierprofessional/ikayi/commit/8b42be0130f2fcc43ad937705b0a8ad93455a83e) — Keep flat navigation with a smooth active page pill.
- [`0694fd28307785d1605261ae1d745fa12acc5359`](https://github.com/amanididierprofessional/ikayi/commit/0694fd28307785d1605261ae1d745fa12acc5359) — Add a compact illustration to the Total Amount card.
- [`bf9ec9e16f80931e4ffb57222c00d583056cb1b3`](https://github.com/amanididierprofessional/ikayi/commit/bf9ec9e16f80931e4ffb57222c00d583056cb1b3) — Debounce offline status for 30 seconds across route changes.
- [`81fb2a38d27deeb0b9e09856d37733d288ea3873`](https://github.com/amanididierprofessional/ikayi/commit/81fb2a38d27deeb0b9e09856d37733d288ea3873) — Style rounded orange active navigation pill.
- [`c6b68f9434a021dc68c0e18d00b2b6553bacd3b3`](https://github.com/amanididierprofessional/ikayi/commit/c6b68f9434a021dc68c0e18d00b2b6553bacd3b3) — Restore rounded sliding bottom navigation pill.
- [`f9161d685b0b8359372a935740976a0327168b59`](https://github.com/amanididierprofessional/ikayi/commit/f9161d685b0b8359372a935740976a0327168b59) — Restore original Total Amount card background.
- [`2a67d7623138da063d0758062f61e1d37e2331d3`](https://github.com/amanididierprofessional/ikayi/commit/2a67d7623138da063d0758062f61e1d37e2331d3) — CreditBook: clean total + fixed black Ongeraho umuntu button above bottom nav.
- [`104e8bd648858a2e3ffdcc02352175c48d93772a`](https://github.com/amanididierprofessional/ikayi/commit/104e8bd648858a2e3ffdcc02352175c48d93772a) — CreditBook: clean total card + fixed black Ongeraho umuntu button above nav.
- [`6a92da3729aaf7c387a9edfbfbb61e92768674be`](https://github.com/amanididierprofessional/ikayi/commit/6a92da3729aaf7c387a9edfbfbb61e92768674be) — Shell: clean white bottom tab bar with icons + labels.

### Free local app, website-only Premium, and manual payment policy

- [`5466f9f61fac5c10535c0a8d22ebc389abd7c8ae`](https://github.com/amanididierprofessional/ikayi/commit/5466f9f61fac5c10535c0a8d22ebc389abd7c8ae) — Remove app login gate and launch straight into local credit book.
- [`fa1d3346d9c174a644f9a4cdc3fd18148dd854ae`](https://github.com/amanididierprofessional/ikayi/commit/fa1d3346d9c174a644f9a4cdc3fd18148dd854ae) — Preload the app mark and point the site favicon to the dedicated icon asset.
- [`0cc946ffb0118c691ed6e3f15382f65ac7f24bcd`](https://github.com/amanididierprofessional/ikayi/commit/0cc946ffb0118c691ed6e3f15382f65ac7f24bcd) — Move Cloud Backup sign-in and account creation onto the website.
- [`cdb938666cb86f3152b41c61a11e0cb226b99721`](https://github.com/amanididierprofessional/ikayi/commit/cdb938666cb86f3152b41c61a11e0cb226b99721) — Remove app sign-in gate and open the credit book immediately.
- [`512c0b4163d8e6a8b9eb88a1b62f0ba488e8773e`](https://github.com/amanididierprofessional/ikayi/commit/512c0b4163d8e6a8b9eb88a1b62f0ba488e8773e) — Show a one-time Cloud Backup notice after ten credit-book operations.
- [`4ca58a9470ee05086e012fe5f95b0874bd64e51e`](https://github.com/amanididierprofessional/ikayi/commit/4ca58a9470ee05086e012fe5f95b0874bd64e51e) — Make Cloud Backup card informational and remove in-app login controls.
- [`6d993f313b87e9523567a1e12d55193b7067c905`](https://github.com/amanididierprofessional/ikayi/commit/6d993f313b87e9523567a1e12d55193b7067c905) — Make Ikayi usable without an app login.
- [`cf463cd3b91f0ff437b67f6955916ded6ea704b1`](https://github.com/amanididierprofessional/ikayi/commit/cf463cd3b91f0ff437b67f6955916ded6ea704b1) — Count credit-book operations for Cloud Backup reminder.
- [`23d49feb5bf8376aa3e5ba3ea754cad7b07a63f1`](https://github.com/amanididierprofessional/ikayi/commit/23d49feb5bf8376aa3e5ba3ea754cad7b07a63f1) — Restore Cloud Backup route effect and fix native redirect.
- [`81a4a27a24221c831b66ce4bf94c0afb093ea74e`](https://github.com/amanididierprofessional/ikayi/commit/81a4a27a24221c831b66ce4bf94c0afb093ea74e) — Keep the reset confirmation drawer import.
- [`ecba9a4d3c701cd463e908a76652f017030a35c5`](https://github.com/amanididierprofessional/ikayi/commit/ecba9a4d3c701cd463e908a76652f017030a35c5) — Include the Cloud Backup page in the public sitemap.
- [`df982c91e095b24feb49a4df5473ed9af05338c1`](https://github.com/amanididierprofessional/ikayi/commit/df982c91e095b24feb49a4df5473ed9af05338c1) — Make Cloud Backup payment page website-only and use the new Ikayi mark.
- [`928eae471f12d7ea2c78172f263165a37498c667`](https://github.com/amanididierprofessional/ikayi/commit/928eae471f12d7ea2c78172f263165a37498c667) — Promote Cloud Backup near the top of the Ikayi website.
- [`eb9e16d3c5e6578f749ecd4f2fcbc30e63a44132`](https://github.com/amanididierprofessional/ikayi/commit/eb9e16d3c5e6578f749ecd4f2fcbc30e63a44132) — Move Cloud Backup purchase details to the website.
- [`8a1e9f15b82891a9b77335c637b76990ee56597a`](https://github.com/amanididierprofessional/ikayi/commit/8a1e9f15b82891a9b77335c637b76990ee56597a) — Add Play-safe Premium discovery from Cloud Backup settings.
- [`003d7c8f29e2b184c02e395a13509b62760e05bc`](https://github.com/amanididierprofessional/ikayi/commit/003d7c8f29e2b184c02e395a13509b62760e05bc) — Clarify local-only storage before Cloud Backup activation.
- [`ad6513e461a975054e3d93603eac78d34c279ddf`](https://github.com/amanididierprofessional/ikayi/commit/ad6513e461a975054e3d93603eac78d34c279ddf) — Harden payment confirmation form and mobile autofill.
- [`55c509a0919f95b9c22f988e9244c3f972dc70ac`](https://github.com/amanididierprofessional/ikayi/commit/55c509a0919f95b9c22f988e9244c3f972dc70ac) — Skip website payment checks inside native app.
- [`2f4141413a9c8af981da032ab7622c4ecba12bf5`](https://github.com/amanididierprofessional/ikayi/commit/2f4141413a9c8af981da032ab7622c4ecba12bf5) — Hide website payment entry from native Android.
- [`68289e9d40ca746a2f5d2966811f539219991457`](https://github.com/amanididierprofessional/ikayi/commit/68289e9d40ca746a2f5d2966811f539219991457) — Keep manual payment checkout outside the Android app.
- [`d246b250697d9862cbdafd8a4398c60f72c953c6`](https://github.com/amanididierprofessional/ikayi/commit/d246b250697d9862cbdafd8a4398c60f72c953c6) — Add Cloud Backup payment review to admin dashboard.
- [`4d2ea2ee764b80c262dc384a1ba850bca713b65e`](https://github.com/amanididierprofessional/ikayi/commit/4d2ea2ee764b80c262dc384a1ba850bca713b65e) — Add Cloud Backup portal entry to public website.
- [`8a0abe036d2a94925072a9cf41c47c8573074db4`](https://github.com/amanididierprofessional/ikayi/commit/8a0abe036d2a94925072a9cf41c47c8573074db4) — Gate Android cloud sync behind verified Cloud Backup access.
- [`1bd13fbe8c803e8fbf402f58718174ddf6d848ed`](https://github.com/amanididierprofessional/ikayi/commit/1bd13fbe8c803e8fbf402f58718174ddf6d848ed) — Require verified Cloud Backup access before syncing.
- [`c393f581061979a6a30eb9e6eef36c48914c2171`](https://github.com/amanididierprofessional/ikayi/commit/c393f581061979a6a30eb9e6eef36c48914c2171) — Refine language switcher and remove in-app cloud purchase onboarding.
- [`ee5af3a2ac89182e391e51bfd6eec22759a09105`](https://github.com/amanididierprofessional/ikayi/commit/ee5af3a2ac89182e391e51bfd6eec22759a09105) — Polish login actions and remove login tagline.
- [`1c653761b425bfa58ea60225f9b584c098885ad4`](https://github.com/amanididierprofessional/ikayi/commit/1c653761b425bfa58ea60225f9b584c098885ad4) — Hide visible scrollbars across Ikayi pages.
- [`922db6e3b16b7d3a2c2e0948bfd4cfaefae37bc5`](https://github.com/amanididierprofessional/ikayi/commit/922db6e3b16b7d3a2c2e0948bfd4cfaefae37bc5) — Add secure Cloud Backup payment review schema.
- [`67700df39aed9f5890eef69e0cd644baf574f2f3`](https://github.com/amanididierprofessional/ikayi/commit/67700df39aed9f5890eef69e0cd644baf574f2f3) — Add Premium website Cloud Backup payment portal.
- [`6ec88ccc2f5f1fd4906f13af7d9c60d6d64364cb`](https://github.com/amanididierprofessional/ikayi/commit/6ec88ccc2f5f1fd4906f13af7d9c60d6d64364cb) — Add Cloud Backup access and payment helpers.
- [`c6a88b47e13638b58b52388a3f9edabce77929c2`](https://github.com/amanididierprofessional/ikayi/commit/c6a88b47e13638b58b52388a3f9edabce77929c2) — Add new icon for different devices.
- [`2c4010524a360a8df0fabd71a82f3dcc2edbb6d7`](https://github.com/amanididierprofessional/ikayi/commit/2c4010524a360a8df0fabd71a82f3dcc2edbb6d7) — Fix login action button JSX.
- [`f4d6d9648717e17175af9ec861d69d12fb72a89d`](https://github.com/amanididierprofessional/ikayi/commit/f4d6d9648717e17175af9ec861d69d12fb72a89d) — Clean unused shell button import.
- [`4601d242a48473ca8a455bf654fac45b37354b13`](https://github.com/amanididierprofessional/ikayi/commit/4601d242a48473ca8a455bf654fac45b37354b13) — Remove remaining login tagline footer.

### Additional notes from this earlier work

- The app login gate was intentionally removed so the basic local credit book opens directly. Do not reintroduce a mandatory login gate for ordinary local credit-book use.
- Cloud Backup account creation/sign-in was moved to the public website at that stage. The latest decision now temporarily hides that website form; it does not reverse the decision to keep the normal app login-free.
- The in-app Cloud Backup card is informational. Cloud Backup purchase/payment details remain on the website, not inside the Android app.
- Native Android should not run website payment checks or show website checkout entry points. Keep the manual Mobile Money checkout outside the native app.
- Android cloud sync is gated by verified Cloud Backup access. A normal local credit book must continue working without that entitlement.
- The admin dashboard is part of the payment-review workflow. Only an authorized admin should approve a payment and activate access.
- A one-time Cloud Backup notice was introduced after ten credit-book operations. Preserve its one-time nature and avoid showing it on every visit.
- Cloud Backup must clearly state that ordinary records are stored locally before a user activates cloud backup.
- Platform-specific app icons were introduced for Android; keep them aligned with the app mark.
- The public Cloud Backup route belongs in the sitemap and public website navigation.
- The earlier navigation iterations briefly experimented with shorter Kinyarwanda labels, then restored the full original labels. The full original Kinyarwanda wording is intentional and should not be shortened without a fresh user request.
- The user's initial constraint was to preserve the flat navigation and smooth rounded active-page pill, restore the Total Amount card background, add the small right-side illustration, and delay offline confirmation for 30 seconds. Later sizing/accessibility requests raised the Add Person action and adjusted bottom-nav dimensions; these later requests should be followed while retaining the same visual language.


### Platform icon rollout — additional commits

- [`75c7695eb985273be23b8561f3d79f321be13dff`](https://github.com/amanididierprofessional/ikayi/commit/75c7695eb985273be23b8561f3d79f321be13dff) — Use the new platform-specific Ikayi app icons in Android builds.
- [`cad90fac97c7c1672a2f576222b4f0a7ca2c3f6a`](https://github.com/amanididierprofessional/ikayi/commit/cad90fac97c7c1672a2f576222b4f0a7ca2c3f6a) — Use the new Ikayi app mark as the website favicon.
- [`c06339fd29a4ca0494e6576e7a753e3bc64df00c`](https://github.com/amanididierprofessional/ikayi/commit/c06339fd29a4ca0494e6576e7a753e3bc64df00c) — Use the new transparent Ikayi app mark on authentication.
- [`1c46959b7a3a4d4eb2088d2bdcd287166b5436eb`](https://github.com/amanididierprofessional/ikayi/commit/1c46959b7a3a4d4eb2088d2bdcd287166b5436eb) — Use the new transparent Ikayi app mark in the app shell.

