# Zero-cost provider research — 2026-12-12

## Scope and decision

This is a public-documentation review under the project's strict constraints: ongoing $0 use, no payment card, no paid subscription, no billing activation, and no automatic paid overage. A provider is not approved merely because it advertises a free tier. Account eligibility, exact quotas, usage caps, data terms, and real output quality must be tested before integration.

**No automated image/video/TTS provider is approved for production yet.** The findings below narrow the next trials; they do not represent live API calls or connected services.

## Hosting and durable storage

### EthioDeploy — database-capable candidate, media-storage gap

Official free-plan page: https://ethiodeploy.com/free-backend-hosting

The page updated December 7, 2026 advertises one Node backend, HTTPS, 512 MB managed PostgreSQL/MySQL, no credit card, 256 MB app RAM, and no stated database expiry while the project exists. The web service sleeps after 30 minutes without traffic; local files are wiped on deploy. PostgreSQL daily snapshots are advertised. The page says an always-running background worker consumes the monthly usage allowance.

**Assessment:** Better documented for a PostgreSQL pilot than the prior review indicated, but no documented S3-compatible durable object store was found in the reviewed public material. It does not by itself solve uploaded media persistence. No account or deployment was created.

### Reverhost — strongest combined database/object-storage candidate, still beta-risk

Official pages:
- https://reverhost.com/free-nextjs-hosting
- https://reverhost.com/free-express-hosting
- https://reverhost.com/products/postgres
- https://reverhost.com/products/storage
- https://reverhost.com/terms

The current free-hosting page advertises 256 MB RAM, 0.5 CPU, PostgreSQL and private-by-default S3-compatible buckets, with no card. The landing page advertises 5 databases and 5 buckets at 128 MB and 256 MB respectively; earlier product pages and the previously reviewed Express page have conflicting resource counts. The free app sleeps after one hour idle. The page links to Express as a supported framework, but the published guide reviewed here is primarily Next.js-oriented. The earlier review found beta terms, no availability/data-loss guarantee, and a requirement for independent backups. No backup/restore guarantee was established by the current landing page.

**Assessment:** The best architecture match on paper because it advertises both PostgreSQL and S3, but not approved. Confirm actual Express/Docker support, quota counts, object durability, backup/export, account eligibility and beta terms before any disposable trial. Never migrate real data first.

### Existing safeguards to retain

- Keep DASTAAN_DATA_DIR local storage for development/tests.
- Implement PostgreSQL job+quota transactionality and S3 media storage before deployment.
- Keep a single app instance until shared transactional job/quota storage and worker leases are implemented.
- Add independent scheduled database/object backups and a tested restore drill.
- Run disposable upload, restart, redeploy, sleep/wake, hash, ownership and deletion tests.
- No account creation, GitHub authorization, secret transfer or deployment without explicit user approval.

## Urdu TTS provider findings

### Azure Speech — strongest documented Pakistan Urdu voice match; free eligibility unresolved

Official language documentation: https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support  
Official pricing: https://azure.microsoft.com/en-us/pricing/details/speech/

Microsoft lists ur-PK-UzmaNeural (female) and ur-PK-AsadNeural (male) standard voices. Its published F0 tier advertises 500,000 neural text-to-speech characters per month at no charge.

**Assessment:** Best documented match for Pakistani Urdu voices. However, no-card signup and account eligibility for this specific service were not verified. Do not assume it satisfies the no-card rule, and do not ask the user to add a card. It remains a candidate pending a no-payment account check and sample-quality test.

### Google Cloud Text-to-Speech — Urdu voice exists, but strict no-billing gate fails

Official voice list: https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types  
Official pricing: https://cloud.google.com/text-to-speech/pricing

Google lists Urdu (India) ur-IN Standard A/B voices; the published free character allowance for Standard voices is 4 million characters/month. However, the official pricing page explicitly says billing must be enabled to use Cloud Text-to-Speech and charges apply after free characters are exceeded.

**Assessment:** Not eligible under the current strict no-billing constraint. Also the listed locale is Urdu (India), not Urdu (Pakistan). Do not integrate this as the free default.

### Gemini Developer API TTS — possible no-cost API route, language/quality gate remains open

Google AI Studio pricing documentation lists free-tier access for selected Gemini models and lists free-tier use for Gemini 3.8 Flash TTS in the Developer API pricing material. The separate Google Cloud Text-to-Speech product has different pricing and billing requirements; do not conflate the two products.

Official pricing: https://aistudio.google.com/docs/pricing

**Assessment:** Existing repository adapter targets the Gemini Developer API, not Google Cloud Text-to-Speech. However, the reviewed public material does not establish reliable ur-PK voice support, dialect quality, account entitlement, or persistent character voice identity. No live request has been made. Keep the adapter disabled/unverified until the exact API route, model access, Urdu sample and no-billing account behavior are verified. Never claim the current adapter produces Urdu audio.

## AI image and video generation

- No leading commercial video-generation API was verified as an ongoing, unlimited $0 service. Some sites advertise trial credits or time-limited promotions; these are not a sustainable free plan and must not be treated as a production dependency.
- No image-generation API was approved from the public research reviewed for this note. Consumer web-app free credits do not imply API access.
- Any future candidate must have explicit published API terms, ongoing free allowance, no-card/no-billing eligibility, private data handling, output rights, rate limits and a successful test call.
- Do not integrate unofficial proxy endpoints or anonymous free APIs that expose story text, character references, credentials or user media to an unclear operator.
- Character identity continuity requires persistent reference-conditioned image/video generation and cross-shot/episode acceptance tests. A prompt-only adapter is not sufficient.

## Lip-sync

No zero-cost, no-card, production-suitable lip-sync API was verified. Treat lip-sync as unavailable until a candidate passes the same eligibility, privacy, output-quality and repeatability gates. Do not imply that static character reference binding itself guarantees matching generated lip movements.

## Immediate next work

1. Continue the PostgreSQL/S3 adapter design and local tests without changing the working local backend.
2. Prepare a provider-neutral TTS interface that can support Azure ur-PK or Gemini Developer API without exposing credentials in the browser; keep all providers disabled until verified.
3. Build a small Urdu voice acceptance corpus covering names, Urdu punctuation, dialogue emotion, male/female voices, and repeatability; evaluate only after a valid no-billing account is available.
4. Keep image/video/lip-sync as honest manual-media workflows until an eligible API passes.
5. Keep all hosting and provider trials disposable; no real project media or secrets are uploaded during initial evaluation.

## Verification boundary

This document records public documentation research only. No provider account was created, no key was requested, no API call was made, no payment method or billing was enabled, no data was uploaded, and no deployment was performed.
