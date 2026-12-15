# Student Access & Course Sharing V1

## Scope
A teacher can publish one linked exercise, one lesson, selected lessons, or an entire course. Publish an explicit snapshot of selected patterns and authorized media only; teacher library data stays local. Re-publication is explicit so later teacher edits do not silently change a shared lesson.

## Teacher experience
Add Share to exercise, lesson and course menus. Default: password-protected, 30 days, notation/playback enabled, video and audio enabled with separate switches, tempo/loop, mixer and drum detection enabled, no editing/export. Teacher can list and revoke links and rotate passwords. Optional account-based individual access is V2.

## Server requirements (not implemented)
- Authenticate teacher for all publication, upload, management and revocation actions. Do not rely on an unprotected local teacher route.
- Use private object storage for audio/video and a database for share manifests, scope, expiry, revocation and password verifier. Upload large media directly to storage using short-lived narrowly scoped authorization; do not send 100 MB files through serverless request bodies.
- Generate cryptographically random opaque share IDs. Hash passwords with a memory-hard password KDF, salted; never store plaintext passwords or embed them in links. Rate-limit password checks; issue a short-lived secure HttpOnly session cookie on successful unlock.
- Authorize each manifest and media request server-side; enforce expiry, revocation and permissions. Use short-lived authorized media access (or authenticated streaming with Range support). Document that already downloaded media cannot be recalled and screenshots/recording cannot be fully prevented.
- Student route is separate from teacher application and does not write to teacher localStorage or IndexedDB. Reuse playback with read-only mode; pass only authorized content and session. Permissions are enforced both in server payload and player UI. No direct navigation into teacher library, no MIDI/PDF export in V1. No raw private storage URLs or credentials in student bundle.
- Student microphone detection requires explicit microphone permission and should remain local by default. No progress/identity collection until the account/consent design is approved.
- Exclude auth and private manifests/media from service-worker caching; use no-store responses.

## Verification gates
1. Sharing a single exercise returns only that exercise and allowed media.
2. Wrong password, expired/revoked link, unrelated media ID and unauthorized teacher request are rejected.
3. Video-disabled share does not expose its video file, name or URL.
4. Student controls never write to teacher records. Audio/MIDI/video sync, loop and tempo verified on iPad.
5. Existing course and project storage keys, score layout and backups remain unchanged.
6. Preview build and security tests pass before promoting to production.

## Current status
`src/studentShare.ts` implements local scope selection and media filtering only. No public link, password authentication, cloud uploads, access manager or student route is active. A backend provider and the existing deployment target must be configured before enabling sharing. No paid services have been provisioned.
