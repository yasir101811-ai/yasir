# Character identity and continuity lock

Dastaan Studio uses persistent character records as the canonical identity source for story planning.

## Locked fields

When `continuityLocked=true`, Firestore rules reject updates to the character's identity and reference fields. This includes the permanent character code, name/role, age appearance, appearance notes, facial features, hairstyle, hair colour, body build, identifying traits, wardrobe profile, speaking style, voice profile/tone/delivery/provider reference, consent marker, primary reference asset ID/hash/name.

Narrative fields such as relationships and character development remain editable. The lock itself can be turned off by the project owner; identity fields can then be edited intentionally and locked again.

Additional angle references are append-only while locked. Existing reference IDs cannot be removed or replaced. The primary reference remains immutable until the character is deliberately unlocked.

## AI job context

AI job payloads include the registered age, face, hair, build, identifying traits, wardrobe profile, speaking style, voice profile and reference asset IDs/hashes. The common character sheet is included in full-story analysis, episode planning, story outline, scene breakdown/prompt synthesis, Urdu dialogue and continuity audit jobs.

Prompts explicitly instruct the model to:
- reuse exact permanent character codes;
- preserve the same locked age appearance, face, hair, build and identifying traits in every scene and episode;
- preserve voice identity and reference identifiers;
- avoid redesigning, renaming, duplicating, ageing or inventing alternate versions;
- treat missing physical traits as unknown rather than inventing them.

## Name-to-photo scene binding

Every generated episode-plan and scene-breakdown record receives a `characterReferenceBindings` list. Bindings are resolved only by the permanent character code and carry the registered display name, primary reference asset ID and SHA-256, extra angle asset IDs, and lock state. Scene names alone are never used to guess which person's photo belongs to the scene. Missing or unknown registry entries produce continuity warnings rather than silently borrowing another character's photo.

This makes the exact registered photo references available on each scene record and exportable with its production metadata. It does not yet make a video/image model consume those files: actual frame-level face matching remains blocked until a connected image/video provider supports reference-image conditioning and passes end-to-end tests.

## Reference asset integrity

The primary reference preview is checked against the SHA-256 checksum stored on the locked character record before the browser displays it. If the downloaded bytes do not match, the preview is withheld and an integrity warning is shown. Additional angle assets are still identified by their asset IDs; per-angle checksums are not yet stored on the character record.

## Verification boundary

Firestore Emulator tests exercise denied edits to locked face, hairstyle and primary reference checksum, permitted narrative development edits, permitted append-only angle additions, and denied angle removal.

These are data-security and prompt-context safeguards. They do not prove that a future image/video model will visually reproduce the same person across generated frames. Actual visual identity still requires a connected generation provider, reference-image conditioning support, and end-to-end generation acceptance tests.
