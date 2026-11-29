# Local release checks

- [ ] Full tests, lint and production build pass.
- [ ] Application and CPU OCR images build on the target host.
- [ ] Private import checksums, owners, references and counts reconcile.
- [ ] Local login, logout, profile/password and cross-user denial verified.
- [ ] Upload, offline OCR, correction, confirmation and duplicate handling verified.
- [ ] Charts, CSV and receipt ZIP work against imported data.
- [ ] Stack restart preserves data; backup restores into fresh volumes.
- [ ] Push to main triggers a local rebuild and healthy stack update without manual deployment.
- [ ] `/api/health` identifies the exact deployed source revision.

Record observed results and remaining limitations in `docs/verification.md`.
