# Urdu voice-engine candidate: Nawa

Status: research candidate only. This document does not enable speech generation or claim production readiness.

## Why Nawa is the current local candidate

The upstream Nawa repository and model card currently describe:
- MIT-licensed Nawa code and model.
- Offline CPU inference through ONNX Runtime.
- Two base speakers (male and female), adjustable speaking pace, 22.05 kHz mono output.
- Small model exports (8.6 MB INT8; 12.4 MB FP16; 20.3 MB FP32).
- Urdu-only grapheme input; Latin-script English is skipped.
- Reported held-out and FLEURS results are author-reported and need independent listening validation.

References:
- https://github.com/mwzkhalil/nawa-tts
- https://huggingface.co/mahwizzzz/Nawa-TTS

## Integration blockers

1. The project currently has no Python runtime/service contract for Nawa and no pinned ONNX model artifact.
2. Upstream package dependencies include NumPy, ONNX Runtime, SoundFile, and Hugging Face Hub. Their exact transitive licenses and install/runtime compatibility must be audited and pinned before bundling.
3. Two base speakers do not meet the product requirement for 8–10 distinct persistent character identities. Pitch/pace manipulation must not be presented as genuinely different identities without listening tests.
4. The upstream model card reports limitations with formal/religious-domain bias, unwritten short vowels, and Latin-script code-switching. Real Pakistani dialogue needs a native-speaker test set.
5. Model output must be checked for deterministic speaker consistency, valid mono WAV metadata, long-input chunking, cancellation, resource bounds, and CPU latency on the actual free deployment target.
6. Keep the provider policy disabled until all gates below pass. Do not add a paid or hosted inference dependency.

## Required acceptance gates

- [ ] Pin upstream source revision, model revision, hashes, and MIT notices.
- [ ] Audit every runtime and transitive dependency license; produce an SBOM.
- [ ] Build a reproducible local CPU runtime without cloud inference or billing.
- [ ] Generate a WAV from native Urdu script and verify its sample rate, channel count, encoding, duration, and non-silence.
- [ ] Have multiple native Pakistani Urdu listeners assess pronunciation, naturalness, age presentation, and dialogue emotion.
- [ ] Test common English code-switching and define a safe text-normalisation policy; do not silently drop words.
- [ ] Validate 8–10 stable character profiles across multiple scenes and episodes. If Nawa cannot provide genuinely distinct identities, keep the limitation explicit and do not mark the requirement complete.
- [ ] Benchmark a 15–20 minute dialogue workload on the actual free host, including memory and CPU limits.
- [ ] Add authenticated generation, owner-scoped persistence, playback, retries, and quota protections only after the model passes the gates.
- [ ] Keep speech generation unavailable in Free Mode until the complete no-cost path is verified.

## Product constraints

No music, songs, soundtrack, or subtitles are part of this voice-engine work. Dialogue audio only; optional natural environmental sound is a separate future capability. Never enable paid APIs, billing, paid hosting, or a credit-card requirement.
