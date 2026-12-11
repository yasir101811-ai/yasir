# Upload validation

The authenticated story extraction and manual asset upload endpoints now use strict base64 decoding rather than Node's permissive decoder. Invalid characters, missing padding, empty payloads, and malformed data URLs are rejected.

The manual upload endpoint accepts only the explicit image, audio, video, document, and text MIME types listed in `server/uploadValidation.ts`. The server also checks file signatures for common formats (PNG, JPEG, WebP, WAV, MP3, OGG, WebM, MP4, PDF, and ZIP-based DOCX) and rejects obvious content-type mismatches.

Story-file MIME is inferred from `.txt`, `.pdf`, or `.docx` when the browser reports `application/octet-stream`, then checked against the actual file signature before extraction.

These checks reduce malformed uploads and trivial MIME spoofing. They are not a malware scanner, deep media decoder, DOCX package validator, or cloud-storage durability guarantee. Uploaded files still reside on local server disk and require a durable storage decision before production deployment.
