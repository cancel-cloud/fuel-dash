# Local release checks

- [x] Full tests, lint and production build pass.
- [x] Application and CPU OCR images build on the target host.
- [x] Private import checksums, owners, references and counts reconcile.
- [x] Local login, logout, profile/password and cross-user denial verified.
- [x] Upload, offline OCR, correction, confirmation and duplicate handling verified.
- [x] Charts, CSV and receipt ZIP work against imported data.
- [x] Stack restart preserves data; backup restores into fresh volumes.
- [x] Push to main triggers a local rebuild and healthy stack update without manual deployment.
- [x] `/api/health` identifies the exact deployed source revision.

Record observed results and remaining limitations in `docs/verification.md`.
