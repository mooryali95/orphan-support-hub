<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Protected reads
- Test-account operations check authenticated `is_admin` before loading the privileged client; deletion requires both the server-only registry and immutable auth app metadata, refuses elevated roles/self-deletion, and uses auth soft deletion to preserve linked business records.
- Sponsorship dashboard joins use only permitted child card columns; private photos and locations stay behind the existing child-access gate.
- Dispatch queue totals use a dynamically loaded privileged client only after an authenticated `is_admin` check; this counts all recipients without exposing their notification rows.

## Ownership
- Render the hall title's platform logo with the shared `KahataynMark`, not a copied image, so logo updates propagate automatically.
- The platform is solely WAMY's (الندوة العالمية للشباب الإسلامي) and carries no other organisation's name or mark; the owner's names, lockup line («منصّةٌ من …»), logo alt text and licensing line (WAMY may grant or license the platform's operation to other organisations) live only in `src/config/brand.json` (`owner`) and are read through `brandFor`, which states ownership without claiming accreditation, audit or live integration.
- Show ownership through `src/components/brand/OwnerLockup.tsx` (`InstitutionLockup`: WAMY first, gold hairline, Kahatayn product mark; below `sm` the owner's name as `OwnerLine` text, never a cropped glyph; `WamyLogo`, `OwnerLine`, `OwnerPlate`, `OwnerLogoPlate`); the WAMY logo is the raster `public/brand/wamy-logo.png` taken from WAMY's minutes, shown only on its light plate (`OwnerLogoPlate`, on every surface and theme) until WAMY supplies an official vector, with no traced, recoloured or reversed copy. WAMY's navy and sky stay inside its logo; all UI, including `VerifiedSeal`, uses the product palette.
- Verification carries `VerifiedSeal` (`src/components/brand/VerifiedSeal.tsx`): an open ring with a tick and level pips, no filled disc, so it never resembles the Kahatayn product mark («//» on a filled disc) and takes nothing from WAMY's logo. It means verified on the platform by its rules, never an outside audit or accreditation, and it is never shown on a sample or empty record.
- Kahatayn's own «//» (`StrokeRule` in `src/components/brand/StrokeMotif.tsx`, product colours through `currentColor`) is the statement letterhead divider only, never behind text, cards, photos or panels, never mirrored, and the `stroke-motif` class hides it under forced colours and high contrast. Heroes carry one decorative system at most, and phones carry no motif by design.

## Demonstration boundaries
- Keep showcase geography and fictional child cards in a shared browser-safe demo module, separate from payable child IDs; this prevents sample data from entering financial workflows.
- Demo office records use an explicit name prefix and remain inactive until replaced by reviewed source data; this avoids implying accreditation or a live integration.
- Trial mode (`/try`) is removable with one command (`npm run trial:remove -- --apply`, `docs/trial-mode.ar.md`): every trial file is listed in `trial.manifest.json`, and real code never imports one — it reaches trial data through `useDataFn`/`registerDemo`, trial UI through `src/lib/trial-slots.ts`, and `/try` links through `trialRoute` behind `TRIAL_ENABLED` (`src/lib/trial-gate.ts`), so launch deletes files without editing real screens (locked by `trial-manifest.test.ts` and the CI `trial-removal` job).
- In the live hall (`/hall`) only the WAMY network and the directory's country counts (`hallDirectory`) are real; every panel of regions, funding, payment or impact carries the sample chip from `src/lib/hall/live.ts` and says "simulated", so sample figures never pass as results.

## Support selections
- Preserve valid recipients and user-edited amounts across same-place map, catalog, and auth updates; only the existing place-keyed card starts a fresh support sheet, preventing silent pledge changes.

## Guest checkout
- Payment is never blocked by sign-in: guests pay first on the provider's page, their support lives in `guest_supports` (RLS, no client policy), and it links to an account only through `claim_guest_support` with a single-use hashed token and a confirmed email equal to the provider's payer email (`docs/guest-checkout.ar.md`); a guest sees amount, place and receipt, never a child.
- The guest sign-in code never opens an existing account: emails with an account get `sign_in_required` and sign in normally (aal2 rules) before claiming, and a session is handed over only for an account this flow created that holds no role beyond sponsor, no country team, SSO or MFA (`src/lib/guest-claim-flow.ts`); wrong codes count toward the five-attempt lock and sends are capped per token and per email, so a payer link cannot become a back door.
- `record_guest_payment` compares amount, currency and provider with the stored checkout (mismatch → `needs_review`, never claimable) and never loses a late or out-of-order payment (a cancel before a late success leaves the browser token valid); claims use the paid amount and currency, and the receipt email goes once through the `notifications` queue with a token-less link: the drain mints the `#t=` token at send time and stores only its hash (`guest_receipt_mail_token`), so no table ever holds a plaintext claim token.
- Only wrong or expired sign-in codes count toward the lock (`classifyOtpError`; provider rate limits and network errors never do), and a failed send refunds its reserved quota (`guest_claim_send_failed`).
- A partial refund records `refunded_amount` and cancels nothing; only a full refund (or one with no amount) cancels, and a won dispute returns the support to its pre-dispute state. Mismatches, refunds and disputes stay in the admin queue (`admin_guest_review_queue`, `GuestReviewPanel` on the transfers tab) until acknowledged with a note, and each new money event re-queues them.
- Sign up reminders (`guest_enqueue_reminders`, run by reconcile) go only to paid unclaimed guest supports: one at the first published office report in the support's country after payment and one at day 7, at most three messages per support including the receipt, never during the platform email hold or after day 23, never to an email in `guest_mail_optouts`; links are `/claim` (claim token minted at send time) and `/claim#s=` (stop token minted at send time, hash only), and no message carries a child's name, photo or report content.
- The reconcile job deletes, through the auth admin API, only unconfirmed never-signed-in accounts created within ten minutes of a guest code send, older than seven days and with no role, team, SSO, MFA, pledge, sponsorship or claimed support (`guest_stale_claim_users`).

## Payment routing
- Checkout methods follow the supporter's country, not the child's (`docs/design/payment-routing.ar.md`): explicit choice, stored preference, account, edge header, then `DEFAULT`. Adapters register in `src/lib/payments/registry.ts` (Creem, manual, and the test-only `fake`, never live); routes live in `payment_routes` as versioned sets published only through `admin_payment_*` by an admin other than the creator, with an append-only `payment_config_audit`; the public reads only `public_checkout_options` (published live rows, no secret names). `resolveCheckoutOptions` (`src/lib/payment-routes.ts`) keeps the admin's order and excludes a method rather than converting the pledged amount or currency; secrets stay in server env vars, referenced by name only.
- Every checkout start re-resolves published routes on the server (`routedChoice`, `verifyRouteChoice`) for the payer country, charge currency, amount and recurring flag, accepts only a shown provider+method with no fallback (signed-in `startCheckout` takes the sponsor's country and method from `PayRoutePanel`, and goes manual only when a manual route is published for that country and the UI said so; otherwise it returns a clear error), and stores provider, method and route set version on the checkout. Emergency stop is read per start (`loadStoppedProviders` → `isProviderReady`/`paymentProvider`, failing closed); webhooks stay open so started checkouts still settle. Guests never see or get manual transfer, and pay one-off only (the sheet says monthly needs an account); their payer country is self declared and only widens the list among published routes. `guard_pledge_currency` uses `payment_route_currency_ok` with `support_pledges.payer_country`, the same per-country scope as checkout. Publishing needs an admin who is not the creator, any editor or the submitter (`editors`, `submitted_by`). A route in the payer's own currency makes it the default pledge currency with local presets (`src/lib/local-presets.ts`); other route currencies are an explicit switch, and amounts are never converted.

## Support destinations
- Training and in-kind support targets follow `countries.in_network` (WAMY office/field countries on the main map) or `active`; keep that flag in sync with `src/data/wamy-network.ts` so the map and support form show one country list.

## Supporter assistant
- Use the streaming AI SDK Responses boundary with request-local gateway correlation and authenticated, rate-limited access; this keeps credentials server-only and prevents unbounded AI spending.
- Ground answers in an anonymous `orphan_view` projected through an explicit public-card allowlist and published guidance, never caller-authorized details or privileged child reads; this preserves child privacy even for admin callers.
- Keep one session-only conversation and durable server-only access-denial state; this avoids storing donor questions and prevents automatic replay after provider or credit blocks.

## Golden record
- WAMY is the primary source and the office operating platform verifies; authority is per field in `field_authority`, mirrored by `FIELD_RULES` in `src/lib/golden-record.ts` (locked by its test), so neither source silently overrides the other.
- Each country's office platform moves `none` → `shadow` → `active` through `admin_country_source_set`, which re-evaluates stored observations; never write `orphan_field_state` or orphan identity columns around `golden_evaluate`, so critical fields keep human approval and the sponsorship lock.
- Unlinked records wait in `source_link_queue`; files are created only from WAMY records and only by an admin, so names never auto-merge children.
- Source comparison and link matching run on `golden_canon` text, and every observation passes the `golden_detect` trigger; keep new comparisons on canonical text so spelling variants never become conflicts and tampering always raises an alert.
- Sponsors see only `public_verification` (three levels and a month); alert reasons and field values stay admin-only, preserving child privacy.

## Core countries
- The real mode shows only `countries.live_focus` (Sri Lanka, Pakistan with Kashmir as a `country_regions` row, Thailand, Sudan, Senegal) via `public_focus_countries`; the trial keeps the whole network with sample data, so real and sample geography never mix.
- Country presence (code, name, presence) lives once, hand-edited, in `src/data/wamy-presence.ts`; need indicators and context live in `WAMY_NEED` in `src/data/wamy-network.ts`, which builds `WAMY_COUNTRIES` from both (checked by `wamy-presence.test.ts` and `node scripts/gen-wamy-presence.mjs`). Vision pages import presence only, so they stay within the 388KB page budget and the hall carries the data once.
- Sri Lanka and Pakistan entries in `src/data/wamy-network.ts` rest on WAMY management's statement (no public URL); replace `source`/`url` with the official source when supplied, keeping the `in_network` migration list in sync.
- Country teams (`country_staff`: supervisor, data_entry, viewer) reach the verification layer only through `country_can`, checked before an item's status so other countries learn nothing; critical changes and alerts are settled by someone other than their uploader (`received_by`, `raised_by`), so no single staff member can push and approve the same change. Admins are not exempt (`20261128100000`): an admin's own critical upload is settled by another admin or a country supervisor.
- New sponsorships pass `golden_accepts_new_support` (insert trigger, both suggestion functions, `public_verification.accepts`); keep it an indexed check that matches `golden_trust` (locked by `golden-gate-verification`), so flagged files never take new money and suggestions stay fast at 10,000 files.

## WAMY sign-in
- WAMY's platform launches users into Kahatayn with a short-lived signed token to `/api/sso/wamy` (`src/lib/sso/launch-token.ts`, `docs/wamy-sso.ar.md`): single-use `jti`, identities bound by WAMY `sub` in `sso_identities`, session handed over in the URL fragment, and no role granted by the token, so a stolen link or a reused email never yields access beyond the country team and admin roles.
