# Fuel Dash 1.2.1 verification

Date: 2026-11-29. Deployment target: standalone Docker managed by Portainer on the user's LAN. This file records observed checks; pending items are not completed claims.

## Source and migration

- Former committed implementation plus pre-existing local improvements preserved and pushed on `appwrite-implementation` (053e4b7).
- Local rewrite pushed on `main`; release image identifiers combine package version with the exact Git commit. No force push or history reset.
- Original dirty changes backed up outside the repo before archiving. `.idea/markdown.xml` remains untouched/untracked.
- October 31 CarFuelTracker export reconciled: 1 user, 1 car, 30 fuel logs, 2 OCR jobs, 35 original files. Checksum manifest verified for imported files. Same-export repeat is idempotent; incomplete tables/references/files fail before record publication.
- Three file permission entries reference an identity absent from this project export; explicit log ownership identifies the sole exported user. Import reports this and assigns no access to the stale identity.
- Passwords were not exported. A new temporary local password was generated and saved in a private file outside Git. No cloud instance was deleted or disabled. Later entries are outside the October 31 snapshot.

## Automated and local production checks

- Vitest: 18 passing tests across SQLite persistence/ownership, password/session hashing and expiry, German parsing/mixed totals, schema downgrade refusal, import completeness/idempotency, immutable upload races, concurrent confirmation idempotency, job leases/stale completion and imported-file hash duplicates, backup restore.
- Existing Node regression suite: 4 passing tests retained for first-car filtering and UI overflow/theme fixes.
- Controller Python suite: 7 passing tests including source identity, Compose project volume names, stale-revision health rejection, build-failure retention and schema-change refusal.
- `pnpm lint`: clean. `pnpm build`: successful production build. Node 22 reports its expected experimental SQLite warning.
- Fresh target-image build caught transitive ESLint plugin resolution hidden by the prior local install; plugins are now explicit dependencies, with pnpm pinned to 10.28.2.
- Playwright against the local production build restored from a real backup: login reaches dashboard; two chart wrappers and fuel table rendered; profile/password/car/session controls present. CSV returned 200 with 31 lines; receipt ZIP returned 200 with 95,485,137 bytes.
- SQLite online snapshot plus receipt copy restored into a separate directory and served independently. Live WAL files were not copied as the backup procedure.

## CPU compatibility

- Actual host: Intel Celeron J3455, four CPUs, approximately 15.3 GiB RAM, SSE4.2 and no AVX; no exposed NVIDIA runtime.
- PaddlePaddle 3.2.0 model initialization exited 132 (illegal instruction). This build is not deployed.
- Switched to PaddleOCR 3.7.0 / PaddleX 3.7.2 / ONNX Runtime 1.23.2 with explicit PP-OCRv5 mobile detector and Latin recognizer, CPUExecutionProvider, two intra-op threads and one inter-op thread. Model initialization and actual receipt inference succeeded on this host. The deployed worker is attached only to the internal parsing network.
- All receipts require review before publication. No receipt accuracy percentage is claimed; imported historical fields are not a manually labeled benchmark.

## Homelab rollout

- Application image built successfully on target with clean tests/lint/production build. Initial running source revision: `3f8387800d1af0148fc8d3a53dd2bad5d170945f`.
- Created Portainer application stack `fuel-dash` (ID 70), bound only to the selected LAN interface on port 5482. No unrelated stack configuration changed.
- Transferred the imported SQLite database and 35 original receipts into named volumes; verified 1 user, 1 car, 30 logs, 2 legacy jobs and 35 receipt records.
- Playwright logged into the actual LAN instance: dashboard shows 30 rows, two charts and the exact expected health revision.
- Created a backup in the homelab backup volume. Restored into separate temporary Docker volumes: 1 user, 30 logs, all 35 SHA256 file checks and SQLite integrity_check=ok. Removed only these temporary restore volumes after verification.

- ONNX worker image built and deployed; app and OCR both healthy. OCR network inspected as internal-only.
- Created separate Portainer management stack `fuel-dash-updater` (ID 71), with reviewed controller image checksum verified and private runtime configuration provisioned outside Git. It cloned/fetched GitHub main successfully.
- Live temporary-account test: login and cross-user receipt denial passed; actual receipt produced 55 recognized lines and 3 of 5 proposed fields, reaching review in 46.09 seconds. This is one unlabelled smoke sample, not an accuracy benchmark.
- Manual confirmation was idempotent; retry on a confirmed job was refused. Uploading identical bytes detected a duplicate and merging retained one final log. CSV/ZIP exports, password change and logout/login passed.
- Removed only the temporary QA account, its records and its uploaded copies after the test.
- Observed worker memory during inference approximately 1.6 GiB (includes file cache), within its 3 GiB limit; app approximately 80 MiB at that observation. These are sampled observations, not peak resource benchmarks.

- Automatic update proved by pushing source commit `af998deaa274beb8f897a458401794e94fe9e215`: controller fetched main, built locally, ran tests/lint/production build, created a backup, updated stack 70 through Portainer and recorded the exact healthy revision. No manual deployment action was used for that update.
- First controller-driven build took approximately 532 seconds including cache warm-up. OCR image was reused because its source tree was unchanged. No later-build timing guarantee is implied.
- After that automatic update: 1 user, 1 car, 30 logs, 2 original jobs, 35 receipt records and 35 files on disk. All 35 stored SHA256 hashes match and SQLite integrity_check=ok.
- Post-update Chrome check: 30 table rows, two charts, new Review receipts link navigates to the review page and queue controls render. This verification daemon used Homebrew Node v26.13.0 and was closed afterward.
- Additional temporary-account live checks passed profile/name/email change with password verification, login using the new email, and car create/edit/delete. Removed the temporary account afterward.
- Remaining limitation: OCR was smoke-tested on one real receipt, not evaluated against a manually labeled corpus or benchmarked against Tesseract. It proposed 3 of 5 fields in that sample; every receipt therefore continues to require review. The source snapshot is October 31; newer cloud data remains unverified (403).
- The final evidence-only commit is also deployed by the same watcher. Its exact live revision is observable through `/api/health` and the updater's private deployed-state file; the release Git tag points to that final evidence commit. App restart verified: the authenticated browser session persisted, with 30 table rows and two charts after reload. A read-only comparison against the original cloud configuration returned HTTP 403; newer cloud data could not be verified, so the imported scope remains the October 31 export.

## Local Node correction

The Playwright CLI originally resolved Node through the existing `~/.local/bin/node` symlink to the Hermes runtime. On the user’s instruction, stopped that task-owned daemon (PID 5622) and explicitly selected Homebrew Node v26.13.0 through a task-local PATH for all remaining local commands. No global shell configuration or symlinks were changed. Tests, lint and production build pass under Homebrew Node; the Docker application continues to use the official Node 22 image.

## 1.2.2 extraction follow-up

The 1.2.1 one-receipt smoke test above was insufficient to establish extraction quality. The parser fixes, local Tesseract fallback, independent readings of twelve receipts, host fault injection and current limitations are recorded in [the November 30 validation report](ocr-validation-2026-11-30.md).
