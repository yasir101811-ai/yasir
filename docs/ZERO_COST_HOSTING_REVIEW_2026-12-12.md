# Zero-cost hosting review — 2026-12-12

## Decision

**No host is approved for production yet.** Reverhost is the strongest newly discovered technical candidate for a later isolated compatibility trial because it documents both managed PostgreSQL and private-by-default S3-compatible object storage on a no-card $0 tier. It is not production-approved: the service is explicitly in beta, its published free resource counts conflict across pages, it provides no availability/data-loss guarantee, and the operator must keep independent backups.

No account was created, no credentials were requested, no data was uploaded, and no deployment or billing action was taken.

## Reverhost — candidate only

Official pages reviewed:
- Express hosting: https://reverhost.com/free-express-hosting
- PostgreSQL: https://reverhost.com/products/postgres
- S3-compatible storage: https://reverhost.com/products/storage
- Pricing: https://reverhost.com/pricing
- Privacy: https://reverhost.com/privacy
- Terms: https://reverhost.com/terms

Published capabilities and limits:
- Express runs from a Dockerfile; the free app sleeps after one hour without traffic and wakes on the next request.
- Container limit: 256 MB RAM and 0.5 CPU.
- Pricing page says 5 apps, 5 PostgreSQL databases (128 MB each), 5 storage buckets (256 MB each), and 300 free build minutes/month. Individual PostgreSQL and S3 product pages instead say 3 databases and 3 buckets. Treat the quota as unresolved until confirmed in an actual account or by provider support.
- PostgreSQL 16 supports TLS and external connections; the page says the user must keep their own backups.
- S3-compatible buckets are private by default and support AWS SDK/MinIO clients.
- Local files written by the app container disappear on the next deployment. Uploads must use S3-compatible storage.
- The platform describes itself as beta. Its terms say it does not guarantee availability or freedom from data loss and require users to keep their own backups.
- Its privacy page says stored data is not additionally encrypted by Reverhost; it recommends app-side encryption for sensitive data. Data is retained while the account/project exists; deleting a project deletes its apps, database, bucket and files, while logs/backups may retain copies briefly.

Implications for Dastaan Studio:
1. Current jobs, quota ledger and media files are local-disk backed. They cannot be moved to this host safely by simply deploying the current Docker image.
2. A future migration would need a transactional PostgreSQL persistence layer for jobs and quota, plus an S3 object-storage adapter for uploaded assets. It must preserve ownership checks, hash verification, safe deletion, export/restore integrity, and the single-writer/recovery invariants.
3. The app must not assume local disk is durable. Temporary files must be limited to bounded scratch space and all durable media must use the object store.
4. The free app's sleep/cold-start behavior must be tested against job worker recovery, HTTP timeouts and user experience.
5. Independent scheduled database and object backups, restore drills, and data export must be implemented and verified before production use.
6. Because the service is beta, lacks a data-loss guarantee, and does not add at-rest encryption, do not place sensitive production story/media data there without a separately reviewed protection and backup plan.

## EthioDeploy — secondary candidate

Official pages reviewed:
- Express hosting: https://ethiodeploy.com/deploy/express
- Free backend plan: https://ethiodeploy.com/free-backend-hosting
- Terms: https://ethiodeploy.com/terms

Published capabilities:
- Free Express service with HTTPS, no credit card, 256 MB RAM and half a CPU core.
- Managed Postgres/MySQL/Redis addon advertised at 512 MB and described as not expiring while the project exists.
- App sleeps after 30 minutes without traffic and wakes on the next request.
- The reviewed Express docs describe managed databases and sessions but do not document an S3-compatible durable object store or durable local-file semantics.

Implication: could be considered for a database-only trial, but it does not yet solve Dastaan's uploaded media persistence requirement. Do not treat the server's local filesystem as durable without explicit documentation and restart/redeploy testing.

## Required gate before selecting either provider

- Confirm the free quota and account eligibility without entering payment details.
- Obtain written clarity on data retention, database/object durability, backups, restore, account suspension, and beta/service changes.
- Verify the provider can support a single Express process, HTTPS, environment secrets, PostgreSQL connections, S3-compatible private buckets, and a deploy that does not destroy user data.
- Implement and test the PostgreSQL and S3 adapters locally first; do not migrate existing user data as part of a first deployment.
- Run a disposable acceptance trial: upload known files, restart, redeploy, sleep/wake, export database, restore database, verify SHA-256 and ownership, and confirm deletion semantics.
- Keep the existing JSON/local-storage path working for local development and tests.
- Require explicit user approval before creating an account, connecting GitHub, deploying, or changing any production data.

## Current release status

Dastaan Studio remains **NOT READY FOR PRODUCTION**. CI success does not remove the external hosting, authenticated browser acceptance, live Firebase, Gemini entitlement, and automated media-provider gates. PR #1 remains Draft and unmerged; `main` remains untouched.
