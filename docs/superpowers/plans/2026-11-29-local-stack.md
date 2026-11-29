# Local Fuel Dash Stack Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement task by task.

**Goal:** Ship Fuel Dash 1.2.1 as an Appwrite-free SQLite/PaddleOCR Portainer stack with homelab Git updates.
**Architecture:** Next.js owns SQLite, sessions and files. A private CPU OCR service returns text; durable app jobs extract and review fuel fields. A host-side updater builds exact Git commits locally and deploys through Portainer.
**Tech Stack:** Next.js, Node 22 node:sqlite, Python/PaddleOCR, Docker Compose, Portainer API.
**Spec:** docs/superpowers/specs/2026-11-29-local-portainer-migration-design.md

## Global Constraints
- Local deployment only; no Appwrite or OpenAI runtime, no external image registry.
- Preserve original dirty work and Appwrite branch; import original export read-only.
- SQLite and files in named volumes, private OCR network, initial manual confirmation.
- Version 1.2.1 plus exact Git revision; no credentials in Git or images.

## Review Focus
- Cross-user receipt/log/job access must return 404 and never leak content.
- Crashes/retries must not duplicate logs or erase confirmed corrections.
- German decimals, non-fuel items and missing fields must not invent totals.
- Import restart and missing/corrupted files must fail safely without partial published data.
- Git source-only changes must rebuild automatically and retain durable data.

### Task 1: Persistence, local sessions and import
**Files:** local/store.ts, local/auth.ts, scripts/manage.ts, scripts/import.ts, local/core.test.ts; src/lib/types.ts.
**Interfaces:** Store owns users, sessions, cars, logs, receipts and jobs; list/get/put with explicit owner. Auth returns safe user and hashed session. Import consumes preserved export and produces a reconciliation manifest.
- [x] Write tests for password/session ownership, SQLite persistence, idempotent import and missing files; run with tsx/node test and observe missing implementation failures.
- [x] Implement Node SQLite migrations and transactions, scrypt sessions, strict owner reads and export import.
- [x] Run focused suite, check reconciled counts on a temporary database and commit.

### Task 2: API and client migration
**Files:** src/app/api/[...path]/route.ts, src/lib/server/{auth,cars,fuel}.ts, src/lib/client.ts, login/settings/dashboard/OCR components; remove legacy services/function.
**Interfaces:** Preserve existing cars/logs/summary/export contracts and $id UI identifiers; replace SDK uploads with owned multipart API. Add OCR review confirmation endpoint.
- [x] Write API tests for origin/auth/ownership and confirmation idempotency; observe failures.
- [x] Implement local endpoints, receipt limits, profile/password/logout, local summaries and client calls.
- [x] Implement editable OCR review/manual entry; run tests, lint/build and commit.

### Task 3: OCR worker and durable jobs
**Files:** ocr/{Dockerfile,requirements.txt,server.py}, local/{parser,jobs}.ts and tests.
**Interfaces:** Worker accepts image/PDF bytes over internal HTTP, returns lines/boxes/confidences. App leases SQLite jobs and stores proposals, never auto-publishes logs.
- [x] Write parser/job tests for German units, mixed purchases, missing fields, leases/retries and duplicates; observe failures.
- [x] Implement bounded CPU OCR with provisioned models, deterministic extraction, durable bounded retry and restart recovery.
- [x] Run tests and actual receipt evaluation, record limitations and commit.

### Task 4: Local build, backup and automatic Portainer deployment
**Files:** Dockerfile, compose.yaml, .dockerignore, deploy/{updater.py,Dockerfile}, scripts/backup.ts, README.md, docs/verification.md.
**Interfaces:** Private Git deploy credential stays in host runtime secret, updater polls main and builds local commit-tagged images then updates only fuel-dash stack. App health reports version/revision. Backup pairs SQLite snapshot with receipts.
- [x] Test updater changed-source/retry behavior and backup restore before implementing.
- [x] Build and test app/OCR images, inspect host workloads, provision stack/import/bootstrap access, then push verified main and preserved branch.
- [x] Configure local-only updater, prove source-only main commit triggers rebuild/stack update without manual intervention.
- [x] Verify login/dashboard/upload/review/export/restart/restore on deployed stack; record actual checks and commit/tag release.

## Execution ledger
- Approved design and explicit user instruction authorize implementation, Git pushes and stack deployment; no repeated approval pause.
- Existing checkout main explicitly requested; reuse it without a new worktree. Original changes archived in 053e4b7 and applied to main c1d6a3f. .idea/markdown.xml remains untouched/untracked.
- ProjectAtlas init failed because its service is bound to nonexistent Stasis root despite explicit project_path; use targeted rg/source fallback.

- Task 1/2/3 core: implemented and tests green (ownership, passwords, parser, importer, durable job leases). Actual export reconciled 1 user, 33 rows, 35 files locally. UI production build passed.
- Ruling: separate trusted updater stack gets the Docker socket and runtime-only Portainer credential, since source builds require host control; the app and OCR never receive either. Repository is public, so no GitHub credential is needed.
- Task 4: backup snapshot/restore test and updater unit tests pass; app production build and lint pass. Homelab image builds in progress, actual deployment verification pending. No live data or API key is staged.
- Final review fixes: concurrent confirmations now re-read under SQLite transaction; concurrent receipt publication rechecks state and uses immutable atomic/fsynced blobs; interrupted replacement leaves original review accessible. Regression tests observed failing then green.
- Final review fixes: decimal-dot unit prices preserved, uncorroborated overall totals withheld; unknown schema versions refused; incomplete table exports rejected; exact revision + app/OCR health required; Compose project pinned to fuel-dash; automatic schema-incompatible updates refused before cutover.
- Ruling: three exported receipts contain permissions for a user absent from this project's user export. Their explicit fuel-log owners match the sole exported account, so import uses those row owners and reports staleFilePermissions=3; it never creates or grants access to the stale identity.

- Ruling: actual homelab CPU is Intel Celeron J3455 without AVX. PaddlePaddle 3.2.0 model initialization exited 132 (illegal instruction). Use PaddleOCR 3.7.0 with ONNX Runtime 1.23.2 and explicit existing v5 Latin models instead; still fully local and CPU-only. Verify actual inference before deployment.
- Build issue: pnpm 10 isolated clean install did not hoist transitive ESLint plugins that pnpm 12 had exposed locally. Declare ESLint plugins explicitly and verify a clean target build.

- Deployment: Portainer stack 70 (fuel-dash) serves version 1.2.1 / 3f8387800d1a on LAN port 5482. Imported 1 user, 1 car, 30 logs, 2 legacy jobs and 35 receipts. Actual LAN browser charts/login passed; restart retained session/data. Homelab backup restored into fresh volumes and verified all 35 hashes + SQLite integrity.
- Current cloud read comparison returned HTTP 403. No later cloud data was verified; migration scope remains the specified October 31 export.

- Offline homelab OCR smoke succeeded: 46.09 seconds, 55 lines, 3/5 proposed fields; confirmation, duplicate merge, ownership denial, exports and password/logout/login passed. Temporary QA data removed. Updater stack 71 cloned/fetched main; automatic source-change rollout is next.

- Task 4 complete: source-only main push automatically built, backed up and deployed af998deaa274; full post-update data/hash/integrity reconciliation passed. Final browser review-link check and live profile/car CRUD passed. Homebrew Node26 used after user correction; both task-owned browser daemons closed.
- Final review: all critical/important findings addressed with regression tests; no deferred minor code findings. Accuracy benchmarking with labeled receipts remains an explicitly documented validation limit, not a passed check.
