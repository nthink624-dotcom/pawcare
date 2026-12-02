# PetManager PC/Mobile Data Contracts

## Alimtalk ownership and retired-template lifecycle (2026-10-26)

- `alimtalk_template_registry` is the server-only authority for a code's immutable `platform|shop` classification. A private code belongs to a shop, never merely to its account user. Admin platform mapping, owner selection, runtime resolution and final `sendAlimtalkMessage` all check scope. DB triggers reject private-to-public reassignment, cross-shop selection and retired-code reuse. Unknown owner-namespace codes (`PM` + 26 uppercase hex characters) cannot be claimed as public. Existing conflicting private/public mappings are quarantined inactive by the migration.
- A shop deletion atomically retires its codes, clears the shop reference, removes persisted provider bodies, and queues only submitted codes for provider cleanup. Remaining registry/outbox rows contain technical codes/classification/status, not message bodies or former owner/shop identities. Current selections and request records still follow existing FK deletion behavior.
- `shop_alimtalk_active_codes` is a service-only security-invoker view: pending requests, selected/legacy current codes and the latest approved submission awaiting a choice. Ordinary sync and delivery read only required codes. Full provider discovery is explicit admin work, not part of owner polling, automatic approval synchronization or message sending.
- Targeted relay lookup bypasses global provider listing. Requests are batched to 100 codes, share a global six-call detail pool, cap in-flight unique work at 1,024 and in-memory entries at 5,000, and validate returned code identity. `alimtalk_template_provider_cache` persists per-code responses for five minutes (approved) or one minute (other states); only cache misses/expired codes need provider reads. Late older snapshots cannot overwrite newer checked timestamps. Retired codes cannot repopulate the cache.
- Authenticated `/api/cron/alimtalk-template-cleanup` claims at most 20 codes with leases, checks retired private ownership, and processes at most four at a time. Provider stop/review cancellation always starts with fresh readback and requires final readback to record `stopped|review_cancelled`. Unknown outcomes are not immediately replayed and become manual review after six attempts. Code cleanup never sends a customer message.
- `review_cancelled` means review cancellation, not provider deletion. Approved-template deletion, retention duration and provider account quota are not inferred. The worker never performs unverified irreversible deletion. `/api/admin/alimtalk/template-cleanup` exposes aggregate states and up to 100 review items to admins only.
- Register/retire operations already in transit cannot be retroactively unsent; access checks prevent new operations from using retired or foreign codes. No statistical claim of zero software risk follows from these controls or tests.

## Owner Alimtalk approval synchronization (2026-10-25)

- Owner approval GET reads durable `shop_alimtalk_approval_sync.observed` and unread notices only; it never requests the provider catalog. The authenticated server cron `/api/cron/alimtalk-approvals` synchronizes every five minutes, including shops with no active browser. A first synchronization baselines existing platform approvals but announces already-approved owner submissions. Approval never activates a selection.
- `alimtalk_approval_job` is server-only (RLS enabled, no public/anon/authenticated grants). Its singleton cursor and 330-second lease serialize scheduled runs. A run checkpoints only fully completed pages, resumes on the next invocation, and preserves the previous checkpoint on provider/shop failure. It has no message-send capability.
- Latest observations replace the previous observation map, including revoked, stopped, mismatched and removed approvals; historic notices remain, but only current matching fingerprints are returned. Read receipts and notification-type selections remain independent.
- Owner selection candidates require positive membership in that shop's submitted alias/body/buttons or an explicit platform alias mapping. Provider-only unknown codes are private by default. Shop request history and notices are read in ordered 500-row pages; global unpaged tenant exclusion lists are not used.
- Relay catalog pagination follows provider `totalPage`/`totalCount` without the former 20-page cap. Repeated/incomplete pages fail closed. Catalog refreshes are shared for 60 seconds with one in-flight refresh; detail lookups have at most six concurrent calls and a five-minute cache invalidated by provider list revision/status changes. Failed refreshes do not substitute stale approvals. Selection reads request only their allowed provider codes from the relay. Sync latency includes provider processing, cache refresh and resumable scheduling; five minutes is a schedule, not a delivery SLA.

## Owner booking deposit first paint (2026-10-19)

- Authenticated owner/manager `/api/bootstrap` and `/api/owner/schedule` embed a lightweight `appointments.deposit_summary` in the existing appointment read. It contains the shared account ID/state, requested/confirmed/refunded/refund-due totals, this booking's reserved deduction, payer/report status and unverified warning. No event aggregation or per-booking RPC is used. Public bootstrap does not include appointments; staff projections exclude this field.
- `deposit_summary: null` means the join found no linked deposit. Omitted means unqueried, not zero/no-deposit. This is first-paint information only, not a mutation version: fresh preparation reads and existing version/idempotency checks remain authoritative. Unknown final service price remains unknown; remaining payment is never defaulted to zero.
- Expanded owner details may include `ledger.relatedBookings` and `ledger.movements` with authorized shop-scoped booking/date labels. The existing money RPC is unchanged. Customer views do not render these internal records. No schema, policy, settlement or audit records are changed by this UI projection.

## Mobile deposit flow and authenticated bootstrap actor (2026-10-18)

- Customer booking completion retains its existing receipt but replaces the current history URL with the signed manage fragment. Reload, back/forward restore and re-entry read the canonical booking; they do not re-submit creation or extend the original deposit deadline.
- Customer/owner deposit presentation is shared in `apps/shared/components/booking-deposit-ledger-panel.tsx`; platform adapters use the existing authenticated preparation and appointment APIs. No independent mobile ledger or settlement calculation exists.
- Authenticated `/api/bootstrap` adds optional `actor: { shopId, role: owner|manager|staff, staffId, userId? }` from `requireOwnerShop`, after existing staff data scoping. `userId` is the freshly authenticated principal, not the shop's primary owner or a client/profile field. Public bootstrap does not include it. Mobile must prefer and validate this server actor, not infer an owner membership from whether the shop has an owner profile. Staff still requires a matching single staff lane and assigned bookings; invalid actors fail closed. Older responses retain the existing profile-based compatibility path. This projection grants no mutation permission; existing endpoint checks remain authoritative.

### Owner startup presentation cache (2026-10-30)

- Owner entry and authenticated API requests distinguish a temporary Supabase Auth failure (HTTP 503) from a missing or rejected session (HTTP 401). A temporary failure keeps the client refresh credential available for recovery. Expired access tokens cannot authorize requests; fresh server Auth and current shop and staff authorization still gate live operations.
- The home may display a previously API-confirmed booking projection while a fresh entry request runs. It is explicitly identified as `source: local_snapshot` with its confirmation time. It is not a fresh bootstrap or a second business datastore; row IDs and relationships remain canonical. No fabricated reservations or missing-list-as-zero fallback is permitted.
- The presentation is partitioned by the server-verified `actor.userId` and `shop.id`, encrypted with AES-GCM in IndexedDB using a nonextractable per-partition key, and expires after 24 hours. Another account/shop cannot read the former active partition. Logout invalidates pending cache work and removes snapshots and keys. Authentication/access denials discard the presentation. Browser storage and an unverified JWT subject are lookup hints only.
- The projection omits owner identity/profile fields, guardian/pet/appointment free-text notes, staff contacts/images, report bodies, photos, messages and feedback. Live data replaces the projection in the same mounted form tree, preserving drafts. Initial inputs work during refresh; client write helpers additionally reject mutations until a fresh entry is accepted. Server Auth, membership, staff scoping, subscription, deposit and overlap checks remain unchanged and authoritative.
- Cache records bind to a synchronously captured, cross-tab invalidation stamp as well as the IndexedDB generation. Clearing rotates the stamp before awaiting crypto or IndexedDB work; older reads/writes cannot publish or recreate a cleared presentation. Unsupported persistence falls back to fresh networking.
- A client-only `ownerStartupProjection.coverage = booking_inputs` marker identifies omitted fields. Existing booking/customer detail editors and settings do not mount from this partial projection, so omitted text is never asserted to be absent or retained as an empty editable initial value. New reservation/customer drafts remain mounted and editable across the live replacement. The call-entry flow remains available.
- A separate service worker stores only explicitly opted-in public owner HTML and same-origin hashed Next static assets. It must not intercept/cache API/Auth responses, RSC data or mutations. Its public document is published only when its first-render assets have been prepared successfully. Public UI caching and private encrypted presentation storage have separate boundaries.

## Configurable deposit deadline (2026-10-13)

`BookingPolicy.depositHoldMinutes` is an optional integer 1..1440, defaulting to 20 for legacy records. Owner PUT validates it; public policy GET exposes it. New request deadlines use the saved preparation policy and are capped at appointment start. Existing dueAt values are never rewritten. Apply 20261013145604_configurable_deposit_deadline.sql before the web release. Missing deposit payment values block dispatch.

예약금·서명 동의서·노쇼 조건 공통 계약: [booking-preparation-contract.md](booking-preparation-contract.md). 로컬 구현이며 원격 적용 전 단계.

### 2026-10-26 예약 상세 동의서 안내 계약

- 오너용 예약 준비 응답의 `consentStatus`에는 현재 `policyVersion`, 미완료 문서의 `pendingDocuments` (`id`, `version`, `title`, `scope`), 발송 불가 사유 `deliveryBlockReason`을 포함한다. 고객 응답에는 이 오너용 보조 필드를 넣지 않는다.
- `/api/owner/customer-consents` POST는 기존 `templateId`/`templateVersion` 한 건 또는 `documents: [{ id, version }]` 목록 중 하나를 받는다. 현재 정책 버전·매장·고객·문서 범위와 오너의 `confirmedExistingConsent: true` 확인을 기존 RPC에서 검증한다. 기존 동의 인정은 고객 서명을 생성하지 않는다.
- 예약 안내 요청 이력의 `retrySafe`는 확실한 미발송 여부를 나타낸다. 명시적인 오너 동작만 재요청할 수 있으며, 발송 중·성공·결과 불명 상태는 재발송하지 않는다. 이전 요청 이력은 보존한다.

_Last updated: 2026-09-08_

## Source Of Truth

- `D:\petmanager` is the source of truth for PC/admin web, shared backend/API, Supabase schema, migrations, and shared data contracts.
- `D:\petmanager-app` follows these API and data contracts for owner/staff mobile web and hybrid app surfaces.
- Mobile-specific UI can differ, but API payloads, database field names, status semantics, and notification rules must stay compatible with PC/backend.

## Shared API Surface

Mobile and PC should use the same backend contracts for these routes unless a change is explicitly coordinated:

- `/api/owner/media/*`
- `/api/customer-page-settings`
- `/api/staff-members`
- `/api/notifications/visit-reminders`
- `/api/owner/call-integrations`
- `/api/owner/call-events`
- `/api/webhooks/calls/{integrationId}`
- `/api/appointments`
- `/api/bootstrap`
- `/api/customer-benefits/quote`
- `/api/customer-bookings`
- `/api/owner/profitability`
- `/api/owner/data-import`
- `/api/owner/price-guide-photo-import`

## Marketing First-Touch Acquisition Contract

- `POST /api/marketing/acquisition` accepts only `landing_view` or `landing_cta_click`, the fixed signup CTA identifier, and the allowlisted fields `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and `utm_term`. Unknown query fields are ignored; recognized malformed or duplicate values are rejected.
- `acquisition_id` is a server-generated random UUID stored in an HttpOnly, SameSite=Lax first-party cookie. It must not encode or derive from an owner, email, phone, shop, device, IP address, referrer, or landing URL.
- First-touch source values are immutable. A later visit may add an idempotent event but cannot update the original direct/UTM classification or UTM values.
- UTM values are normalized to lowercase ASCII slugs and bounded to 64 characters for source/medium and 128 characters for campaign/content/term. Email-like, phone-like, URL/markup-like, oversized, or otherwise free-form values fail closed and are not stored.
- PASS verification may add `identity_verified` only after the existing verified-result boundary. Atomic owner signup binds the acquisition to the exact completed `signup_request_id`, Auth user, and shop; a replay with the same tuple is idempotent and any stale or cross-shop tuple is rejected before mutation.
- Post-signup milestones use only `record_bound_marketing_acquisition_milestone_v1` with the exact bound owner/shop and a hashed authoritative event key. The contract supports setup completion, test booking, day-7 activation, and paid conversion, but a product route must not emit one until its canonical event and rule are defined.
- `marketing_acquisitions`, `marketing_acquisition_bindings`, and `marketing_acquisition_events` are backend-only. RLS is enabled, direct `public`/`anon`/`authenticated` access is revoked, and service-role RPCs use unique event keys to prevent duplicate events.
- Until migration `20260908090000_marketing_acquisition_first_touch.sql` is separately applied, signup and PASS continue normally and attribution reports `schema_missing`; clients must not invent a local success record.

## Owner Email Authentication Contract

### Secure signup price-guide import contract

- `/api/auth/signup/price-guide-token` issues a short-lived, one-time analysis token bound to the anonymous signup session, IP hash, and session-scoped device identifier. The analysis endpoint rejects requests without this token.
- `/api/auth/signup/price-guide-preview` accepts one JPEG, PNG, or WebP image only after MIME/magic and real-decoder validation. It rejects oversized dimensions, excess pixels, animation, truncated containers, and trailing polyglot data.
- The preview route applies an 8.5MB multipart hard limit before `formData()` or a complete request buffer is created. The image itself remains limited to 8MB; the separate 512KB allowance is multipart envelope overhead. Missing, false, or chunked `Content-Length` requests are still bounded by the stream reader and a 15-second body deadline.
- The server auto-rotates and re-encodes the image to bounded JPEG without EXIF/GPS before any provider call. Input and sanitized buffers are zeroed on every success/failure path after use.
- Distributed request claims are stored in `signup_price_guide_analysis_requests` using only HMAC subject hashes, SHA-256 file hash, cost counters, safe failure codes, and encrypted short-TTL structured-result cache. Original images, AI raw responses, unconfirmed drafts, raw IP/device identifiers, and provider error bodies are forbidden.
- The public analysis contract supports `429` with `Retry-After`, concurrent request limits, daily cost limits, duplicate-file cache reuse, and a provider circuit breaker.
- `DELETE /api/auth/signup/price-guide-preview?reason=` is the authenticated cleanup contract for `confirmed`, `cancelled`, `retake`, `manual`, and `abandoned` transitions. The client must complete this purge before confirming or leaving the service-price step; a purge failure is fail-closed and retryable rather than being reported as success.
- `signup_price_guide_analysis_requests` uses `tombstoned` as the sanitized cleanup state. Purge immediately nulls IP/session/device/file hashes, cache links, and encrypted cache content. Expired cache, stale processing rows, failure/timeout, cancellation, retake, confirmation, and abandonment all enter this cleanup path. Tombstones retain only non-identifying failure/cost evidence briefly and are deleted after `cleanup_after`.
- `cleanup_signup_price_guide_analysis_v2` and `cleanup_signup_price_guide_security_meter_v1` run inside each distributed v2 claim and can be retried by the service role. The encrypted analysis cache TTL is 5 minutes, stale processing TTL is 2 minutes, and a sanitized tombstone is deleted after 1 hour; meter retention follows the separate meter TTL rules below.
- The reviewed rollback contract is `supabase/rollback/20260827031414_secure_signup_ai_price_guide_metering.rollback.sql`. It blocks while analysis is processing, revokes and drops the v2 analysis RPCs, purges all analysis artifacts, removes the separate meter state, and deliberately does not restore the purge-bypassable v1 gate.
- Preview rows are editable browser state only. Only rows explicitly confirmed by the owner are included in the final signup payload and written to the canonical detailed price-guide source inside the signup transaction.
- `claim_owner_signup_v5` serializes each `signupRequestId`, and `mark_owner_signup_auth_created_v5` records the one Auth user created for that request. `complete_owner_signup_v5` verifies the Auth email and absence of unexplained partial signup data, then delegates the verified KCP identity, phone-trial claim, shop/profile/membership/canonical services/default owner staff, subscription, and idempotent result to the existing v4 provisioning transaction; signup does not initialize Alimtalk credits.
- Supabase Auth creation remains an external boundary. Any database/KCP/Credit failure requires Auth compensation; a failed compensation is recorded as `compensation_pending` and must never be presented as successful signup.
- Development fixture mode requires `SIGNUP_PRICE_GUIDE_FIXTURE_MODE=true`, is unavailable in Production, and must be visibly labelled. A real Vision E2E is not complete until `OPENAI_API_KEY` is connected in Development.

Owner authentication supports email/password and social sign-in through Supabase OAuth (`google`, `kakao`, and custom provider `custom:naver`). Provider setup/approval and deployment are separate activation steps. Owner signup consent is stored in `owner_profiles.agreements`.

- Web `/login` presents Naver, Kakao and Google. `GET /api/auth/social/providers` returns only `{ naver, kakao, google }` availability booleans with `Cache-Control: no-store`; credentials and raw provider configuration stay server-only. Missing setup shows recoverable Korean guidance.
- `/auth/callback` exchanges the PKCE code once, then calls the existing authenticated `GET /api/owner/shops`. Only server-verified shop access permits the existing owner-session handoff. Provider email and `user_metadata` never grant access, create profiles/shops, or fabricate demo access.
- Social authentication alone does not complete owner signup, KCP verification or required consent. Identities without shop access are signed out locally and directed to existing signup/login. Identity linking remains Supabase-managed, without application-level email-match merging.
- Existing owners can use `/owner/social-accounts` to call official Supabase `linkIdentity`. A per-tab pending record binds the original verified user, requested provider and ten-minute expiry. Callback must preserve that user and verify the requested identity before using the existing authenticated shop API and session handoff. Cross-account identity conflicts fail closed; there is no automatic identity transfer, email-based merge or membership grant.
- Callback return paths use the existing owner/account-deletion allowlist after URL normalization. External URLs, backslashes and control characters are rejected. Codes are removed from the callback address and never forwarded or logged. Application code does not persist provider tokens.
- Mobile `/login` reads the same canonical provider booleans, opens the system browser for native sign-in, and binds the PKCE return to a single ten-minute attempt. The app accepts only its registered social callback and exchanges the code in the original app client. The mobile browser uses its own same-origin callback with the same shop-check and session rules. Existing binaries without the native bridge keep email/password login. See `docs/operations/social-login-setup.md` for the exact callback paths and release checks.

- Completed owner signups store `agreed_at`, `terms_version`, and the selected agreement values.
- `auth.users.email` is the canonical login identifier. The legacy `owner_profiles.login_id` column remains for schema compatibility and must contain the same normalized (trimmed, lowercase) email address.
- Do not generate, store, or expose internal owner email aliases such as `@owner.petmanager.local` or `@owner.pawcare.local`.
- PC and mobile use these shared payloads: `POST /api/auth/login` `{ email, password }`; `POST /api/auth/signup` `{ email, password, ...verified identity fields }`, which returns an immediate session after successful KCP verification; `GET /api/auth/check-email?email=`; `POST /api/auth/find-email` `{ identityVerificationToken }`; `POST /api/auth/reset-password` with `email`; and `PATCH /api/owner/account/email` `{ shopId, email, currentPassword }`.
- Email lookup must use only the completed KCP/PortOne identity-verification token. The server derives name, birth date, phone number, CI, and DI from that verified result; clients must not send or compare self-entered identity details.
- Identity verification purposes use `find-email` and `reset-password`. The request/verify identity routes accept `email` when the reset flow needs the development profile lookup.
- Owner-facing screens must label the field `이메일`, use `type="email"` and `autocomplete="email"`, save a remembered email only by explicit user choice, and link to `/login/find-email`. They must not retain old ID input labels or `/login/find-id` paths.
- Phone identity verification remains the account identity proof for signup, email lookup, and password reset. It does not prove ownership of an email inbox.
- KCP identity verification is the required account proof. Signup does not send or require an email confirmation link, and the owner is signed in immediately after signup completes.
- Every PortOne identity attempt is created by the server. `POST /api/auth/request-verification-code` returns the server-generated `verificationRequestId`, a PortOne-compatible `providerIdentityVerificationId`, and a one-time `verificationState`; the database stores only the SHA-256 state hash and its request expiry. Newly created mobile PortOne requests and the mobile SDK wait use a bounded fifteen-minute window; existing request deadlines are never extended retrospectively. Local OTP challenges retain their five-minute expiry, and verified-identity tokens retain their existing ten-minute lifetime. PC requests retain their existing lifetime; both runtimes enforce the deadline stored on the same canonical request row.
- A mobile production build must pass a customer-free PortOne read-permission probe before deployment. It performs a single GET for a random nonexistent identity ID using that deployment's configured secret/store and accepts only the expected identity-not-found response. Rejected credentials, missing configuration, and unexpected responses stop the build without printing provider messages, customer data, credentials, or request identifiers.
- Mobile identity result lookup and its production preflight use server-only `PORTONE_IDENTITY_API_SECRET` when configured, with `PORTONE_API_SECRET` retained as a legacy fallback. Billing continues to use its existing `PORTONE_API_SECRET`; adding the identity-specific credential does not change billing credentials, permissions, or request payloads. The identity-specific value must never use a `NEXT_PUBLIC_` variable.
- `POST /api/auth/verify-pass` must reject the request before calling PortOne unless the request id, purpose, provider id, state hash, allowed status, expiry, and unconsumed state all match the same `owner_identity_verifications` row. A completed-result retry may rotate a verification token only for that same exact unexpired binding.
- PortOne SDK waits and identity API fetches are bounded. Timeout, cancellation, mismatched callback, and stale/replayed binding errors use Korean recovery guidance and never trigger a new provider verification automatically.
- Owner signup accepts only the current server `OWNER_SIGNUP_TERMS_VERSION`; a client-supplied historical or arbitrary legal version is rejected and cannot be persisted.
- Owners may correct the login email in PC settings. The server must verify the currently logged-in owner, shop ownership, and current password, then update `auth.users.email`, `auth.users.user_metadata.login_id`, and `owner_profiles.login_id` to the same normalized email in one protected operation. Email changes do not use a confirmation-mail flow.

## Owner Signup Service Pricing Contract

- `POST /api/auth/signup` accepts `signupRequestId` (UUID) and either canonical `priceGuideDocument` or legacy `servicePrices` together with the verified owner/account/shop payload.
- Each legacy service price row contains `id`, `name`, `price`, `durationMinutes`, `species` (`dog | cat | all`), `breedGroup`, and `weightBand`.
- The canonical v2 signup payload is `priceGuideDocument: PriceGuideV2`. `servicePrices` is legacy compatibility input only. When `priceGuideDocument` is present, the server ignores any client-provided `servicePrices`, validates the v2 document, and regenerates the compatibility rows itself.
- `PriceGuideV2` is strict and contains `schemaVersion: 2`, `source`, `overallNote`, `rows`, `surcharges`, and `aiReview`; it may additionally carry the backward-compatible `tableGroups` photo-layout metadata described below. Declared nested keys are strict, nullable values use `null`, and undeclared fields are rejected.
- `source` is one of `ai_imported` (initial AI photo extraction output; when reviews exist, it remains this way while any review is unresolved and none is corrected), `owner_corrected` (an AI-derived document after any review is marked `수정했어요`; once reached, this state is retained), `vision` (AI photo extraction), `fixture` (local test fixture), `manual` (owner-entered), `owner_confirmed` (owner-confirmed canonical document; an AI-derived document reaches this only when every item in a non-empty AI review set is marked `맞아요` and no correction exists), or `legacy` (adapter output from an older service row).
- Each `rows[]` item contains `serviceName`, `species` (`dog | cat | all | unknown`), `breedNames`, `breedGroup`, `sizeClass` (`small | medium | large | extra-large | all | unknown`), `minKg`, `maxKg`, optional `weightBandLabel`, `priceKind` (`fixed | starting | range | unknown`), `priceMinKrw`, `priceMaxKrw`, `durationMinutes`, and `note`. `weightBandLabel` preserves the exact visible source row label when a photo uses a band such as `2kg 이하`; nullable fields remain `null`, and unknown values must not be guessed.
- Optional `tableGroups[]` preserves the photographed table axes without turning empty cells into services. Each group contains the exact `sourceLabel`, explicit `species`, `breedNames`, `sizeClass`, ordered `weightBands` (`label`, `minKg`, `maxKg`, `note`), ordered `serviceNames`, and `note`. Existing stored v2 documents may omit `tableGroups`; new photo-analysis responses include it so group headings, breed examples, weight-only note rows, and dynamic service columns survive review.
- A photo-analysis `rows[]` entry represents one actually visible, non-empty price cell. Empty intersections and UI text such as `확인 필요` are never serialized as synthetic rows, group names, weight bands, or service names.
- When a single numeric price is visible but the card does not state whether it is fixed, starting, or a range, preview may retain that number in `priceMinKrw` with `priceKind: unknown`; `priceMaxKrw` remains absent. Explicit owner selection of a storable price kind and all other strict required fields is still required before save or publication.
- Each `surcharges[]` item contains `condition`, `amountKrw`, `percent`, and `note`. Each `aiReview[]` item contains `targetId`, `field`, `rawText`, `confidence` (`medium | low`), `userConfirmed`, and `userCorrected`; final signup rejects any review for which both confirmation flags are false.
- Preview documents may keep `durationMinutes: null`, but final signup requires every row to have an actual integer duration from 5 to 1,440 minutes. Clients and servers must not invent `60` minutes or any other default.
- The compatibility `services.price` is only a representative value: `fixed`, `starting`, and `range` all use the actual `priceMinKrw`; `unknown` or a missing minimum is not storable. Full starting/range meaning and `priceMaxKrw` remain in the canonical v2 JSON rather than being concatenated into one number.
- The signup route passes the complete canonical document as each `p_services[].price_guide`. The signup SQL preserves it through `v_service -> 'price_guide'` into `services.price_guide` (`jsonb`); the compatibility projection must not replace or flatten that JSON.
- Local code/tests can verify parsing, validation, compatibility projection, RPC payload shape, and the checked-in SQL mapping without contacting a database. Actual persistence and post-login read-back are verified only by an explicitly authorized write/read test against the 연습 DB; until then they must be reported as unverified, not passed.
- Service pricing is collected once before personal/account information and is not asked again in post-signup initial setup.
- Before final signup, editable price rows stay in browser memory. A selected price-guide photo may be sent to `POST /api/auth/signup/price-guide-preview` for request-scoped AI parsing; the original image and any unencrypted editable draft are never written to Supabase Storage or a database, while only an AES-256-GCM-encrypted structured preview result may be kept in `signup_price_guide_analysis_requests` for duplicate-file reuse for up to 5 minutes. The owner-confirmed canonical document is written only by final signup to `services.price_guide`.
- Final signup revalidates all service rows server-side. Auth user creation is followed by one Postgres transaction for shop, owner profile, primary membership, canonical `services`, and initial owner staff; a failed database transaction triggers Auth-user compensation deletion.
- `signupRequestId` is idempotent. Reuse with a different HMAC payload hash returns `409`; completed identical requests reuse the completed result; unresolved compensation is recorded as `compensation_pending` for operator recovery.
- Distinct normalized emails may create distinct owner/shop accounts with the same KCP-verified canonical phone. Phone, CI, or DI duplication alone must not block signup; email/Auth uniqueness remains canonical.
- Trial eligibility is server-only. The server canonicalizes the verified phone and derives current and lookup-required previous purpose-scoped HMAC aliases. The signup route calls `complete_owner_signup_v5`; after its Auth-identity and partial-data checks, the existing v4 provisioning transaction atomically creates the owner/shop/service records, claims the phone trial, creates `owner_subscriptions`, and stores the idempotent result.
- `owner_trial_identity_claims` and `owner_trial_identity_aliases` store no raw phone, email, user/shop ID, CI, or DI. The claim has no account/shop foreign key so account deletion cannot reset eligibility. Key rotation keeps previous aliases required until every claim has the new alias and the retirement check reports missing 0.
- The first successful claim returns `trial: { eligible: true, days: 14 }`, `billingRequired: false`, `nextAction: initial_setup`. Later successful signups for the same identity return `trial: { eligible: false, days: 0 }`, `billingRequired: true`, `nextAction: billing`.
- Clients must not send or infer `trialEligible`, `trialDays`, or `billingRequired`. PC and mobile consume the same main signup response and route billing-required signups to the canonical owner billing flow.
- Signup creates the canonical single `single_monthly_v1/1m` subscription entitlement with product version `2026-08-v1` and an immutable `29,000 KRW` price snapshot. Legacy `monthly` remains a historical 19,000 KRW/500-credit code and must not be reused or rewritten for new sales. Signup must not create/reset Alimtalk credit balances or events; notification access follows active subscription entitlement rather than plan credits or additional top-ups.
- New Alimtalk top-up sales are disabled: owner purchase CTAs are absent and purchase/confirm APIs return 410 before auth/body/provider work. The PortOne webhook may reconcile only legacy `alimtalk-credit-purchase` payments with a PAID timestamp before `2026-08-27 00:00 KST`; later payments must never grant credits.
- If any of `owner_subscriptions.current_plan_code`, `featured_plan_code`, or `auto_renew_plan_code` is `single_monthly_v1`, the row must carry the exact `2026-08-v1 / 29000 / KRW` snapshot. Subscription payment ledger rows for the code carry the same immutable snapshot and reject later mutation.
- Post-signup initial setup uses the current authorized shop's persisted data as its only completion source: valid enabled business hours, at least one persisted staff member with a role and valid default work schedule, then at least one active canonical customer-service option.
- `/api/bootstrap` exposes this derived, shop-scoped state as `initialSetupReadiness` (`shopId`, `steps.hours`, `steps.staff`, `steps.pricing`, `completed`, `nextStep`). A missing or mismatched `shopId` fails closed as incomplete. URL query parameters and browser storage never mark setup complete.
- A successful final service save must be followed by an authoritative essential-bootstrap read before setup entry points disappear. Save or refresh failure keeps the current shop incomplete and preserves the recovery path.

## Customer Breed Pricing Group Contract

The customer booking flow may derive a temporary price-guide group from the breed entered during booking. It is a display and booking-option filter only; it must not write to `pets.pricing_group`.

- The source is each active detailed price-guide section's `note` field, using comma-separated representative breed names.
- The matched section's `species + title` identifies the eligible customer service group.
- `/api/customer-benefits/quote` and `/api/customer-bookings` receive the entered `breed` and independently apply the same group filter before resolving a service option and price.
- When no confident representative-breed match exists, the customer sees the normal configured service menu so an unknown spelling never blocks booking.
- Staff or owner confirmation in the reservation detail remains the authority for body size, care difficulty, and the saved `pets.pricing_group` value.

## Customer Booking Price And Weight Contract

Customer booking price and duration are resolved from the detailed price guide in this order: representative breed group, entered/stored body weight, then grooming item.

- `POST /api/customer-benefits/quote` and `POST /api/customer-bookings` accept `weightKg` as a required positive number alongside `breed` and `customerServiceOptionId`.
- The backend independently resolves the matching detailed price-guide weight band and uses that exact cell's price and `durationMinutes`.
- If no registered weight band matches, the backend must not fall back to the first band or invent a price/time.
- Customer profile pet responses include the existing database `pets.weight` value so a repeat booking can reuse it.
- Customer booking keeps `appointments.service_id` linked to the canonical active source service. It must never create a per-booking inactive service row.
- The selected detailed price-guide option is retained in `appointments.discount_snapshot` through `customerServiceOptionId`, `customerServiceOptionName`, and `customerServiceOptionDurationMinutes`.
- The resolved price remains in the existing appointment price and discount snapshot fields. The resolved duration defines `start_at` and `end_at`, so later schedule, grooming-record, and rebooking flows preserve the booked duration without a copied service row.
- Customer self-bookings are created as `confirmed` immediately. Do not reintroduce customer `pending`, manual approval controls, or approval-waiting copy.

## AI Booking Recommendation Contract

AI booking recommendations are a product-wide policy shared by PC, mobile, and booking APIs. They are not configurable in the owner settings screen. Existing `shops.reservation_policy_settings` AI keys remain readable only for backward compatibility and do not change customer booking behavior.

Rules:

- AI may rank only slots already returned by the deterministic availability calculation. It must not create, move, or cancel reservations.
- Customer booking always displays every deterministic valid slot. It displays AI-selected valid slots first under `AI 추천 시간` (or `추천 시간` for a safe rule fallback), then the remaining slots under `다른 예약 가능한 시간`.
- The API returns up to four valid rule-ranked recommendations when slots exist; DeepSeek may rerank those valid choices, and failure or timeout falls back to the rule ranking without blocking self-booking.
- The customer screen distinguishes `ai` recommendations from the safe `rule` fallback and never labels an unavailable slot as recommended.
- Recommendations prefer booking times adjacent to existing work to reduce idle gaps.
- A customer booking with no staff selection is assigned to an eligible staff member with the fewest booked minutes, then the fewest bookings, for that date.
- A customer-selected staff member is never changed by staff balancing.

## Required Database Contracts

The shared backend contract includes these tables, views, columns, and storage resources:

- `media_assets`
- `media_variants`
- `petmanager-media` storage bucket
- `staff_members.profile_message`
- `staff_members.profile_image_urls`
- `staff_members.profile_image_asset_ids`
- `appointment_change_events`
- `staff_schedule_overrides`
- `pet_staff_notes`
- `shop_alimtalk_credit_summaries`

## Admin Work Control Plane Contract

### Owner pilot pre-payment benefit

- General owner signup remains a 14-day, card-free trial. An operator-confirmed pilot enrollment replaces that window with exactly 30 total days from the existing `owner_subscriptions.trial_started_at`; it never adds 30 days to the 14-day trial.
- `owner_pilot_benefit_claims` and `owner_pilot_benefit_grants` are separate from the legacy post-payment early-partner claim/grant tables. They never auto-combine with the first-payment benefit.
- A verified feedback or issue grant is an integer of at least 3 days. The resulting pilot free-access window is always recomputed from the original start and may never exceed 60 total days.
- `grant_owner_pilot_pre_payment_benefit_v1` locks the exact `user_id + shop_id` subscription, rejects any paid ledger row, enforces exact idempotent replay, updates the trial end, and appends the reasoned grant in one transaction.
- Only the authenticated admin server route may inspect or request these grants. `anon` and `authenticated` have no table or function privileges; missing migration state fails closed and disables grant controls.
- The checked-in migration and admin surface are source-only until an owner-approved Development/Production migration apply. No source-only test proves a real benefit was granted.

### Owner pilot 20-shop cohort authority

- `owner_pilot_cohort_memberships` is the stable `shop_id + owner_user_id` authority for at most 20 pilot shops. Its lifecycle is `planned | active | paused | completed | excluded`; positions are never automatically recycled and legacy non-members are unchanged.
- `owner_pilot_cohort_membership_events`, `owner_pilot_feedback_events`, and `owner_pilot_first_paid_benefit_grants` are separate idempotent ledgers. Exact-key replay is resolved before mutable state checks, while a changed request using the same key fails closed.
- Every non-empty pilot feedback submission is recorded without severity, duplicate, known-issue, or reproducibility scoring. Only an active, unpaid member with an initial pilot claim and at least 3 available days receives an extension; otherwise intake remains recorded with zero granted days. The original-start total never exceeds 60 days.
- The first confirmed `single_monthly_v1` payment for a non-excluded cohort shop guarantees one 30-day paid-period extension. If the legacy early-partner trigger already supplied the same payment's 30 days, the cohort ledger records that source instead of adding another 30 days.
- Authenticated owner bootstrap may expose the non-sensitive `pilotCohort` projection for its authorized shop. Public and staff-scoped bootstrap responses do not expose it; no admin reason, email, feedback text, or fingerprint is included.
- Feedback content is trimmed and SHA-256 fingerprinted by the authenticated admin server route. Raw feedback text is not persisted by the cohort contract. Recognition/ranking remains `not_decided`/`not_evaluated`; no score or first-place reward is inferred.
- Migration `20260907091000_owner_pilot_cohort_authority.sql` is source-only until a separately approved database apply. PC and mobile consumers must treat `schemaReady: false` or an absent optional projection as a legacy non-member state, not as granted eligibility.

### Tester feedback fast lane

- `POST /api/owner/tester-feedback` is the shared mobile/PC Hanmadi write path. It accepts strict JSON `{ shopId, requestId, category, body, screenKey, appVersion, screenshot? }`; category is `inquiry | improvement | bug`, screen keys use the shared allowlist, and `requestId` is a UUID reused for the same logical retry.
- Every authenticated representative owner may submit. The server binds the exact `owner_shop_memberships` owner row before mutation; `owner_pilot_cohort_memberships` is read only to derive the tester emphasis tag and is never an intake gate. A client flag, Play tester status, shop name, or device property is never authorization.
- An optional screenshot requires explicit `consent: true`, a server-issued `feedback_screenshot` media asset owned by the same owner/shop, private visibility, ready status, JPEG/PNG/WebP, and at most 5 MiB. Feedback storage keeps only the media reference plus canonical type/size, consent time, and a one-way receipt fingerprint. It never auto-attaches customer, pet, appointment, gallery, audio, device, log, URL, or token data. Admin removal deletes exact storage objects, variants, and media metadata before marking the receipt deleted; partial failure is retry-safe and fail-closed.
- The route stores only the tenant/actor identifiers needed for authorization, required feedback body, category, allowlisted screen key, bounded app version, server timestamps, status, and one-way replay/deduplication fingerprints. Customer, guardian, pet, appointment, photo, audio, raw device/log, token, referrer, and free-form URL fields are not accepted or attached.
- Exact request replay is idempotent, changed-payload replay fails closed, matching content is suppressed for 10 minutes, and limits are 5 submissions per hour and 20 per 24 hours for one owner+shop.
- Mobile receives only a compact acknowledgement (`id`, `category`, `screenKey`, `appVersion`, `status`, `createdAt`, `testerEmphasis`, `screenshotAccepted`, `replayed`). Admin-only `GET/PATCH /api/admin/tester-feedback` provides newest-first listing, category/status filtering, status changes, screenshot preview/removal, and explicit tester access decisions.
- Tester access is projected from the same stable `shop_id + owner_user_id` cohort row. `tester_access_review_due_at` is seeded from the existing trial/pilot period; after that timestamp the computed state is `awaiting_owner_decision` and access remains allowed. Only explicit `extend_3_days`, `end`, or `convert` actions mutate the decision ledger. The projection never cancels, charges, or changes subscription/payment rows. D-3, D0, and each three-day overdue reminder use deterministic in-app notice keys.
- Migration `20260908025208_tester_feedback_intake.sql` is source-only until a separately approved database apply. Missing schema must return a recoverable unavailable state rather than a false success.

- `marketing_work_items` is the current operational projection; `marketing_work_events` is the append-only event ledger.
- `marketing_work_approvals`, `marketing_work_artifacts`, and `marketing_work_outbox` remain separate audit, safe-artifact, and delivery contracts.
- Persisted rows are operational-only (`source_type = operational`). Demo fixture/replay data never writes to the operational ledger.
- Server ingestion is idempotent, preserves out-of-order events, and updates the current projection only when the source timestamp is not older.
- `anon` and `authenticated` have no direct table or ingest-function privileges. The server-only gateway token and Supabase service role must never reach a browser.
- Stored summaries are non-identifying. Raw prompts, terminal output, customer identifiers, credentials, and secret values are forbidden.
- Work-state changes keep `execution_enabled = false` and `external_execution = false`; they cannot trigger advertising, publishing, messaging, deployment, or budget changes.

## Data Deletion And Recovery Contract

- `shops.deleted_at`, `shops.deleted_by_actor`, and `shops.deleted_reason` represent a withdrawn shop retained for recovery. PC, mobile, public booking, and bootstrap projections must exclude shops whose `deleted_at` is set.
- Owner withdrawal must soft-delete the owned shop before deleting the related Auth user. If Auth deletion fails, the shop soft-delete must be rolled back.
- `data_deletion_audit` is an internal, append-only backend table. It records hard deletes and shop soft-delete/restore events with the target table, row ID, shop ID, actor identifier, timestamp, reason when available, and a protected row snapshot.
- `anon` and `authenticated` have no direct privileges on `data_deletion_audit`; mobile and PC must not query or mutate it directly.
- Hard `TRUNCATE` is forbidden for protected operational tables. Destructive smoke/capture scripts must run only against a dedicated `SUPABASE_ENV_NAME=test` project, never development or production.

## Appointment Status And Change Payload

Mobile may send or consume these fields through the shared appointment/status flows:

- `mediaAssetIds`
- `notifyCustomer`
- `visitReminderOffsetMinutes`
- `pickupReadyEtaMinutes`
- `staffId`
- `preserveStatus`
- `enforceShopCapacity`
- `allowOutsideShopHours`
- `groomingRecord.treatmentNotes`
- `groomingRecord.specialNotes`
- `groomingRecord.nextRecommendedVisitDate`

Rules:

- Appointment state is shared between PC owner web and mobile owner/staff app.
- `appointments.memo` is the customer request memo. `appointments.staff_memo` is a separate owner/staff-internal appointment memo and must never be exposed through customer booking, result, or shared-link projections.
- The PC/shared-backend migration authority for `appointments.staff_memo` is `D:\petmanager\supabase\migrations\20260818100210_appointment_staff_memo.sql`; mobile consumes the shared field through the PC backend contract and does not own this schema migration.
- `pending` is a legacy/external appointment status accepted by the shared DTO and preserved by PC bootstrap; it is never generated by customer booking or any status-update mutation. Existing `pending` rows may move only to `confirmed`, `cancelled`, or `rejected`; an unchanged `pending` request is a no-op and every non-pending row rejects a transition to `pending`. Unknown stored statuses fail closed.
- A server-only status RPC compares the exact previous status and commits the status row, required completion record/media links, and status history in one transaction. A concurrent or linked-write failure leaves the status unchanged; customer notifications run only after that commit.
- Status updates that require media on PC must use the same requirement on mobile.
- `appointment_change_events` records status/detail changes that need to be visible across surfaces.
- Capacity and shop-hour enforcement flags are backend contracts; mobile should not reinterpret them independently.
- `in_progress`, `almost_done`, and `completed` do not require media. `almost_done` is the pickup-ready notification state before grooming completion.
- Mobile may offer `사진 찍고 시작` and `바로 시작`, but media remains optional. Missing before/after photos must not block pickup-ready or grooming completion.
- Completion upserts exactly one `grooming_records` row for the appointment. `style_notes` stores the customer-visible treatment summary, `memo` stores customer-visible care/special notes, and `internal_memo` stores owner/staff-only notes that must never be exposed through customer result APIs or links.
- `grooming_records.actual_duration_minutes` is derived from `appointments.actual_started_at` and `appointments.actual_completed_at`; clients must not calculate a different persisted value.
- `grooming_records.next_recommended_visit_date` stores the owner/staff-selected recommended return date.
- The completion record uses the appointment's `final_service_price` snapshot when present and synchronizes one linked `shop_revenue_entries` row through `grooming_record_id`.

### Customer booking atomic persistence

- A Supabase-backed customer booking is one server-only atomic RPC request. Guardian, primary pet, appointment, and every `appointment_pet_participants` row commit together or all roll back.
- Every linked guardian, pet, service, staff member, appointment participant, notification, and media asset must have the same `shop_id`; cross-shop identifiers are rejected by database constraints or tenant triggers.
- The RPC keeps only HMAC/SHA-256 request fingerprints for replay protection. It never persists raw request identity data in the idempotency record.
- A provider `paymentId` may be claimed once only. A non-null provider order ID is globally unique, while an unpaid booking keeps that field null. The stored claim is bound to the exact shop, provider order ID, and canonical booking payload hash; reuse with any different booking is rejected.
- Notification and media rows may only reference a guardian/pet pair that matches the referenced appointment; matching a shop alone is not sufficient.
- Customer-facing booking success remains immediately `confirmed`. This does not authorize a pending-approval customer flow.

### Grooming record draft contract

- `grooming_record_drafts` stores at most one unfinished draft per `appointment_id` and must not create customer history, notifications, or revenue entries.
- Draft fields are `treatment_notes`, `special_notes`, `internal_notes`, `next_recommended_visit_date`, and the selected `after_media_asset_id`.
- Owner/manager accounts may edit a draft inside their shop. Staff accounts may edit only appointments assigned to their linked staff member.
- Clients save the same draft immediately to versioned local storage, debounce authenticated server persistence, and recover the newer of the local and server timestamps.
- A completed grooming record clears a base-only server draft. A failed completion keeps the draft and selected uploaded photo recoverable; an unfinished AI care-report draft follows the survival rule below.
- `anon` and `authenticated` have no direct table privileges. The shared owner API and service role are the only database write authority.

### AI care report contract

- AI care reports extend `grooming_record_drafts` and `grooming_records`; they do not create a second customer-history record.
- The only writable and projectable report value is `{ "reportText": string }`. `reportText` is the complete, smooth customer-facing report body; headings, section labels, bullets, and parallel detail fields are not part of the new contract.
- `POST /api/owner/care-reports` accepts either `sourceText` for first generation or `currentReportText` plus `revisionRequest` for revision. Its response object contains only `reportText`; revision replaces the entire current body.
- Typed/transcribed source and revision requests are generation inputs only. The API does not persist them, atomic facts, citations, categories, observations, provider prompts, or provider error bodies.
- `care_report_ai_draft` stores only `{ "reportText": string }` for new drafts and is never customer-visible. A new draft write clears legacy `care_report_observations`, `care_report_voice_transcript`, and `care_report_generation_id` values and clears prior owner confirmation.
- The owner/staff member must review and explicitly confirm the edited body. A confirmed report is copied as `{ "reportText": string }` to `grooming_records.care_report_data` with its confirmation timestamp and photo-consent state.
- An unfinished care-report draft survives grooming completion. Once a confirmed report has been copied to the final record, the server draft may be deleted.
- Customer result APIs may project the normalized `reportText` only when `care_report_owner_confirmed_at` is present. They must never expose legacy observations, voice transcripts, unconfirmed AI output, token usage, cost, or provider errors.
- Before/after photos appear in an AI care report only when `care_report_photo_consent = true` and the existing result-token/media-visibility checks also pass.
- `care_report_sent_at` is set only when an owner-confirmed report is included in a successfully sent customer completion notification.
- AI copy must be observation-only: no medical diagnosis, disease conclusion, medication instruction, or treatment claim. AI never sends automatically; owner confirmation remains mandatory.
- AI generation treats the owner/staff member's typed or transcribed source as the grounding text. A general impression such as `오늘 작업 전체적으로 괜찮았어` is valid input and may be rewritten naturally without inventing details.
- The provider must preserve supported actions, reactions, cautions, numbers with units, body sides, and negation. It must reject or fail closed on PII, unsupported medical claims, invented measurements, changed sides, and reversed negation.
- Iterative generation treats `currentReportText` as the owner-visible working body, applies the latest `revisionRequest`, and preserves unaffected owner edits. Neither value is saved separately from the resulting `reportText`.
- Customer and owner history surfaces render the normalized body once, without empty placeholders or legacy section labels.
- Existing records containing `oneLineSummary`, `treatmentSummary`, `conditionSummary`, `groomingResponse`, `homeCareTips`, or `nextVisitGuide` remain unchanged at rest. Read projections join their non-empty values in that order into one `reportText`; no new write may recreate those keys.
- Verified service, actual duration, current weight, and next recommended date remain separate product facts. They are not automatically concatenated into `reportText` merely to make the AI response look complete.
- Internal shop notes, unconfirmed assumptions, and unrelated historical visit details are never AI input for customer copy.
- Weight comparisons use only the same pet's actual measurements, rounded to 0.1kg. They must never be described as a breed average.
- Weight alone cannot produce `normal`, `overweight`, `underweight`, diet, or weight-loss instructions. Such wording is allowed only when the owner source explicitly includes a body-condition or weight-management assessment; otherwise the AI may state only the measured change and same-pet recent-record comparison.

#### Care report draft and publish actions

- PC and mobile use the same `PATCH /api/owner/care-reports` contract with `action: "save_draft" | "publish" | "publish_basic"`.
- `save_draft` accepts `reportText` plus `photoConsent`, persists `{ "reportText": string }` in `grooming_record_drafts`, clears owner confirmation, and keeps the customer result in `케어리포트 작성 중` state.
- `publish` accepts the same `reportText`, copies `{ "reportText": string }` to `grooming_records`, records `care_report_owner_confirmed_at`, and makes that exact body visible through the existing appointment-scoped customer result link.
- `publish_basic` makes the same result link complete without an AI call. It publishes one body composed only from verified appointment and grooming facts and may later be replaced by an owner-reviewed report without sending a second Alimtalk.
- `publish` requires the appointment's completed `grooming_records` row. The final report update and `grooming_record_drafts` cleanup execute in one database transaction; if the completed record is missing, the API returns a conflict and must not report a false publish success.
- `publish` does not send a second Alimtalk by itself. The customer continues to use the result link delivered with the grooming-completion notification.
- PC and mobile must both expose `임시저장` and `리포트 보내기` actions and allow an unfinished draft to be reopened from a completed appointment.
- Immediately after grooming completion, PC and mobile offer `리포트 보내기` and `기본 기록만`. The completion status and actual completed time are persisted before this choice; neither care-report authoring nor AI generation may delay the measured completion time.
- Drafts are server-backed and appointment-scoped, so work started on PC can be resumed on mobile and vice versa. Clients may keep a local recovery copy but must not treat it as the cross-device source of truth.

## Customer Grooming Result Link Contract

- Completion notifications issue a signed booking access token with `action: "result"` and the completed `appointmentId`.
- The result link opens `/m?t={token}` and must work without an app install, account, or login.
- Result tokens are appointment-scoped and expire after 365 days. They may display only the completed appointment, customer-shared/public before/after media linked to that appointment and pet, and the same pet's limited weight trend described below.
- `/api/customer-lookup` token responses include `access.action: "result"`, the matching grooming record, `resultMediaAssets` containing only `id`, `appointmentId`, `groomingRecordId`, and `mediaKind`, and `weightHistory` containing only `measuredAt` and `weightKg`.
- `weightHistory` is available only for a valid `action: "result"` token. It uses positive `grooming_records.pet_weight_snapshot` values for the same pet, ordered oldest to newest and limited to the latest 12 actual measurements. If no historical snapshot exists, one current `pets.weight` value may be returned with the completed result timestamp; the server must never synthesize multiple historical points. It must not expose another visit's appointment, service, memo, care report, price, or staff data.
- `/api/media/public-signed-urls` requires the same result token before returning signed URLs for `customer_shared` grooming media. Untokened public media lookup is restricted to `visibility = "public"`.

## Time Profitability Contract

`GET /api/owner/profitability?shopId={shopId}&range=30d|90d|365d` is the shared owner profitability source. Owner and manager accounts may access it; staff accounts may not access shop-wide staff revenue comparisons.

Canonical completed-work snapshot fields on `grooming_records`:

- `actual_duration_minutes`
- `expected_duration_minutes`
- `original_price`
- `discount_amount`
- `price_paid`
- `pet_breed_snapshot`
- `pet_weight_snapshot`
- `pricing_group_snapshot`
- `service_name_snapshot`
- `staff_id`

Rules:

- Actual duration comes from the completed appointment's actual timestamps. Imported legacy history may use a known external actual duration when no PetManager appointment exists.
- Expected duration comes from the completion snapshot, then the appointment window, then the detailed price-guide service duration.
- `shop_revenue_entries` remains the one revenue ledger. Profitability must not create a separate editable revenue total.
- Owner 매출 분석은 `shop_revenue_entries` 전체를 기간 기준으로 집계한다. `paid`, `partially_refunded`, `refunded`의 `net_amount`만 결제 매출에 포함하고, `unpaid`와 `expected`는 별도 합계로 반환한다. 일별·항목별 합계도 같은 결제 상태 기준을 사용한다.
- 매출 분석의 혜택 사용은 결제된 예약에 저장된 `discount_coupon_names`와 `discount_snapshot.appliedCoupons`만 집계한다. 쿠폰별 할인액이 저장되지 않은 과거 건은 임의 배분하지 않으며, 서비스 혜택은 할인액 대신 사용 횟수로 표시한다.
- `range=30d|90d|365d`는 각각 이번 달, 최근 3개월(이번 달 포함), 올해 누계이며, 비교 매출은 조회 시작일 직전의 동일 일수 구간 기준이다.
- Breed, weight, service name, expected duration, original price, discount, and final paid amount are historical snapshots and must not change when current pet/service settings change.
- Price-increase recommendations require at least three timed records for the same breed, rounded weight, and service segment.
- Records without actual time are excluded from hourly calculations and returned as a data-quality count. Clients must not invent actual time.
- `durationRecommendations` is a read-only array returned by the profitability API. Each item contains `key`, `shopId`, `serviceId`, `serviceName`, `roundedWeightKg`, `weightLabel`, `sampleCount`, and `observedAverageMinutes`.
- Each duration recommendation also returns `observedMedianMinutes` and `recommendedMinutes`. The arithmetic average is the reported actual average; the median is used for forward-looking estimates so one unusually long visit does not move every future booking window.
- A duration recommendation groups only by the authenticated shop, the durable current `services.id`, and whole-kilogram `pet_weight_snapshot`. It requires at least three unique completed appointments in the same group.
- `petDurationRecommendations` groups the same strict completed records by durable `pet_id` and `service_id`. It is used for an individual pet's next expected duration when at least three valid records exist.
- `durationSummary.shop` is the shop-wide actual-time average, median, robust recommendation, and sample count. `durationSummary.services` provides the same values per service. These are derived read-only analytics and never overwrite a configured service duration.
- Owner-created appointments may pass the resolved recommendation as `durationMinutes`; the server still validates the value and stores the resulting appointment window. With insufficient pet, weight, or service samples, the configured service duration remains the fallback.
- Each included row must have exactly one linked grooming record, a current matching service, `appointments.status = completed`, valid `actual_started_at` and `actual_completed_at`, and a persisted `actual_duration_minutes` equal to the rounded elapsed timestamp duration. Cancelled rows, missing or invalid actual timestamps, mismatched duration/service values, missing weight snapshots, unknown services, unlinked imports, and ambiguous duplicate appointment records are excluded.
- Duration recommendations never overwrite or persist the detailed price guide's owner-configured baseline duration. When a group has fewer than three eligible rows or recommendation loading fails, clients keep the configured duration and present no computed average as fact.

## External Data Import Contract

`POST /api/owner/data-import` accepts authenticated owner/manager multipart requests with `shopId`, `source`, `mode`, and `file`.

- `source`: `teepee` | `generic`
- `mode`: `preview` | `commit`
- accepted files: `.xlsx` | `.csv`
- maximum size: 10MB
- maximum parsed rows: 5,000

Rules:

- Preview performs no customer-data writes.
- Guardians merge by normalized phone number. Pets merge within one guardian by normalized pet name.
- Commit reparses the uploaded file server-side and does not trust client preview rows as write payloads.
- A `(shop_id, source, file_sha256)` batch is idempotent. A completed file cannot duplicate imported visits.
- Imported visits are standard `grooming_records` with `record_source = "external_import"`, `external_source`, and `external_record_key`; they feed the same customer history, revenue trigger, and profitability analysis as native records.
- Missing historical services may be created only as inactive history-link services. They must not appear in customer booking.
- Imported price rows become an inactive detailed-price-guide draft. They never overwrite or activate the current price guide automatically.
- `shop_data_import_batches` and `shop_data_import_rows` store fingerprints, counts, linked IDs, statuses, and error codes only. Raw workbook files and raw PII rows are not retained.
- `pet_consent_import_status` stores each imported pet's owner-selected consent transition state (`needs_consent` or `recognized`) independently of the consent feature toggle. It is not a signature artifact; new signatures remain in the booking preparation consent records.
- Consent repair (2026-10-21): feature-off imports default to `request` without forcing a consent modal. Feature-on imports default to “다음 예약할 때 동의서 받기”; explicit “기존에 받은 동의서 인정하기” applies only to the current active pet-scoped document versions shown in preview. Preview policy version is required for recognition; stale policy changes fail without granting recognition.
- `pet_consent_recognitions` is a service-only, RLS-protected assertion log with shop/guardian/pet, template ID/version, document snapshot, confirming owner ID, timestamp and optional import batch. Recognition never inserts a customer signature. Existing unscoped import markers alone do not establish acceptance; an owner must reconfirm the current document. Original assertions on active preparation records are preserved as `legacyRecognition` when review is required; signed history is never rewritten.
- Customer identity during import is normalized guardian name **and** phone, then pet name under that guardian. Shared phone numbers with different guardian names never merge customers or consent; ambiguous duplicate identities are blocked for review.
- `pm_customer_consent_state` and `pm_resolve_pet_consent` are the shared server/DB decision path. Current-version explicit recognition is valid even if `reconsentExisting=true`; that setting requires fresh consent for later versions. When false, only the same document or its explicit `previousTemplateId` replacement chain may supply earlier acceptance. Appointment-scoped documents require customer consent for every reservation and cannot be recognized by import or owner acknowledgment. Visit/grooming history never grants consent.
- Authenticated owner GET/POST `/api/owner/customer-consents` reuses the existing customer detail screen. Recognition POST requires the owner role, customer ownership, exact template/version, current policy version and explicit confirmation. Customer electronic signature and owner recognition remain distinct statuses.
- Online booking still requires pending documents before submission. Owner-created reservations persist with pending consent; `PreparationResponse.consentStatus` exposes pending/signed/recognized counts. The existing signed management link uses fragment `#t=` and allows the customer to sign. Owner reservation detail keeps “작성 링크 복사” when automatic delivery cannot reach the customer.
- Owner booking automation (2026-10-21): new customer registration never prompts; existing selected customers prompt only when the shared state has pending documents. The default is “고객에게 동의서 보내기”. Both owner booking POST routes accept optional `consentChoice: {decision: "send" | "recognize", policyVersion, documents: [{id, version}]}`. Omission means request, never waive. Explicit recognition requires an owner and exact current pet document versions; appointment forms still require customer signature.
- After booking persistence, both owner routes reuse the recognition RPC and existing `request_guidance`/`dispatchNotification` consent path. Explicit owner recognition is processed before the booking response; default automatic requests use the existing Next after callback. Preparation optimistic locking claims a single durable request before any delivery. Any existing consent request (including failed/uncertain) suppresses automatic retries; failed delivery leaves the booking and signature state unchanged. Feature OFF and valid existing consent create no request. Shop/customer opt-outs, live approved mapping/body/buttons/variables and credit checks remain mandatory. Development records mocked/blocked/failed outcomes and never contacts the provider.
- The two audit tables have RLS enabled and no `anon` or `authenticated` table privileges. PC/backend service-role code is the write authority.
- Mobile may consume completed imported customer/history data through existing shared APIs, but must not implement a separate importer or direct Supabase writes.

### Price guide photo import contract

- PC creates a crypto-random, PII-free `clientCorrelationId` before requesting a `price_guide_source` upload intent. The server deterministically binds that correlation to exactly one task media asset and object lifecycle; legacy mobile callers may omit the field during the compatibility window.
- `POST /api/owner/price-guide-photo-import` accepts authenticated owner/manager JSON requests with `shopId`, exactly one `mediaAssetId`, and its server-issued cleanup proof when the caller supports the correlation contract.
- Every source asset must belong to the current shop and use `media_kind = "price_guide_source"`, `visibility = "private"`, and `retention_policy = "archive"`.
- Before any provider extraction call, the server deletes the exact source object and variants, verifies object absence, hard-deletes `media_assets`/`media_variants`, and verifies metadata residue zero. The response exposes only one-way correlation/asset/object fingerprints, `hardPurged`, and zero residue counts; raw media IDs, object paths, cleanup proofs, photos, provider payloads, and credentials are not part of the cleanup receipt.
- AI extraction is a preview only. It must preserve visible rows and columns, leave unreadable values blank, flag uncertain cells, and never invent a price, duration, species, or breed group.
- Structured rate-card extraction keeps group headings, parenthetical breed examples, weight-band labels/notes, and service-column order separate. A group heading such as `소형견 (말티즈, 요크셔)` may be presented with a product display label, but the breed terms remain breeds and must never become service names.
- The detailed price guide is updated only after the owner compares the source photo with the extracted result and explicitly confirms it.
- PC is the current onboarding surface. Mobile may later reuse the same shared API contract, but must not introduce a separate photo-import schema or direct Supabase write.

## Staff Profile Contract

Database field:

- `staff_members.profile_message`

Frontend/API field:

- `profileMessage`

Name and message rules:

- Prefer `displayName` as the customer-visible staff name when present.
- Fall back to `name` when `displayName` is empty.
- If `profileMessage` is empty, show: `아이 성향에 맞춰 차분하게 미용해드려요.`
- Owner web, owner app, and staff app must all read staff profile data from `staff_members`.
- Keep the existing save flow for `displayName`, `profileImageUrl`, `profileImageUrls`, `profileImageAssetIds`, `titlePrefix`, `position`, and `chipColorIndex`.

PC/backend implementation notes:

- `/api/staff-members` exposes `profileMessage` from `staff_members.profile_message` with the fallback above.
- `/api/bootstrap` exposes the same staff profile fields and fallback.
- Staff read payloads may include `profileImageFallbackKey: "petmanager-default-profile"`. This is an output-only hint for the bundled non-gendered default image when the uploaded profile URL is missing or cannot be displayed; it is not a persisted preference and must not replace `profileImageUrl`, `profileImageUrls`, or `profileImageAssetIds`.
- Consumers must keep the stable staff `id`, try the current signed/normalized uploaded `profileImageUrl` first, and use the fallback key only when that image is absent or fails to load. The fallback must never expose a storage object path or imply a gender choice.
- Shared frontend helper: `src/lib/staff-display.ts`.

## Shop Identity Edit Contract

Customer-visible shop identity fields are shared across PC owner web, owner mobile web, and hybrid app surfaces.

Limited fields:

- `shops.name`
- `shops.address`
- `shops.phone`
- `shops.customer_page_settings.shop_name`
- `shops.customer_page_settings.address_detail`
- `shops.customer_page_settings.additional_contact`

Rules:

- `/api/settings` and `/api/owner/shops` enforce the same server-side monthly edit limit.
- `/api/customer-page-settings` also enforces the same limit for customer-visible shop name, address detail, and additional contact changes.
- A single successful save that changes one or more limited fields counts as one shop identity edit group.
- Each shop may create at most two identity edit groups per Korea calendar month.
- When the limit is exceeded, APIs return HTTP `429` with a Korean user-facing message directing the owner to 1:1 문의.
- Successful changes are recorded in `shop_identity_change_events`; multiple fields changed in the same save share `metadata.change_group_id`.
- `shop_identity_change_events` is backend-only: RLS is enabled and `anon`/`authenticated` have no direct table privileges.
- Mobile must not implement a separate local limit. It should surface the backend error message as-is.

## Owner Support Request Contract

Owner 1:1 support requests use the shared Supabase tables `owner_support_requests`, `owner_support_messages`, `owner_support_attachments`, and `owner_support_notifications`. Mobile must never write these tables directly.

Shared API:

- `GET /api/owner/support-requests?shopId={shopId}&limit=20` returns `{ requests }` in newest-first order.
- `POST /api/owner/support-requests` accepts `shopId`, `category`, `title`, `contact`, `ownerName`, `ownerPhone`, `ownerEmail`, `message`, and `context`.
- `PATCH /api/owner/support-requests` accepts `shopId` and `requestId`, then records that the owner opened the request/reply.

Authorization and access rules:

- Every request must include the current Supabase access token as `Authorization: Bearer {accessToken}`.
- The server validates that the token holder can access `shopId`; staff accounts are rejected and owner/manager accounts may access only their own shop scope.
- `context` is diagnostic-only. The server keeps only `currentPath`, `route`, `device`, `platform`, `appVersion`, `appBuild`, `osVersion`, and `browser`; arbitrary payload fields must not be treated as durable support data.

Response fields:

- Canonical PC fields remain camelCase: `id`, `category`, `title`, `message`, `status`, `answeredAt`, `ownerLastReadAt`, `createdAt`, `messages`, and `attachments`.
- Mobile compatibility aliases are included on each request: `answer`, `reply`, `admin_reply`, `answered_at`, `created_at`, `read_at`, and `owner_read_at`.
- `answer`, `reply`, and `admin_reply` contain the latest admin answer when present, otherwise an empty string. `read_at` and `owner_read_at` are the same owner-read timestamp.

Mobile connection:

- Production mobile API base URL is `https://www.petmanager.co.kr`; configure `NEXT_PUBLIC_API_BASE_URL=https://www.petmanager.co.kr` and call `${NEXT_PUBLIC_API_BASE_URL}/api/owner/support-requests`.
- The native mobile shell may load from `https://app.petmanager.co.kr/login`, but its authenticated API requests must still use the canonical `www` origin above.
- Local mobile development may use `http://127.0.0.1:3000` when the PC/backend server is running locally.
- CORS accepts bearer-token requests from `http://localhost:3100`, `http://127.0.0.1:3100`, the existing `8086` development origins, and `capacitor://localhost`. Same-origin production web requests do not require CORS.

## Media Contract

- Owner/staff/customer media should be represented by `media_assets` and variants by `media_variants`.
- Storage object paths must belong to the `petmanager-media` bucket.
- API responses should prefer media asset IDs for durable references and signed URLs for display/use.
- Staff profile image arrays use `staff_members.profile_image_urls` and `staff_members.profile_image_asset_ids`, with `profileImageUrl` as the first visible image/fallback compatibility field.
- Authenticated owner/staff full bootstrap may include `petDisplayPhotos[]` with only `petId`, `url`, `source`, and `latestCompletedAt`. `source` is `latest_grooming_after`, `pet_profile`, or `fallback`.
- `latest_grooming_after` is selected from the single newest `grooming_records` row for the same shop and pet, ordered by `groomed_at desc` with record ID as the stable tie-break. Only a ready `grooming_after` asset linked to that exact record may be signed. If that newest record has no usable after photo, clients must use the current profile/fallback and must not search an older grooming record.
- Public bootstrap must not expose this projection. Staff bootstrap filters it to pets assigned to that staff member. Raw media IDs, object paths, buckets, cleanup proofs, and private-storage metadata are never projection fields.

## Notification And Alimtalk Contract

- Visit reminder automation uses `/api/notifications/visit-reminders`.
- Shop Alimtalk credits are accounted through `shop_alimtalk_credit_summaries` and related ledger data.
- Sends must be blocked when the shop has no remaining credits.
- Mobile should not introduce a separate Alimtalk balance model.

### Revisit Reminder Default

- `shops.notification_settings.revisit_reminder_default_days` is the shop-level default interval for revisit reminders.
- The value is an integer from `1` to `365`; legacy or missing values normalize to `45`.
- PC settings own this default. A new grooming completion draft initializes `next_recommended_visit_date` from the completion date plus this interval only when `revisit_enabled` is on.
- A saved per-grooming `next_recommended_visit_date` remains the source of truth for that visit. Owners may set it to `null` (`알림 안 함`) or override it with `날짜 지정`.
- Mobile must read the same shop notification setting and must not introduce a separate local default.


### Guardian Personal Alimtalk Settings

Customer-level Alimtalk preferences are stored in `guardians.notification_settings` and must be shared by PC, mobile web, and hybrid app.

Canonical customer-level keys:

- `enabled`: master on/off for customer-facing Alimtalk sends.
- `booking_confirmed_enabled`: reservation confirmation.
- `booking_cancelled_enabled`: reservation cancellation.
- `booking_rescheduled_enabled`: reservation change confirmation.
- `appointment_reminder_10m_enabled`: all visit reminder variants. This single key controls direct/soon reminder, same-day reminder, and day-before reminder.
- `grooming_started_enabled`: grooming start.
- `grooming_almost_done_enabled`: pickup ready.
- `grooming_completed_enabled`: grooming complete.

Visit reminder notification types must share the same customer-level key:

- `appointment_reminder_10m`: direct/soon visit reminder.
- `visit_reminder_notice`: same-day visit reminder.
- `visit_schedule_notice`: day-before visit reminder.

Do not expose separate customer-level toggles for direct/today/tomorrow visit reminders unless the PC/backend contract is changed first. Mobile may label this group as `직전·오늘·내일 안내` or `방문 안내`, but it must save to `appointment_reminder_10m_enabled`.

`booking_rejected_enabled` is not a canonical customer-level key. Booking rejection remains a shop-level/legacy flow and must not be exposed as a separate guardian personal preference unless this contract is changed first.

PC/admin may own shop-level Alimtalk settings. Mobile customer detail may edit only customer-level preferences and must PATCH the same `guardians.notification_settings` object used by PC.

### Shop Alimtalk Templates

- `GET/PATCH /api/owner/alimtalk-approval-notices` reuses the owner header bell. Approval news has a one-line registry-based title and a deep link to `screen=bookingPolicy&policyTab=alimtalk&templateAlias=...&templateCode=...`. The target is only previewed; only the existing explicit selection PUT changes delivery.
- Approval detection reuses the authenticated visible/focus/30-second catalog polling path, not a new job/webhook. Explicit alias metadata comes from platform registry rows and this shop's submitted requests, never provider names. Foreign-shop request codes, drafts, non-APR/unusable, shop-submission snapshot drift and invalid mandatory/variable contracts are excluded. For an explicitly registered platform code, a newly approved body/button revision may produce an alert without rewriting the old active mapping or selected snapshot; runtime delivery still requires an exact live approved match and explicit apply. Unclassified provider codes remain selectable under existing compatibility rules but do not receive a guessed event-type alert.
- `shop_alimtalk_approval_sync` stores a per-shop versioned observation baseline. First successful sync suppresses historical approval spam. Subsequent new approved code/content revisions create durable `shop_alimtalk_approval_notices`, unique by shop/alias/code/fingerprint. Names alone do not form a new approval. CAS prevents stale concurrent observations overwriting newer ones; stopped/deleted/unverifiable revisions are not returned as actionable notices.
- Notice `read_by` is updated atomically through a service-role-only RPC after authenticated shop access. Reading persists per user and never changes template selections, legacy current markers, reservations or message status. Direct anonymous/authenticated table and RPC privileges are revoked and RLS is enabled. Existing active legacy request connections remain supported, but newly approved requests are no longer auto-activated.

- Owners choose an approved compatible template under 예약 정책 → 알림톡 문구 through `GET/PUT /api/owner/alimtalk-template-selection`. Owner/manager access is resolved server-side for the requested shop; staff/cross-shop writes are denied. Provider codes are opaque selection values, not owner-entered codes, and no notification type is inferred from names.
- `shop_alimtalk_template_selections` has one `(shop_id, template_alias)` row with the selected provider code/body/buttons/bindings, actor and monotonically increasing `version`. `set_shop_alimtalk_template_selection` is service-role-only, uses an advisory lock plus expected-version CAS, and saves selection and audit event in one transaction. Direct anon/authenticated table/RPC access is denied with RLS enabled. Existing requests and platform defaults are preserved.
- Explicit owner selection takes precedence over the shop's approved review request and the platform default in dispatch, button defaults and previews. An invalid/stopped/drifted explicit selection blocks delivery rather than falling back or adopting a newly approved request. Catalog choices exclude other shops' private request codes and must pass approval, alias-specific body/button association and canonical variable validation. Known platform bindings for the same alias/code are reused server-side; owners do not manually map variables. Refresh retrieves newly approved compatible templates; selection is explicit, not automatic newest-by-name.
- Owner selection reads the live shared SSODAA catalog and offers only approved, usable entries. A provider template must either be explicitly associated with the alias through this shop's own submitted request or the platform alias mapping, or match the alias's canonical body and button contract. Unassociated templates that merely share broadly allowed variables are excluded. A provider code with no prior ownership row is claimed as `platform` only inside the owner's explicit, version-checked selection transaction; reserved `PM…` codes, retired codes, and codes already claimed by a shop remain private. The selected alias/code stays shop-scoped; no provider name or code is used to infer the alias.
- Migration `20261025082704_shop_alimtalk_template_selections.sql` follows `20261025082702_atomic_alimtalk_template_mapping.sql`. It does not rewrite existing selections or reservations and does not activate jobs or send notifications.

- The platform default mapping is the single active `ssodaa` row in `platform_alimtalk_templates` for each stable notification alias. Provider names/codes never determine the alias. Missing/unverifiable DB mappings fail closed; relay/environment codes are not fallback delivery connections. Changing approval in Ssodaa alone does not replace a platform mapping.
- A platform mapping is sendable only when the provider inspection is approved and its service status is ready or active. Stopped, rejected, or unresolved templates must stay out of the active mapping.
- Supported platform aliases include booking consent, confirmation and cancellation; direct, same-day and day-before visit reminders; grooming start, pickup and completion variants; revisit and birthday notifications. The migration `20261009113956_extend_platform_alimtalk_template_aliases.sql` keeps these aliases and their config keys within the database constraints.
- Owner-authored templates are stored per shop in `shop_alimtalk_template_requests`; clients access them only through owner-authenticated APIs, while the table is service-role only.
- A saved draft is never used for sending. Owner submission registers the template with Ssodaa and requests review through the server relay. The API marks it requested only after the relay confirms both registration and review submission; ambiguous outcomes stay `unknown` and cannot be blindly resubmitted.
- Only an explicitly approved and usable Ssodaa template whose body and buttons match the submitted shop snapshot may override the platform template. Pending/rejected replacements leave the current shop connection (or platform connection when none exists) unchanged. `is_current` and a partial unique index identify one current request per shop/alias. `activate_shop_alimtalk_template` locks that key, compares the expected current ID and submitted snapshot, then atomically changes the marker and records an audit event. Old request rows are preserved.
- Provider status is refreshed from the Ssodaa template catalog. An unknown submission result must not be retried automatically because Ssodaa may already have accepted the request.
- `variable_bindings` maps provider variable names to canonical notification data keys; matching names need no explicit binding. Body and button variables are discovered from the approved detail, unknown/unbound variables are rejected before mapping, and unavailable or unresolved runtime values block delivery. Deposit/consent mandatory text/button contracts and canonical semantics remain unchanged. Their provider codes are mutable metadata too: an explicitly selected, approved replacement code is allowed only when the mandatory contract still matches; an old-version body is not made valid by renaming its code.
- `replace_platform_alimtalk_template` is a service-role-only invoker RPC. The admin API validates the selected alias, fresh provider approval/usability, exact mandatory contract and variable bindings, then sends `expectedCurrentId`/`expectedUpdatedAt` for CAS. Previous deactivation, new snapshot/bindings and audit insertion share one transaction; conflicts/failures preserve the old connection.
- Migration `20261025082702_atomic_alimtalk_template_mapping.sql` is a forward schema change only: existing mappings/history are not deleted or bulk-reassigned, and `is_current` starts false. Existing marked connections are preserved, but approval alone no longer adopts a different request: owners must explicitly choose it. Apply the migration before enabling this code; missing columns/RPCs deliberately fail closed. The owner-selection follow-up applied its reviewed dependencies to hosted development only; no production deployment/send is implied.

### Guardian Customer Classification

Customer classification is shop-scoped metadata on `guardians`; it is never an Auth, login, or owner/staff permission role.

- `customer_grade_override` is nullable. `null` means `자동`, so clients keep the canonical per-shop calculation: `주의` at two or more no-shows, `단골` at five or more appointments, otherwise `일반`.
- Non-null grade overrides are `normal` (`일반`), `loyal` (`단골`), and `attention` (`주의`). Saving `자동` must persist `null` so a user can return to the calculation later.
- `customer_member_type` is `guardian` (`보호자`), `proxy` (`대리인`), or `guest` (`비회원`) and defaults to `guardian`.
- PC customer management may create or PATCH these two fields through the authenticated, shop-scoped guardians API. Mobile and customer booking surfaces must not infer or change Auth roles from either field.

## Customer Discount Coupon Contract

Customer-facing discount coupons are stored in `shops.customer_page_settings.discount_coupons`.

Rules:

- `audience: "first_visit"` coupons are for customers without previous appointment history in the shop.
- `audience: "revisit"` coupons are for customers with previous appointment history in the shop.
- First-visit and revisit coupons must never be returned as applied benefits for the same identified customer.
- Before the customer is identified, entry surfaces may advertise both active first-visit and revisit promotions as conditional shop offers.
- `owner_label` is the `혜택명`. It is the customer-facing title. Customer entry, booking, PC, and mobile clients must display it verbatim (falling back to `name` only when empty) and must not replace it with generated copy based on `audience`.
- `audience` is the `혜택 대상`. Its only canonical values are `all` (`전체 고객`), `first_visit` (`첫 방문 고객`), and `revisit` (`재방문 고객`). It is not customer-facing display copy.
- Legacy `audience: "custom"` values must normalize to `all`; clients must not create new `custom` audience values.
- After customer lookup, clients should use the backend `visitType` value and show only matching visit-specific coupons plus general coupons.
- `/api/customer-lookup` may return `visitType: "first_visit" | "revisit"` for lookup responses.

Coupon benefit fields:

- `discount_type: "fixed" | "percent" | "service"`
- `discount_value`: monetary amount or percentage; `0` for `service`
- `service_benefit_name`: required when `discount_type` is `service` (for example, `발바닥 보습`)
- A `service` benefit does not reduce `finalAmount`. It is included in `eligibleCoupons`, `appliedCoupons`, and the appointment discount snapshot with `serviceBenefitName`.
- Eligible `service` benefits apply alongside the server-selected monetary discount combination.

Server authority rules:

- Visit type is resolved at guardian level inside one shop. A non-cancelled, non-rejected, non-noshow appointment for any pet owned by the guardian makes the customer a `revisit` customer.
- PC and mobile must not infer visit type from local storage, the currently selected pet, or locally cached appointments.
- `POST /api/customer-benefits/quote` is the shared customer benefit quote source. Input fields are `shopId`, `guardianName`, `phone`, `serviceId`, `customerServiceOptionId`, `breed`, `weightKg`, and `appointmentDate`.
- Quote responses include `visitType`, `customerRecognized`, `customerServiceOptionId`, `originalAmount`, `discountAmount`, `finalAmount`, `eligibleCoupons`, and `appliedCoupons`.
- The backend filters coupons by enabled/visible state, appointment date, guardian visit type, selected service scope, and per-customer usage before calculating a quote.
- `first_visit` and `revisit` coupons are mutually exclusive and can never appear together in `eligibleCoupons` or `appliedCoupons`.
- `exclusive` coupons apply alone. All eligible `stackable` coupons may combine. The backend automatically chooses the valid option with the largest discount and caps the total discount at the original service amount.
- Clients display the backend quote and must not submit a self-calculated discount amount.
- `POST /api/customer-bookings` recalculates or verifies the quote before creating the appointment. Payment completion also verifies the paid amount against the server quote.

Appointment discount snapshot fields:

- `appointments.customer_visit_type`
- `appointments.discount_coupon_ids`
- `appointments.discount_coupon_names`
- `appointments.original_service_price`
- `appointments.discount_amount`
- `appointments.final_service_price`
- `appointments.discount_snapshot`

These fields are immutable booking-time snapshots for shared PC/mobile display. Mobile must consume them from the appointment/bootstrap response and must not overwrite them directly.

## Pet Pricing Group Contract

Database field:

- `pets.pricing_group`

Frontend/API field:

- `pricingGroup` in pet create/update payloads
- `pricing_group` in bootstrap and persisted pet records

Rules:

- `pets.breed` is the customer-entered breed and must not be overwritten when an owner selects a price group.
- `pets.pricing_group` is owner-confirmed operational data used to select the correct detailed price guide group for price calculation.
- Owner web may edit weight, birthday, bite level, and pricing group after checking the pet in person.
- PC and mobile must show the same stored pricing group and must not infer or overwrite it from a breed string.
- Pet age is derived from `pets.birthday` and `pets.birthday_precision` when year/month are known. `birthday_precision` is `day` for an exact date and `month` when only year and month are known; a month-only value uses the first day as a storage anchor and must not be treated as an exact birthday.
- When only age is known, `pets.age` stores the reported years and `pets.age_reference_year` stores the Korean calendar year when that age was entered. Displays add elapsed calendar years; owner edits set the reference year on the server. Date-based input clears the age snapshot fields.
- Pet create/update payloads use `birthdayPrecision` and `age`; age-only updates leave `birthday` null. Date-specific birthday notifications must require `birthday_precision = 'day'`.

## Change Rule

When PC/backend changes any contract in this document:

1. Add or update the Supabase migration first when schema changes are required.
2. Update the PC/shared API implementation in `D:\petmanager`.
3. Update this document in `D:\petmanager-shared\docs\data-contracts.md`.
4. Coordinate the matching mobile change in `D:\petmanager-app`.

## Appointment Visit Weight Contract

- `GET /api/owner/appointment-visit-weight?shopId=...&appointmentId=...` returns `current` only when that exact appointment has an explicit server-recorded measurement. `recent` is the latest earlier explicit measurement for the same shop and pet and is reference-only.
- `PUT /api/owner/appointment-visit-weight` accepts `shopId`, `appointmentId`, `weightKg`, and a UUID `idempotencyKey`. The server derives the pet, measurement time, and authenticated actor after tenant and staff-assignment checks.
- `appointment_visit_weight_measurements` is append-only request history. Raw idempotency keys are never stored; the unique key is `(shop_id, appointment_id, sha256(idempotencyKey))`.
- Pet profile `pets.weight`, fixtures, care drafts, and earlier grooming records must never be labeled as today's weight. On completion, the latest explicit current-appointment measurement is copied to `grooming_records.pet_weight_snapshot`; otherwise the snapshot remains null unless that same appointment already has a canonical snapshot.
- PC and mobile must use this API and the same `AppointmentVisitWeightResponse` field names. Saving a weight is explicit and independent from starting or completing an appointment, and it never sends a customer notification.

## Owner Account Deletion Contract

- `POST /api/owner/account-deletion` is a server-only PC/backend contract. It requires a bearer session, the current password, explicit confirmation, and a UUID idempotency key; it never accepts an owner or shop identifier from the client.
- The service-role-only deletion RPCs persist only a SHA-256 idempotency-key hash and temporary backend request state. Raw passwords, access tokens, login identifiers, IP addresses, and row JSON are forbidden in deletion request and ledger data.
- Successful terminal deletion revokes all sessions, removes non-retained personal data and media, then soft-deletes the Supabase Auth user. A success response is forbidden before the terminal Auth call succeeds.
- A `trialing` or `trial_will_end` subscription is eligible for deletion only when it has explicit trial dates, `payment_method_exists = false`, `last_payment_status = none`, and no billing key/issue, scheduled charge, payment timestamp/id, failed-payment timestamp, or paid-period dates. Any unknown billing evidence remains blocked; payment-ledger and billing-event retention checks still run.
- An active payment/refund/dispute state must block deletion. A historical payment or dispute record without an approved legal basis and retention end date also blocks deletion; clients must show a neutral recovery message and must not delete around that block.
- `data_deletion_audit` is a redacted backend event ledger. It must not store pre-delete JSON, raw identifiers, or actor identifiers.

## Owner Data Export Contract

- `GET /api/owner/data-export?shopId=...` requires a current bearer session and an explicit `shopId`; only the owner role for that exact shop may export data. Staff and manager memberships must fail closed.
- The response is a private, no-store JSON attachment with a versioned envelope and allowlisted shop, guardian, pet, service, appointment, grooming-record, and notification fields. It must never select `*` or expose service-role credentials, authentication secrets, payment credentials, provider tokens, or internal audit rows.
- Media binary objects are excluded from the first export contract. Media requests use the provider-aware media lifecycle and deletion process; adding media metadata or signed URLs requires a separate contract review.
- The endpoint must not persist an export file, log bearer tokens or raw export payloads, or accept a client-supplied owner/user identifier. Tenant scope is derived from the authenticated user’s current shop access.
- The endpoint applies a bounded per-owner rate limit and returns `429` with `Retry-After` before running the export queries when the limit is exceeded. The in-process limiter stores only a hash of the owner user id; a production-wide limiter should be added when the hosting account provides a shared rate-limit primitive.

## Signup Price Guide Security Meter Contract

Price-guide image analysis uses two separate persistence classes.

- `signup_price_guide_analysis_requests` is purgeable request state. Original image bytes, sanitized buffers, provider raw responses, encrypted result cache, file hashes, and IP/session/device binding hashes must be cleared on confirmation, cancellation, retake, manual fallback, abandonment, failure, timeout, or retention expiry.
- `signup_price_guide_security_meter_buckets` is a non-identifying abuse and cost ledger. It stores only period-scoped HMAC bucket identifiers, aggregate request counts, reserved provider cost, actual provider cost, failure counts, period boundaries, and expiry timestamps.
- Meter bucket identifiers are derived server-side with `SIGNUP_PRICE_GUIDE_METERING_SECRET`, a UTC period label, and a monthly rotation key. Raw IP, session, device, static binding hash, file hash, token JTI, image content, AI response, and customer data are forbidden in the meter table.
- Analysis purge must never delete or decrement IP/session/device request counts or actual provider cost. An unconsumed cost reservation may be released; a provider failure/timeout is conservatively charged at the reserved estimate.
- Canonical limits are 10 accepted requests per IP 10-minute bucket, 6 per signup session UTC day, 8 per device UTC day, and the configured provider UTC-day cost cap. These limits survive token replacement and analysis purge.
- Meter TTLs are period end plus 1 hour for IP/session/device/circuit buckets and UTC day end plus 35 days for provider cost audit. Cleanup deletes only expired meter rows.
- Only service-role RPCs may access either table. Both tables require RLS enabled and no `public`, `anon`, or `authenticated` table/function privileges.
- Rollback is fail-closed: it blocks while analysis is processing, purges analysis artifacts, removes v2 RPCs and meter state, and does not restore the purge-bypassable v1 claim path.

## Owner Signup Phone Trial Contract

- Owner email remains the unique account/login identifier. A normalized owner mobile phone number may belong to multiple owner accounts.
- The server canonicalizes Korean mobile numbers by removing punctuation and whitespace and converting `+82 10...`/`82 10...` to `010...` before persistence and trial evaluation.
- The 14-day owner trial is granted at most once for each normalized phone number. Existing owner profiles are treated as prior claims without changing or revoking any existing subscription or trial history.
- A later account using the same normalized phone is provisioned normally with its own auth user, shop, owner profile, membership, defaults, and subscription, but its subscription starts in `expired` state with `trial_started_at = trial_ends_at` (zero trial days).
- Trial claiming, identity-verification consumption, auth-user insertion, and owner shop/profile/membership/default/subscription provisioning are one PostgreSQL transaction. Any failure rolls back the complete signup and leaves the verification reusable until a successful retry.
- `owner_trial_phone_claims` is backend-only entitlement state. RLS is enabled and `public`, `anon`, and `authenticated` have no table access. Clients must not decide trial eligibility locally.
- CI/DI hashes remain searchable identity attributes but are not unique account constraints; email uniqueness remains enforced.



## Reservation Operating Defaults Contract

예약 운영 기준은 매장별 입력 항목이 아니라 펫매니저의 제품 공통 기본값입니다.

- 고객 예약은 승인 대기 없이 즉시 `confirmed`로 확정됩니다.
- 고객에게는 오늘부터 60일 이내의 예약 가능 날짜만 노출합니다.
- 예약 가능 시간은 15분 단위로 계산하고 기준 오프셋은 0분입니다.
- 화면 문구 `예약 가능 시간`의 시작·끝 값은 모두 예약 시작 시각의 포함 경계입니다.
- 예약 종료는 영업 마감과 정확히 같을 때 허용하며, `reservation_policy_settings.booking_close_grace_minutes`의 0/15/30/60분만큼만 마감 뒤로 연장할 수 있습니다. 기존 매장은 0분이고 15분 표시는 권장일 뿐 자동 적용하지 않습니다.
- 담당자 근무 종료가 영업 마감과 정확히 같을 때만 마감 여유를 함께 적용합니다. 조기 퇴근·휴무 담당자에게는 연장하지 않습니다.
- 같은 담당자에게 같은 시간대의 활성 예약은 1건만 허용합니다.
- 예약 생성과 일정 수정은 `staff_id`, `status`, `start_at`, `end_at`, 고객 요청 `memo`, 내부 담당자 `staff_memo`를 정본 `appointments` 행의 단일 `INSERT` 또는 `UPDATE`에 함께 저장합니다. 예약을 미지정 상태로 먼저 만든 뒤 담당자를 붙이는 다단계 쓰기는 허용하지 않습니다.
- 화면의 가능 시간 계산은 안내용 사전 검사입니다. 최종 겹침 보장은 `appointments_prevent_staff_overlap` trigger가 `public.prevent_overlapping_staff_appointments()`의 매장·담당자별 트랜잭션 직렬화를 호출해 수행하며, 생성과 수정에 동일하게 적용합니다.
- 겹침 guard 함수는 `SECURITY INVOKER`를 유지합니다. `public`, `anon`, `authenticated`에는 직접 `EXECUTE`를 노출하지 않고 서버 `service_role`만 명시적으로 허용합니다.
- AI 예약 시간 최적화는 항상 적용하며 매장별 ON/OFF 설정을 제공하지 않습니다.
- 고객 변경·취소는 알림톡의 보안 예약관리 링크에서만 가능하며 예약 시작 2시간 전까지 허용합니다.
- `approval_mode`, 과거 취소 정책 키, AI 최적화 설정 키는 구버전 호환 필드일 뿐 제품 동작을 바꾸지 않습니다.
- 재방문 알림 기본 45일은 예약 운영 기준과 분리된 알림 설정입니다.

## Owner Initial Setup Operations Gate

- The canonical readiness source is `initialSetupReadiness` derived from persisted bootstrap data for the same `shop.id`; a missing value, shop mismatch, readiness load error, or any incomplete step fails closed.
- Completion requires at least one valid enabled business-hours range, at least one persisted active staff member with saved work days and valid start/end times, and at least one active canonical detailed-price-guide option with a valid price and confirmed duration. Route visits, query strings, and browser storage are never completion evidence.
- Until readiness is complete, owner operations writes and customer booking availability/intake are blocked with `매장 준비를 먼저 완료해 주세요`. Initial setup writes for operating hours, staff, services/price guide, and customer service source overrides remain available, as do support, account, legal, logout, and account-deletion paths.
- While incomplete, `PATCH /api/settings` accepts only `shopId`, `businessHours`, `bookingAvailableStartTime`, `bookingAvailableEndTime`, `regularClosedDays`, `regularClosedCycle`, `regularClosedAnchorDate`, and `temporaryClosedDates`. It updates only those shop columns; notification, identity, reservation-policy, and other operational fields are rejected before any mutation. Completed shops retain the existing full settings contract.
- Blocked operations include appointment creation/change, owner schedule creation, public availability, customer booking creation/change/rebooking, payment completion before provider lookup, customer/pet records, staff schedule overrides, care/grooming writes, visit weight, staff notes, notifications, and data import.
- Owner push-token registration/deactivation and notification media attachment/delivery-result writes are notification operations and use the same server-side gate before mock or database work.
- Incomplete shops may create or complete media uploads and variants only for `staff_profile`, `price_guide_source`, and `feedback_screenshot`. Other media kinds are operational and return the canonical 409 before storage or metadata mutation; completion and variant routes resolve the stored asset kind authoritatively before allowing the setup-safe exception. Completed shops keep the existing media behavior.
- Public entry, booking, and shop-info pages show only the unavailable state while incomplete. A valid existing booking-management link may still read its reservation, but cancellation, change, and rebooking stay blocked.
- Completing setup never deletes or overwrites existing operational data. The gate lifts from the next authoritative bootstrap read, and completed shops retain the existing operation behavior.
## Public owner account deletion

- Canonical public path: `/account-deletion`.
- Canonical production URL: `https://www.petmanager.co.kr/account-deletion`.
- Mobile settings and public legal surfaces must link to that URL; they must not copy the deletion form or deletion logic.
- An unauthenticated visitor is sent to `/login?next=%2Faccount-deletion`. The login return-path allowlist accepts the exact deletion path and existing `/owner` routes only.
- The authenticated page calls the existing `POST /api/owner/account-deletion` contract with a bearer session, `currentPassword`, `confirmation: true`, and one UUID idempotency key per logical request.
- No email-only deletion request or account-existence lookup is exposed. The server remains authoritative for password reauthentication, billing/retention fail-closed checks, tenant-owned purge, global sign-out, and terminal Auth deletion.


## Owner booking-detail consent actions — 2026-10-25

- Owner preparation summaries include other-date `availableDeposits` from the existing shop/guardian-scoped `pm_deposit_available` RPC in parallel. Only positive usable balances render the carry disclosure; a paid legacy preparation does not show an extra carry action. Payment calculations and audit records are unchanged; long history remains detail-only.
- Owner-only `consentStatus.policyVersion`, `pendingDocuments` (id/version/title/scope), and `deliveryBlockReason` describe the current policy and pending documents. No owner signing action is introduced. Global Alimtalk OFF and guardian consent opt-out disable the explicit send action; delivery still passes the existing approved-template/credit/recipient/dedup checks.
- `POST /api/owner/customer-consents` accepts either the existing single `templateId`/`templateVersion` or `documents: [{id, version}]`, never both. `confirmedExistingConsent: true` is required. Only the owner may recognize existing pet-level consent through the existing transactional RPC; per-booking forms cannot be recognized. Recognition remains distinct from `signed` and preserves its actor/time and original signatures.
- Explicit consent requests reuse `request_guidance`, the preparation version CAS, and common dispatch. No send occurs until the owner confirms. Every attempt is retained. Only blocked or demonstrably pre-send failed requests may be retried; `sending`, `queued`, `sent`, and ambiguous failures block another request. Optional request `retrySafe` records definite non-delivery; uncertain dispatch exceptions remain `sending` for manual delivery-history review, never automatically retried.

## Mobile signup consent and shared dev v6 — 2026-09-18

- The mobile signup request sends termsVersion=2026-09-14 and marketingConsentVersion=2026-09-14-v1. The consent sheet renders the corresponding documents; prior-version session receipts are not accepted. Marketing consent remains optional.
- Shared signup uses complete_owner_signup_v6, wrapping existing v5/v4 provisioning in the same transaction with consent audit and optional first-signup benefit. Base eligible trial is 14 days; valid marketing opt-in adds 30 days (44 total); previously claimed identities receive no new base trial. Clients never supply entitlement decisions.
- Canonical signup-only migration: D:/petmanager/supabase/migrations/20260918025422_signup_v6_consent_prerequisites.sql. Applied only to petmanager-dev on 2026-09-18; production unmodified. Apply this exact migration independently, not the earlier broad pending billing draft.
- Consent event/grant tables are append-only and server-only with RLS. Replaying an existing consent event returns that event without restoring a subsequently withdrawn current consent state.
- The subscription snapshot CHECK accepts existing 2026-08-v1 and new 2026-09-v1 at 29000 KRW, with NULL rejected. No historical subscriptions, payment rows, billing triggers, or subscription primary keys are changed by this migration.
- Local PC and mobile target the same dev DB and share the existing auth-flow signature secret. A separate dev-only v1 trial HMAC secret was initialized after confirming zero existing alias/claim rows. This does not prove historical owner trial backfill.
- Verified: request-schema compatibility, dev v6 metadata/permissions/RLS, invalid-proof rejection through both local servers. Real KCP-to-account-completion E2E remains unverified.

## Mobile first-time initial setup (2026-09-18 local implementation)

- Signup `entry=initial_setup` opens hours immediately, then staff and service/pricing in order (no welcome or start-button screen) even when provisioning defaults already satisfy readiness. UI step progress is not an entitlement or readiness source.
- Mobile `PATCH /api/owner/initial-setup` accepts `{step: hours|staff, payload}` and forwards the required bearer through the canonical allowlisted transport. Hours targets canonical `PATCH /api/owner/initial-setup/hours`; staff targets the existing `/api/staff-members` contract.
- The canonical hours endpoint uses the existing strict `initialSetupShopSettingsSchema`, `requireOwnerShop`, `assertOwnerOrManager`, and `updateInitialSetupShopSettings`. Its write is restricted to business hours, booking time bounds, recurring closures and temporary closure dates. It never invokes full-settings policy normalization.
- Separate booking-window inputs are removed; initial setup derives the canonical booking bounds from earliest enabled opening and latest enabled closing. Regular closures have weekly, biweekly, monthly_1_3 and monthly_2_4 selectors, weekday selections and a required valid biweekly anchor. Nonweekly selected days must remain enabled for open weeks. Monthly cycles use weekday occurrence numbers, with the fifth occurrence open. The narrow endpoint preserves latest temporary closure dates and merges only cycle/anchor into existing raw reservation policy JSON, synchronizing top-level columns in the same updated_at-guarded write. Concurrent changes reject the write. Staff IDs, profiles and existing rows are preserved; only unsaved new rows can be cancelled.
- Each saved step is followed by authenticated canonical bootstrap readback. Completion requires owner/shop validation and consistent canonical readiness for all three steps. Completion then removes the entry marker and reloads the ordinary owner access/subscription gate.
- Session storage contains only an owner/shop-scoped step hint, never auth secrets or a fabricated completion flag. The hours step has an explicit temporary-save action: only business hours, derived booking bounds, recurring cycle/anchor and closed-day selections are stored under an owner/shop-scoped localStorage key for 24 hours. Partial values restore after reload; malformed/expired drafts are ignored, and confirmed server saving clears the hours draft. This draft never marks readiness complete. Other unsaved form values remain memory-only.
- Local implementation only: this contract entry does not assert deployment, actual signup-to-setup E2E, production DB changes, or device verification.

### Initial setup holiday calendar and additional recurring closures

- UI labels recurring closures as additional holidays: None (canonical weekly with empty regular_closed_days), biweekly, monthly_1_3, monthly_2_4. Existing weekly regular_closed_days are folded into disabled business-hour weekdays on initialization. Permanent weekly closures are controlled only through business-hour weekday toggles.
- Narrow hours endpoint additionally accepts optional temporaryClosedDateChanges={add:string[],remove:string[]}. Only this named field is extracted before the strict legacy hours schema. Both arrays contain unique, disjoint, real YYYY-MM-DD dates (max730 each).
- Date delta is merged onto the latest canonical temporary_closed_dates in both real and mock paths, taking precedence over preserveTemporaryClosedDates. Missing delta preserves current dates. The merged dates and hours/policy fields use the same updated_at guarded write; failed concurrency checks do not advance the wizard.
- Calendar selection stays local until explicit save. Temporary hours drafts include selected dates and their original baseline. Restore applies only the user's added/removed dates onto fresh bootstrap dates, preserving other writers' additions/deletions. Older drafts lacking a baseline cannot delete current server dates.
- Initial setup hides only the scrollbar chrome; native scrolling remains available. Recurring weekday controls use seven equal columns, 16/24 medium control typography; helper copy uses13/20 and labels14/20 medium.
- Verification: browser calendar multi-select/deselect and 390/1024/1440 layout, local tests and source review. No real DB holiday changes or deployment performed by this task.

### Unified weekday choice in initial setup

- The latest initial-setup UI has one weekday checkbox group. Unchecked days are weekly closed days when the selector is None; under monthly_1_3/monthly_2_4 they are recurring closure weekdays only for those occurrences. On serialization, monthly business_hours keeps all weekday entries enabled (with validated opening/closing times) and regular_closed_days carries the unchecked day set, so other weeks remain open. None preserves disabled business-hour days. Cycle switching does not change the checkbox selection.
- Canonical recurring closed days are folded into unchecked UI weekdays on load; temporary drafts retain this same UI meaning. Monthly unchecked-day time fields remain editable because they are needed for the open weeks. Booking bounds use the serialized business hours.
- Biweekly selection, separate recurring weekday controls, anchor input, and holiday explanatory paragraphs are removed from this initial-setup UI. Existing backend biweekly support is unchanged; legacy biweekly configuration is presented as None in this editor and only changes on explicit user save. Specific-date calendar and draft persistence remain.
- Verified local unit checks, mobile typecheck/lint, and designated Chromy window at390/1024/1440. No actual canonical server mutation or deployment executed for this UI change.

## Caller ID foundation (2026-09-21 local implementation)

- `call_integrations` stores a shop-scoped provider connection, explicit `line_type` (`landline` or `mobile`), and one-way webhook-token hash. A shop may connect separate wired and mobile business lines; the raw webhook token is returned only once by `POST /api/owner/call-integrations`; `GET` never returns it.
- `call_events` is an append-only server-ingested event ledger. It stores provider event ID, direction, event type, occurrence time, HMAC phone fingerprint, last four digits, match status, and an allowlisted metadata object. It never stores the raw caller number, recording, transcript, or unfiltered provider payload.
- `call_event_actions` is an append-only owner-choice ledger linked to one matched incoming `call_events` row. It records only `reservation_selected` or `phone_only_selected`, the selecting owner, and timestamps; it stores no phone number or provider payload.
- CatchCall reservation flow links one matched `call_events` row to at most one `appointments` row through `call_events.appointment_id`. The appointment uses `appointments.source = 'catchcall'`; this source deliberately suppresses the normal create-time booking notification.
- `POST /api/owner/call-events/:eventId/reservation` is an authenticated owner/manager write. It accepts only the selected pet/service/staff/date/time/memo, requires a matched guardian, and returns the existing link on replay. It does not accept or return a raw caller number.
- If the event is already `ended`, the server dispatches the approved `booking_confirmed` AlimTalk after the link is committed. For an incoming/answered event, notification remains `not_requested` until a matching ended event is ingested by provider call ID. Duplicate/replayed ended events do not send a second message.
- `reservation_status` and `notification_status` are server-owned state. A provider or client cannot mark a notification as sent, and a failed dispatch is retained as `failed` for an explicit retry path.
- `POST /api/webhooks/calls/{integrationId}` authenticates the one-time setup token, rejects oversized or malformed bodies, normalizes Korean `+82` numbers, matches only active guardians in the integration's shop, and is idempotent on `(integration_id, provider_event_id)`.
- `GET /api/owner/call-events?shopId=...` is owner/manager-only and returns only the call projection needed for an operations surface: last four digits, event status/time, match status, and matched guardian name/ID. Staff access is intentionally not included until the workflow and least-privilege review is complete.
- This foundation is provider-neutral. The KT 통화매니저 adapter, phone-line onboarding, provider payload mapping, and production secret installation remain separate provider/account/deployment work. The migration is source-only until a separately approved database apply.

## Admin notification failure retry

- `GET /api/admin/notifications/failures` requires an active admin session and returns only bounded failure metadata; message bodies, recipient phone numbers, and provider payloads are not returned.
- `POST /api/admin/notifications/failures` accepts only a UUID `notificationId` whose current status is `failed`. The server reloads the current shop, appointment, guardian, pet, and media relations before dispatching; client-supplied recipient data is not trusted.
- Retries preserve the original failed row, record `retryOfNotificationId` on the new notification, use the normal notification settings and dedupe guard, and write an `owner_activity_events` audit row with no message or phone payload.
- A retry result remains an explicit `failed`, `queued`, `sent`, or `skipped` state. Automatic customer re-delivery is never performed by the failure-list endpoint.
# 반려동물별 실제 소요시간 추정

- 시작·완료 시각은 `appointments.actual_started_at` / `actual_completed_at`, 실제 소요시간은 `grooming_records.actual_duration_minutes`, 당시 예약시간은 `expected_duration_minutes`로 구분해 보존한다.
- 웹 고객 관리 예약 추가와 모바일 예약 추가는 `apps/shared/lib/pet-duration-estimate.ts`의 동일 계산을 사용한다. 같은 매장·서비스·반려동물의 완료 예약에 유일하게 연결되고, 시작/완료 시각의 차이와 실제 소요시간이 일치하는 기록만 사용한다.
- 해당 반려동물 기록이 1건부터 있으면 중앙값을 5분 단위로 올림해 추천한다. 1~2건은 `초기 추정`으로 표시한다. 예: 예약 90분 / 실제 74분 → 다음 예상 75분, 실제 평균 74분, 기록 1건.
- 해당 동물 기록이 없으면 같은 매장·서비스·반올림 체중 기록 3건 이상, 같은 서비스 3건 이상, 기본 서비스 시간 순으로 대체한다. 다른 매장 기록·취소·미완료·중복·시각 누락 및 불일치 기록은 제외한다.
- 이 값은 현재 조회된 기록의 읽기 전용 추정이며 과거 예약·실측 기록이나 요금표를 변경하지 않는다. 모든 과거 기록의 완전 조회 또는 통계적 정확성을 보장하지 않는다.
## Approved booking-entry compatibility (2026-10-14)

- Approved request buttons may use the legacy `/book/manage?t=<signed-token>` entry. That static route redirects to `/m` with only the same `t` value; `/m` remains responsible for signature, expiry and shop verification.
- Request dispatch accepts canonical `/m` or that exact legacy entry only when protocol, origin, signed token, query and fragment match the server-generated canonical URL. Foreign hosts, other tokens, extra query parameters and credentials in URLs fail closed. The approved button text/link and provider review are not changed by this compatibility route.

## Booking deposit ledger (2026-10-18, development implementation)

- Owner deposit UI reads (2026-10-18): authenticated `GET /api/owner/booking-preparation` now returns a summary with `ledger.history=[]` and `historyLoaded=false`. Monetary fields, snapshot/version and permission meanings are unchanged. `?details=1` loads full history, carry sources and previous-date refunds only when a disclosure opens. Existing internal/mutation calls retain the full contract. `pm_deposit_summary(text,uuid)` is the same financial projection as `pm_deposit_view` without history aggregation; it is service-role-only.
- Owner attention notices: `GET /api/owner/booking-deposits` (without guardianId) returns `{notices}` scoped to the authenticated shop/user. `BookingDepositNotice` groups one actionable notice per date account, with a stable event/review revision key. `PATCH action=acknowledge` records only `(account_id,user_id,notice_key)` in `booking_deposit_notice_reads`, never in financial events. RLS denies direct browser access; service-only `pm_deposit_notices(text,uuid)` omits read revisions and resolved work, while a new report/reminder/refund revision can appear again. Existing guardian-preference/carry routes are unchanged. Migration `20261018135737_booking_deposit_notice_reads_and_summary.sql` was applied to development only.
- No money cache is introduced. A per-mounted-view in-flight read is coalesced; identity/epoch/version guards reject responses from previous bookings and pre-mutation reads. Same-origin invalidation and focus/visibility polling re-read affected shared-account details and notice counts after mutation. Full history is retained across summary polls only while account ID and ledger version match.

- Canonical forward migrations: `20261018080122_booking_deposit_ledger_v1.sql`, `20261018083529_booking_deposit_transfer_audit_delivery.sql`, `20261018084833_booking_deposit_receipt_basis.sql`, `20261018085356_booking_deposit_manual_resolution.sql`. Applied only to `petmanager-dev` (`qefxdtmdtvnzgupmjlom`), not production. Earlier preparations are deliberately not backfilled; the activation timestamp prevents late consent initialization from imposing a new deposit on an old reservation. Isolated SQL regressions are in `supabase/tests/booking-deposit-ledger.sql` (synthetic fixtures, never run against production).
- Shared DTOs: `apps/shared/contracts/booking-deposit-ledger.ts` and `booking-preparation.ts`. One `booking_deposit_accounts` row per shop/guardian/Korea booking date owns original bank/amount/refund policy and deadline. `booking_deposit_links` owns per-appointment allocated/used won and settlement timestamp. `booking_deposit_events` is append-only audit; `booking_deposit_outbox` has a unique delivery key and durable claim. All tables use RLS with no direct browser access; new invoker RPCs grant EXECUTE only to service_role behind authenticated owner or scoped signed-customer-token APIs.
- Guardian `deposit_exception` is `inherit|always|exempt`; `established_customer` is the owner's prior-visit designation. Final exemption overrides all deposit targeting, not existing approval/block rules. Completed grooming is guardian-scoped. An actual confirmed first-visit deposit suppresses later first-visit-only requests before grooming; a report does not. Fully refunded first-visit money does not satisfy that protection. Policy/override/no-show changes affect new bookings only.
- Policy adds `depositBase` (`all|first_visit|none`), optional no-show count/window, `depositReviewMinutes`, refund time brackets and no-show refund percent. Legacy `optional` storage values remain readable, but customers cannot choose whether to pay: the database decides. New UI saves enabled mode as `required`. Same normalized name AND phone identify the guardian; edits keep ID/history.
- Appointment `pending` reserves capacity. Account `pending|reported|confirmed|waived|cancelled` is independent of appointment state. Customer payer report records no money. Owner confirmation/correction **replaces verified total**, never adds the same bank payment twice. Request UUID plus optimistic ledger version handles retries. `received_total`, `refunded_total`, `forfeited_total`, allocations and consumption remain distinct; deferred balance checks prevent over-allocation. Completed settlements are frozen, so later receipts cannot cause a second deduction.
- `GET/POST /api/owner/booking-preparation` and scoped customer equivalent expose ledger state and existing consent workflow. Customer details omit private notes and other-date sources. Customer token lookup accepts `x-booking-access-token` as well as legacy query links; QA uses a client-only URL fragment to avoid URL logs. Only owners/managers can confirm/correct/refund/carry. Customer reports cannot be made for cancelled or non-target reservations.
- `GET/PATCH /api/owner/booking-deposits` reads reminders/customer preferences or saves future preferences. PATCH `action=carry` accepts destination appointment, source account, amount and request UUID: same guardian/shop only, owner-selected date transfer, available confirmed money only. An active source keeps its required backing. Bulk verified receipts can be allocated across dates without registering individual bank transactions. Same-day partial cancellation automatically retains/rebalances money; all-cancel refund assessment occurs once. Refund account numbers are never collected or stored.
- Pending schedule edits use existing appointment API authorization, hours/staff/capacity checks and one atomic `pm_deposit_move_booking` transaction. Failure retains old slot, links and money. Same-day edits never extend original dueAt and earlier starts shorten it. Cross-date edits explicitly require owner transfer choice; original terms persist. Unused cancelled balance can be carried to a new reservation by owner choice; used/refunded/forfeited amounts cannot be recycled.
- `pm_deposit_tick` expires unreported new-ledger pending reservations, preserves timely reports, records repeated owner review reminders and auto-confirms valid reported reservations at start without creating verified money. Such bookings retain an unverified warning, zero unverified discount/refund and still honor independent approval. Dev execution is a strict-dev-project 15-second singleton interval inside the existing long-running Next process, initialized by ledger/booking routes; owner reminder banner polls at 30 seconds. The existing authenticated cron handler also calls this function, but no production scheduler is newly enabled. An idle/stopped/serverless process is not a durable production scheduler.
- Common notification dispatcher no longer allows `force` to bypass shop master OFF. Guardian master/type opt-out also applies independently of deposit eligibility. New request/retry/confirmation/cancellation/expiry/refund outbox reuses this dispatcher. Development dispatch is provider-free `mocked`/`skipped` and records `approvedTemplateVerified=false`, not a sent receipt. New expiry/refund/customer-cancellation aliases fail closed outside mock mode until real provider approval is verified. Existing approved bodies/button contracts are unchanged. No actual provider approval or production delivery is implied by dev tests.
- In-app owner/customer screens reuse policy, customer detail and booking detail. Direct refunds are recorded only after owner transfer; no separate refund menu or customer bank-account storage. Unusual monetary corrections remain owner operations with audit. Production rollout requires separately reviewed migration ordering, approved template readback, legally reviewed disclosed refund policy and a durable scheduler configuration; none is authorized by the development implementation.

- `receiptTotal` is the gross actual bank amount confirmed by the owner at its original request; `receivedTotal` is the funding retained by the date account after transfers. Immutable incoming/outgoing events derive the difference. Re-entering 40,000 won after carrying 20,000 won keeps source funding at 20,000 won; it cannot silently manufacture another receipt. Customers never create either amount by reporting.
- The overlap trigger may call legacy expiry before activating a staff-assigned reservation. A transaction-local reentrancy guard prevents nested ledger ticks from recursively auto-confirming the same row; staff/capacity/overlap checks still execute. SQL regression fixtures assign a real synthetic staff member, not just null-staff bookings.
- Choosing not to transfer a confirmed booking's deposit across dates returns a required unpaid target to `pending`. Retained source money is carryable or directly refundable through the same detail (`action=refund_source`), including after cancellation; source refund summaries contain only date/amount/time for customers. No money is orphaned behind a date change and no separate refund menu is introduced.

## Administrator operational error inbox (2026-10-14)

- `operational_error_events` is shared by web/mobile server logging. Columns are `id`, `project_name` (`web` or `mobile`), `event_name`, `http_status` (400-599 or null), `release_id`, and `created_at`. No customer identity, request payload, exception message, token, or arbitrary context is persisted.
- RLS is enabled with no browser policies. `anon`, `authenticated`, and PUBLIC have no table access; only service-role SELECT/INSERT/DELETE are granted.
- `GET /api/admin/operational-errors` requires an active administrator session and returns the latest 100 rows within seven days. `GET /api/cron/operational-errors/cleanup` requires the configured `CRON_SECRET` bearer token and fails closed if absent.
- `cleanup_operational_error_events_v1()` is a service-role-only invoker RPC that removes entries older than 30 days and overflow beyond 5,000 rows. The statement insert trigger enforces the same limits; daily cleanup handles quiet periods.
- Canonical migration: `supabase/migrations/20261014025923_admin_operational_error_inbox.sql`. Applied production SQL hash matches the canonical SQL. Schema/readback verification is separate from authenticated UI and actual event-delivery verification.
# 예약금 입금 확인 정정 보완 (2026-10-18)

- `correct_deposit`: 실제 계좌에서 확인한 누적 총액의 수정. 기존 입금·승계·차감·환불 이력을 삭제하거나 중복 누적하지 않는다.
- `revoke_deposit`: 오너의 잘못된 확인 취소. 미사용·미환불·미승계의 활성 예약금만 처리하며 확인액/배분/환불예정액을0으로, 해당 필수 예약을 대기로 되돌린다. 정산이 끝난 예외는 기존 수동 처리 원칙을 유지한다.
- `BookingDepositLedger.confirmationReviewRequired?`: 마지막 오너 결정이 확인 취소인 경우의 보류 여부. 기존 감사 이벤트의 ID 순서로 판정하며 정책 스냅샷·고객 신고 이력은 수정하지 않는다. 고객 이름 수정/재신고만으로 보류를 해제하지 않는다.
- 보류 중에는 자동 만료·시작 시 자동 확정을 실행하지 않는다. 오너의 실제 입금 재확인 또는 기존 재요청/면제 동작으로 해제한다. 확인 취소 자체는 알림톡 outbox/발송을 만들지 않는다.
- 미확인 금액으로 요금 차감/환불을 만들지 않으며, 확인 취소는 허위 신고·미입금 확정·실제 계좌 환불이 아니다. 고객 화면은 추가 송금 대신 매장 확인 대기를 안내한다.
# Deposit notification catalog extension (2026-10-19)

The existing `platform_alimtalk_templates.template_alias` and `notification_type` checks additionally allow `booking_deposit_request`, `booking_deposit_cancelled`, `booking_deposit_expired`, and `booking_deposit_refunded`; the config-key check permits `templateBookingDepositRequest` if missing. Existing values, permissions and RLS are preserved. Migration `20261018162113_deposit_notice_template_aliases.sql` was applied only to development `qefxdtmdtvnzgupmjlom` on 2026-10-18T16:21Z. It does not register templates, assert provider approval, create active mappings or send messages. Runtime requires an exact version/body/button contract and current Ssodaa approval; shop-wide OFF and guardian opt-out still win. The request v2 review contract is distinct from legacy approved-copy archives.
# 예약 상세 재요청·조회 보완 (2026-10-19)

- `PreparationResponse.depositDelivery`는 오너의 명시적 `retry_deposit` 응답에만 포함하는 발송 결과(`status`, 안전한 `message`)다. 입금 확인·예약 확정·동의 서명 상태를 뜻하지 않는다.
- 재요청은 기존 원장 버전·요청 키와 outbox 중복 방지를 유지하며 해당 재요청만 처리한다. 매장/고객 차단과 승인 템플릿 계약 검사를 우회하지 않는다. 취소·종료 예약이나 실제 입금 확인 완료 건의 불필요한 재요청은 거부한다.
- 예약 준비 상세 GET 및 상태 새로고침은 읽기 전용이다. 만료·재알림·시작 시 확정은 기존 유지보수 실행 경로가 담당한다. 이 변경으로 운영 자동작업이 활성화되지는 않는다.
- 오너 직접 예약의 기존 자동 대상 판정은 유지한다. 기존 고객용 예약 관리 링크에서만 고객 본인이 서명할 수 있고, 오너 화면은 해당 문서의 저장된 서명 상태를 표시한다.

### 신규 매장 예약금 기본 OFF (2026-10-19 최종 운영 정책)

- `20261019122000_booking_deposit_existing_booking_guard.sql`: 동의서용 기존 예약 준비 초기화의 서버 표식 `depositInitialization=existing_booking`은 원장 자동 연결에서 제외한다. 예약 생성 시 정상 스냅샷은 그대로 처리하며, 기존 행을 갱신하지 않는다. 이후 정책 활성화로 과거 OFF 예약에 예약금이 소급되지 않는다.

- 저장된 정책이 없는 신규 매장은 예약금 OFF다. 최초 사용 준비의 대상 기본값은 보호자 기준 첫 방문이며, 전체 고객으로 자동 설정하지 않는다. 기존 저장 정책에는 새 기본값을 병합하지 않는다.
- 기능 OFF는 고객별 항상 요청·기존 예약금 조건보다 우선한다. 설정값은 보존하며, 이미 접수한 예약의 조건·기한·계좌·금액은 소급 변경하지 않는다. 예약 차단·별도 승인 규칙은 예약금 면제와 구분한다.
- OFF 화면은 사용 안내만 표시한다. 사용하기로 기존 설정을 열어 계좌 등을 입력한 후 ‘저장하고 사용하기’가 성공해야 활성화된다. 준비 중 취소나 저장 실패는 OFF를 유지한다.
- DB의 정책 행 없음 및 기존 `pm_deposit_decision` OFF 최우선 계약을 재사용한다. 기존 매장 일괄 갱신·DB 기본값 변경은 하지 않는다. 위 소급 방지 함수 보완만 전진형 마이그레이션으로 적용한다. 실제 입금 확인은 오너 수동 확인을 유지한다.
- 동의서 전달은 기존 작성 링크와 고객 직접 서명을 재사용한다. 오너 직접 예약은 현재 유효 동의가 없을 때 기존 동의서 알림톡 경로를 자동 요청하며, 기존 고객만 발송/기존 동의 인정 선택을 받는다. 환불 정책은 임시 가정이며 민원 1AA-2610-0751030 회신 후 취소·노쇼·위약금·청약철회·매장 귀책 및 안내·동의 기록·계산을 반드시 재검토한다.

### Alimtalk per-alias delivery preference (2026-10-23)

- Existing shops.notification_settings JSON may contain optional alimtalk_type_enabled: Record<templateAlias, boolean>. No table/column migration. Authenticated owner/manager PATCH /api/settings transports notificationSettings.alimtalkTypeEnabled.
- An absent alias preserves its legacy flag. Explicit true/false applies only to that alias after the shop master switch. Guardian opt-out, consent/deposit eligibility, approved-template validation, credits, and deduplication remain required. Grooming report variants resolve their final alias before this check.
- Omitted maps from older clients preserve the stored map. Empty maps explicitly restore legacy defaults. UI changes never change booking-policy consentBeforeStart or depositMode.
- Draft/review records in shop_alimtalk_template_requests are separate from the active sending snapshot. Reading approval notices or submitting a draft never updates shop_alimtalk_template_selections.

## Owner startup request transport (2026-10-29)

- The existing owner authentication, suspension, membership, subscription, deposit, and tenant checks still run on each actual authenticated API request.
- Successful OPTIONS responses for existing allowed origins advertise Access-Control-Max-Age: 600. Unknown origins and rejected methods receive no preflight lifetime. This caches CORS permission, not customer data or authentication decisions.
- JSON responses carrying an Authorization request header send Cache-Control: private, no-store. Public responses retain their existing cache policy.
- Mobile GET requests to /api/bootstrap, /api/owner/shops, and /api/subscription use the default fetch cache mode so the browser can reuse preflight permissions; private response headers prohibit caching the returned data. Other endpoints, mutations, explicit reloads, and cancellation semantics retain their existing behavior.
- Concurrent identical mobile startup reads may share only their in-flight request. The full URL and authorization headers isolate their keys; slots are released after success or failure. Mutations invalidate pending read slots. Completed responses are not retained as a success cache.
- Release order: deploy the canonical web API privacy/preflight headers first and read back authenticated response Cache-Control and allowed OPTIONS headers; only then release the mobile transport change. Do not release the client against an API whose private response contract has not been confirmed.
- Network fixture verification must show that returned customer-data requests still execute on every read while repeated preflight requests decrease; modal timing alone is not proof of physical-device cold launch time.

- In-flight startup sharing is limited to 500 ms so a later retry starts a fresh request even while an earlier network operation is pending.

### Owner AlimTalk provider-name separation (2026-10-29)

- The owner-entered `template_name` is a shop-scoped display title and may repeat across shops or notification types. It is never the provider identity.
- New Ssodaa review submissions use deterministic `PM_<template_code>` as the provider-facing template name. `template_code` is globally unique, so owners do not coordinate names with other shops; retries use the same provider name.
- Connected PetManager templates are displayed to owners as `기본 문안`; provider template names/codes remain backend identifiers. Owner-authored templates display the owner's title.
- Default Kakao preview buttons come from the selected approved provider detail. If that detail omits button labels but the independently resolved approved default button metadata is available, the preview uses those labels. Dispatch still validates the full provider button type, name, URLs, and required variables before sending.

## Combined owner entry (2026-10-29)

- GET /api/owner/entry returns the shared version-1 envelope with canonical launch bootstrap, current accessible shops and a nullable subscriptionSummary. shopId remains a hint; requireOwnerShop still performs fresh account, membership and subscription checks. Existing bootstrap and shops endpoints reuse the same server query and projection helpers.
- includeSubscription=1 overlaps the existing fresh primary-owner billing identity read with bootstrap queries. Reconciliation and scheduling use the existing getOwnerSubscriptionSummary only after the canonical launch snapshot and shop list succeed, setup is complete, the snapshot contains an owner profile and the existing primary-owner billing guard succeeds. Staff or snapshots without an owner profile receive no billing summary; billing guard failures still fail closed. Android and first setup request includeSubscription=0, preserving their existing entry behavior.
- Mobile validates the canonical shop, actor and initial setup readiness before displaying the owner surface. It uses a matching fresh entry summary for the existing billing decision. A missing older endpoint or a removed stored shop hint can use the prior authenticated endpoints; authentication, subscription and server failures otherwise remain errors. The shell retains focus/visibility subscription refresh and skips its immediate duplicate read only when a matching fresh summary was supplied.
- Entry responses use the same private, no-store authenticated response and allowed-origin preflight contracts. No completed response, authorization result or customer row is cached across requests. The entry endpoint joins the existing mobile startup transport allowlist only with this server contract.

## Owner launch database query bundle (2026-10-29)

- Authenticated essential/launch snapshots read the same canonical shop, guardians, pets, services, active staff, staff overrides, bounded appointments and optional owner profile through one PostgREST related-resource GET. Explicit shop_id foreign-key relationships exclude alternative many-to-many paths. Child ordering, appointment date bounds, staff filters, deposit preview and existing normalization/privacy projection remain in place. Embedded helper fields are removed from the returned Shop object.
- Authentication, account state, membership, billing access and subscription maintenance remain in their existing server guards. Deposit expiry still runs through the existing maintenance call and refreshes appointments if it changed them. Full/background and public snapshots retain the existing query path.
- Missing/ambiguous relationships and compatible older schemas may use the existing queries and staff-column compatibility reader. Permission failures, network outages and malformed/cross-shop results do not produce an empty successful snapshot. Server-Timing distinguishes a successful data_bundle read from data_bundle_fallback; completed data is never cached across requests.

## Owner cash-basis revenue analytics v2 (2026-10-30)

- `GET /api/owner/profitability?version=2&shopId=...` returns the shared `apps/shared/contracts/revenue-analytics.ts` contract. Unsupported versions fail with 426 rather than mixing inferred historical revenue with verified cash. Owner/manager membership, account and subscription guards run before every real-shop read/write/export. Public `demo-shop`/`owner-demo` responses are explicitly synthetic and cannot mutate or export real data. Responses are private/no-store, with the existing allowed-origin mobile CORS contract.
- `shop_revenue_cash_events` is the cash fact: positive integer amount, payment/refund type, actual occurred_at in UTC, original payment reference for a refund, tender, actor, immutable item/staff snapshots and request/position identity. Tables/views/RPCs are inaccessible to anon/authenticated; service role can select/insert cash facts but cannot update/delete them. Same-shop/entry references, server-authorized actor, atomic entry row locks and a request fingerprint prevent cross-shop writes, overcollection, over-refunds and duplicate retries. Refunds use the original payment method and cannot precede the original receipt. This records completed money movement; it does not invoke a PG charge, cancellation or bank transfer.
- Existing `shop_revenue_entries` amounts/statuses are preserved with `cash_review_required=true`; no historical receipt is fabricated. New grooming completion creates an unpaid entry with review=false. Owner-confirmed partial/full receipt clears review; completion-note edits preserve the booked price once cash exists. Existing legacy refund_amount remains preserved and reduces the old amount awaiting confirmation; new refunds live only in cash events. Cash summaries do not count the old inferred paid field.
- `owner_revenue_report_v2` aggregates the full eligible set in SQL, independent of detail pagination. `owner_revenue_transactions_v2` pages details and total count. Staff/tender filters apply identically to current/previous cash and groups. Refunds reduce their own category and actual-date bucket. Split tenders sum once, while paidCount counts distinct revenue entries with payments in that period. Discount is allocated proportionally to payments, retaining the final rounding remainder; it is already included in the collected amount and must not be subtracted twice.
- Dates are Korea calendar dates. Quarter means the current calendar month plus two earlier months, through today. Month compares corresponding previous-month dates, quarter shifts three months, year compares prior-year matching dates, leap/month-end dates clamp safely. Custom periods compare the immediately preceding equal-length interval. Both comparison bounds are returned. Zero net revenue with transactions is different from no transactions. Queries reject impossible/reversed/future dates and spans longer than 1096 inclusive days.
- Outstanding entries use service entry_date through the selected end date, including older debts; staff filters apply but tender filters do not, because cash is not collected yet. Detail display identifies legacy review-required rows. No guardian phone, address or birth date is exposed by this analytics contract. Authorized detail may show guardian/pet names; CSV omits those names and exports only item/staff/tender/amount/entry identity.
- The query-generated snapshotAt is used for aggregate/detail/export created_at bounds. CSV export returns bounded 500-row JSON chunks from `/api/owner/revenue/export`; the client retains one snapshot, checks total consistency, completes all chunks before creating the BOM/UTF-8 CSV and stops without a file on failure. CSV text is quoted/escaped and formula-prefixed input is neutralized; signed numeric amounts stay numeric. No hidden 5000-row cap is permitted.
- Request cancellation/identity prevents a completed old request from rendering under a new period/shop. Numbers are hidden while new conditions load or fail. Same-preset clicks do not start loading; explicit refresh remains available after failure. Touch targets are at least44px; signed charts have a zero line, keyboard/touch selection, amount readout and transaction drilldown. Existing reservation-detail navigation is reused.
- Cash writes serialize with existing terminal account-deletion claims. Pending deletion blocks receipts/refunds; the existing deletion request is blocked before media cleanup when receipt/refund evidence requires retention-policy review. New retention periods are not invented. The migration is a local artifact until explicitly applied to the intended remote environment; schema creation is not deployment or remote readback proof.
- Refund item/staff snapshots are copied from the original payment, including after later booking edits. Completed-work service duration recommendations retain a separate owner/manager-only GET /api/owner/service-duration-recommendations?shopId=... contract with { durationRecommendations }; the service settings panel does not consume the cash analytics payload.
- Calendar presets in paginated details and CSV exports resolve against the validated snapshotAt Korea date, capped at the current server time for permitted clock skew. Crossing midnight, month-end or year-end cannot silently change the original report period or comparison dates; an explicit refresh clears the snapshot and computes the current period.


### 고객 추천시간과 다른 예약 가능한 시간 선택

- `shops.reservation_policy_settings.customer_other_available_times_enabled`는 오너가 저장하는 선택적 boolean이다. 생략값은 `false`로 기존 추천시간 전용 동작을 유지한다. 기존 JSONB 안의 설정이므로 새 DB 컬럼은 추가하지 않는다.
- PC의 `/api/settings`와 모바일의 `/api/owner/shops`는 같은 매장 JSONB 필드에 이 값을 저장한다. 모바일 프록시는 공용 서버의 동일 경로로 전달한다. 다른 설정 저장 요청에서 이 필드를 생략하면 저장된 값을 보존한다.
- `GET /api/availability`는 `allowOtherAvailableTimes`를 반환한다. 꺼진 매장은 `slots`에 추천 후보만 반환하며 `full=1`로 우회할 수 없다. 켜진 매장은 정본 예약 가능 시간 전체를 `slots`에, 추천 후보를 `recommendedSlots`에 반환한다.
- 고객 첫 예약과 예약 변경 화면은 추천 후보를 먼저 표시하고, 허용된 매장에만 다른 시간 펼치기 버튼을 제공한다. 휴무·겹침·마감 등 예약 가능 여부와 실제 예약 생성 검증은 계속 서버 정본을 따른다.
- 조회 실패는 빈 시간 없음과 구분해 오류와 재시도 수단을 표시한다. 날짜·서비스·담당자 변경 시 이전 후보를 먼저 비우고, 이전 요청의 늦은 응답을 적용하지 않는다.
- AI가 HTTP 오류·빈 후보·유효하지 않은 후보를 반환하면 규칙 추천으로 전환하고 출처를 `rule`로 반환한다. AI 입력은 후반 시간대가 잘리지 않도록 전체 유효 후보를 포함한다. 추천 기준에는 앞 예약 종료와 다음 예약 시작 직전의 정확한 소요시간 맞춤 후보가 포함된다.


### Booking grooming history (2026-11-01)

Authenticated GET /api/owner/grooming-records?shopId=...&petId=... reuses requireOwnerShop with billing maintenance deferred. Verify pet ownership and filter records by both shop_id and pet_id. Response: { records: GroomingRecord[], total: number }, newest 20 by groomed_at/id, no-store. No writes, booking status updates or notifications.
Booking history never falls back to guardian identity. Missing pet identity prevents lookup. Detail reuses the existing customer record panel; only an exact appointment link supplies request memo and actual times. Missing stored duration stays unknown.
Photos reuse owner media/assets (shop/pet/record scope) and batch media/signed-urls. Failed or partial reads show an error rather than an empty photo list.
- Financial snapshot rework: cash events additionally retain created_xid (top-level xid8). Reports return cashSnapshot (PostgreSQL transaction visibility snapshot) and outstandingRevision. All paged/detail/export reads carry snapshotAt plus cashSnapshot; timestamp-only old requests receive409 and must refresh. SQL pg_visible_in_snapshot excludes transactions that commit after the first report, including transactions that began earlier. The server obtains the report first and supplies its visibility snapshot to details. Mutable legacy outstanding fields have a content revision over row identity/date/title/staff/review state/amount; changed revisions reject reads/exports with409 instead of combining equal-count but different debts. CSV carries and verifies both tokens for every chunk.
- Pending receipt/refund attempts store only the existing idempotency request payload in the current tab sessionStorage under a shop/entry/type/original-payment key. This is unacknowledged operation metadata, never an alternative ledger. It is written before sending, restored after closing/navigation/reload in the same tab, and removed only after success or a definitive business rejection. Network failures, server errors and authentication uncertainty retain the request and lock its fields; retries use the original ID even if the current remaining balance has changed. Storage failure blocks a new send. No guardian/pet names or contact data are stored by this helper.


### Local AlimTalk read-only runtime (2026-11-02)

- Local web uses ALIMTALK_RELAY_ACCESS_MODE=read-only; relay uses immutable startup RELAY_ACCESS_MODE=read-only. GET /health adds accessMode only in this mode; the existing full-mode payload stays unchanged.
- Relay permits only health and template catalog/detail/category reads. Other authenticated operations return HTTP403 { ok:false, code:"RELAY_READ_ONLY", message } before provider access; invalid credentials return401. Provider transport independently permits only catalog read endpoints.
- Owner template POST action=submit returns403 before draft/provider state changes. action=save remains a development DB operation. Web sending rejects before either relay or direct-provider transport. No fake delivery success is returned.
- Startup requires the approved development DB, loopback endpoints, local-only relay credential, and matching authenticated read-only health. Production configuration/full-mode behavior and provider API-key permissions are unchanged.
- Local template response adds providerReadOnly:true only in read-only mode. The owner editor explains this restriction and disables review submission. Failed selection reads are shown as unknown, not as zero approved/current templates.


### Member community (2026-11-09)

Canonical PC/mobile community contract: [community-contract.md](community-contract.md). Shared member posts, comments, private photos and videos, moderation, RLS and cleanup queue use one backend. Video attachments use direct signed uploads and an atomic post attachment claim.


2026-11-11 member community reactions: Post payloads add likeCount, liked and saved. Authenticated like/save mutations set an explicit boolean state. savedOnly=true returns the current account's private saved posts from community_post_likes/community_post_saves. Both apps share the same API and rows; no device-only storage. The member feed has no search or category controls. See community-contract.md for persistence, retries, access control and migration boundaries.

2026-11-22 community photo display copies: list and savedOnly responses return an 800px WebP display copy (`<original>.thumb.webp`, same private bucket/folder, no DB row) as images[].url, falling back to the original for older photos; detail and admin responses keep originals. Field shape unchanged; signed links still expire after 60 seconds. All Storage cleanups remove the display copy with its original. See community-contract.md.


## Community nested comment contract (2026-11-11)

- Canonical details: docs/shared/community-contract.md; shared UI: apps/shared/components/ui/reddit-nested-thread-reply.tsx.
- CommunityComment adds parentId:null|UUID, isPostAuthor:boolean, unavailable:boolean, score:number, vote:-1|0|1. create_comment accepts optional parentId; vote_comment sets {postId,commentId,value} using verified server identity and returns commentReaction:{id,score,vote}.
- Same-post parent FK, eight-level stored depth, twenty visible rows per page plus ancestor context, redacted hidden/blocked ancestors. Parent deletion preserves other authors replies by clearing their parent reference.
- community_comment_votes: server-only RLS table keyed by comment/account, signed vote, cascade deletion, no exposed voter identities. Korean web/mobile UI shares these exact rows; no local-only state.
- Canonical migration: supabase/migrations/20261111131239_community_nested_comments.sql. Hosted application requires explicit project-specific authorization.


## Community operator resources (2026-11-12)

- Shared detail: docs/shared/community-contract.md. Full-width discussion/resources panels; same canonical backend rows for web/mobile.
- CommunityResource: id,title,body,sourceUrl,closesOn,closed,published,createdAt,updatedAt. Member GET /api/owner/community/resources requires verified membership; returns only published rows, private/no-store,20 per page.
- Admin GET/POST /api/admin/community/resources requires independently verified active operator. Stable create UUID, optimistic expectedUpdatedAt for updates/deletion, safe URL/date validation and streaming40KB limit. Member input cannot grant publication rights.
- RLS/service-only community_resources and helper/list/admin invoker RPCs; operator audit identifiers are not exposed to members. No scraping, AI replies or scheduled posts.
- Canonical migration: supabase/migrations/20261111153437_community_resources.sql. Apply to a named hosted project only with explicit authorization.

## Owner lounge

- The web and mobile lounge share `/api/owner/community` and `/api/owner/community/resources`. Post responses include `likeCount`, `liked`, and `saved`. `like` and `save` set the current member's explicit target state. `savedOnly=true` returns that member's saved posts.
- Comment responses include `parentId`, `isPostAuthor`, `unavailable`, `score`, and `vote`. A reply's parent belongs to the same post. The server assigns the viewer and author identity.
- The authenticated member resource list returns published support notices and updates. `/api/admin/community/resources` manages drafts and publication with server-verified admin access. See [the community contract](community-contract.md) for database access, privacy, and migration details.

## Owner calendar holidays, store events, and iCalendar

- Web 월간 캘린더 and mobile 예약 조회 keep the existing appointment projection. `GET /api/calendar/holidays?month=YYYY-MM` independently returns `{month, holidays:[{date,name}]}` from the Korea Astronomy and Space Science Institute special-day API. It caches successful responses for six hours on the server. The server-only `DATA_GO_KR_SERVICE_KEY` is the decoded service key. Unavailable upstream returns 503, distinct from a successful month with no holidays. Only upstream days marked `Y` are holidays. A public holiday never marks the shop closed. The explicit shop closure settings remain authoritative.
- `GET /api/owner/calendar-events?shopId=…&month=YYYY-MM` returns `{events,canEdit}` to authorized members of that shop. Events are `{id,title,body,startsAt,endsAt,allDay,source}` with timezone-aware instant strings, `source` either `manual` or `ics`. A note has a required title (1–160 characters) and a separate body (0–1000 characters, empty by default). POST/PATCH accept an optional trimmed `body`; a PATCH without `body` keeps the stored body. Notes saved before the split keep all their lines in `title` with an empty body, and the editor opens them as a first-line title and a body. Time ranges are half-open, and all-day events start and end at Korea midnights. The editor's inclusive end date converts to the following midnight. The POST/PATCH/DELETE methods take `shopId` and stable UUID `id` in the query and require owner/manager access. A retried POST with the same ID returns the existing event. Store events do not change appointment availability, reserves, or AlimTalk delivery.
- An owner or manager previews a selected `.ics` file with `POST /api/owner/calendar-events/import?shopId=…` and `{ics,from,to}`. The date range is inclusive and recurring instances are expanded within that range. The same route commits selected instances with `selectedKeys`, derived from preview. Existing import keys are skipped atomically. Data retained is the title, times, all-day indicator, and its per-shop hashed UID and occurrence identity. The raw file, invitees, location, notes, and attachments are not stored. The preview makes visibility to the user's shop members explicit before selection is committed.
- The canonical migrations are `supabase/migrations/20261120151125_shop_calendar_events.sql` and `20261123103000_shop_calendar_event_body.sql` (note body column). The body migration must reach a database before code that selects `body` is deployed against it. `shop_calendar_events` is RLS-enabled with service-only table grants. Shop deletion cascades to events. Both clients use the authenticated web API and the same event records. Calendar imports, event edits, and platform-specific presentation do not introduce separate client storage.
- `GET /api/calendar/support-programs` returns `{programs}` from the Ministry of SMEs and Startups Bizinfo feed (public data catalogue 15157820). Each entry includes `id`, the official `title`, `agency`, original `applicationPeriod`, nullable `opensOn` and `closesOn` dates, an official Bizinfo `sourceUrl`, the original registration timestamp `publishedAt` (UTC ISO timestamp or `null`), and `tags` from the original hashtags. The response sorts newest registrations first. Because every shop is a pet grooming service business, the server leaves out notices aimed only at other industries: titles naming small manufacturers (소공인), manufacturing, textiles, industrial goods, exports, farming, fishing, forestry, lodging, restaurants or food, or calls for agencies to run a programme (unless the title also names services or retail), and notices whose industry hashtags are only manufacturing, processing or restaurants with no service, retail or wholesale hashtag. This applies to every surface. The Lounge can search the entire loaded list by title, agency, and tags, and can sort notices with known dates by upcoming deadline. The authenticated calendar and Lounge surfaces read the same public data. Each entry may include `calendarCoverage` with nationwide or regional eligibility and exclusions inferred from the public notice, or `null` when the feed gives no usable region. Web and mobile owner calendars filter deadlines against the saved address of the selected shop in the client. The public feed does not receive the address. The Lounge keeps the full list. Only explicit date ranges yield calendar deadlines. Expired dated notices are excluded in Korea time. The server caches the fetch for one hour. It reads the server-only `DATA_GO_KR_SUPPORT_SERVICE_KEY` and falls back to `DATA_GO_KR_SERVICE_KEY`, the decoded data.go.kr account key the holiday API uses (that account must also be approved for the Bizinfo API). A feed failure returns 503. No shop data or reservation settings are written by this feed.
