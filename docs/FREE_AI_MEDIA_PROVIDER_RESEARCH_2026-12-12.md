# Free AI media provider research — 2026-12-12

## Verified from official Google documentation

- Gemini 3.8 Flash TTS (`gemini-3.8-flash-tts`) and Gemini 3.8 Flash-Lite TTS (`gemini-3.8-flash-lite-tts`) are documented TTS models. The official pricing page lists standard input and audio output as free of charge on the Free tier. This is a limited free tier, not a guarantee of quota or access for every Google account/project.
- The official TTS guide documents single-speaker and multi-speaker audio generation, style annotations, and WAV output using the JavaScript `@google/genai` SDK and the v1beta Interactions API.
- The published supported-language documentation retrieved during this review did not contain an Urdu entry. Therefore Dastaan Studio must not claim Urdu TTS is supported until an actual Urdu-script sample is generated and reviewed. The provider registry labels Gemini TTS as a candidate only; it remains disconnected.
- Google pricing marks current Gemini image-generation models and Veo video generation as unavailable on the Free tier. Do not route image/video generation through these models under the strict $0 constraint.

## Dastaan Studio implementation status

- The provider registry now recognizes `gemini-3.8-flash-tts` as a free-tier TTS candidate when a Gemini key is configured, without claiming it is connected or Urdu-compatible.
- No TTS endpoint/job route or audio generation workflow is enabled by this registry change. Real account access, Urdu pronunciation, multi-speaker voice consistency across separate calls, output integrity, and quota behavior remain untested.
- Character identity locking and reference binding remain separate from voice identity. Stable speaker IDs in the app do not prove that a cloud TTS model preserves the same voice timbre across separate requests.
- Automated image/video generation remains unavailable in Free Mode based on the reviewed Google pricing table. Manual authorized image/audio/video uploads remain the fallback.

## Safe next implementation gate

Before enabling TTS in the UI:
1. Add a server-side diagnostic using the documented Gemini 3.8 TTS Interactions API and a strict timeout/response-size cap.
2. Generate a short Urdu-script acceptance sample only when a server Gemini key is configured; do not ask the user to paste secrets into chat.
3. Validate returned WAV container/header, non-empty audio, duration bounds, and safe storage ownership.
4. Have a human review Urdu pronunciation and compare repeated samples for voice identity drift.
5. Keep the feature disabled unless all checks pass; never silently fall back to paid models.

## Official references

- Gemini Developer API pricing: https://ai.google.dev/gemini-api/docs/pricing
- Gemini speech generation guide: https://ai.google.dev/gemini-api/docs/speech-generation
- Gemini model documentation: https://ai.google.dev/gemini-api/docs/models

Research date: 2026-12-12. Pricing, supported models, language coverage, and account-level eligibility can change.
