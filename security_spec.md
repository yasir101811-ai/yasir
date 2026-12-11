# Security Specification — Dastaan Studio (Firestore Rules)

## 1. Data Invariants
1. **User Profile Privacy**: `/users/{userId}` contains user email and quota counters and is readable/writable strictly by `request.auth.uid == userId` with verified email (`request.auth.token.email_verified == true`), and `role` is immutable `'creator'` (self-assigned admin privilege escalation is forbidden).
2. **Project Ownership**: Every `/projects/{projectId}` document belongs to `ownerId == request.auth.uid`, validated via `isValidId(projectId)` and `isValidProject(incoming())`.
3. **Master Gate Subcollection Isolation**: Every `/projects/{projectId}/characters/{characterId}`, `/episodes/{episodeId}`, `/assets/{assetId}`, and `/exports/{exportId}` document validates parent project existence and ownership via `get(/databases/$(database)/documents/projects/$(projectId)).data.ownerId == request.auth.uid`.
4. **Free-Mode Model Enforcement**: Episode `aiModelUsed` is strictly constrained to `['manual', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']` and Job `model` is strictly constrained to `['gemini-4-hydrogen', 'gemini-3.5-flash-lite']` with `estimatedCostUsd == 0`.
5. **Character Identity Continuity Lock**: When `existing().continuityLocked == true`, `permanentCharacterCode`, `voiceProfileName`, `voiceProviderRef`, and `referenceAssetHash` cannot be silently mutated without explicitly unlocking (`continuityLocked == false`) first.
6. **Temporal & Immutable Integrity**: `createdAt == request.time` on create; `createdAt`, `id`, `ownerId`, and `projectId` are immutable on update; `updatedAt == request.time` on update.

## 2. Dirty Dozen Attack Payloads
1. Shadow Field Injection on Project Create (`isAdmin: true` ghost key) -> DENIED (`keys().hasOnly(...)`)
2. Unverified Email Write Attempt (`email_verified: false`) -> DENIED
3. Cross-Tenant Project Read (`ownerId != request.auth.uid`) -> DENIED
4. Unbounded List Query Scraping (`projects` without owner filter) -> DENIED (`resource.data.ownerId == request.auth.uid`)
5. Self-Assigned Admin Role in User Profile (`role: 'admin'`) -> DENIED (`role == 'creator'`)
6. Path ID Poisoning (`projectId` > 128 chars or containing `../`) -> DENIED (`isValidId`)
7. Subcollection Orphan Write (creating episode for non-existent or foreign `projectId`) -> DENIED (Master Gate `get()`)
8. Paid Model Injection in Job (`model: 'gemini-omni-1.2-flash'`) -> DENIED (`model in ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']`)
9. Non-Zero Cost Injection in Job (`estimatedCostUsd: 5.0`) -> DENIED (`estimatedCostUsd == 0`)
10. Locked Character Voice/ID Silent Overwrite (`continuityLocked == true` while changing `voiceProfileName`) -> DENIED
11. Terminal Completed Job Tampering (updating `jobs/{jobId}` when `existing().status == 'completed'`) -> DENIED
12. Fake Timestamp Forgery (`createdAt` != `request.time`) -> DENIED
