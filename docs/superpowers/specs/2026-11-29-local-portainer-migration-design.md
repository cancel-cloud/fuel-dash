# Fuel Dash 1.2.1: local Portainer migration

Status: approved for end-to-end implementation, Git publishing and Portainer stack deployment. Date: 2026-11-29.

## Intent and agreed decisions

Replace Appwrite Cloud because student credits are ending. Run Fuel Dash exclusively on the user's homelab, deployed through Portainer from GitHub main with images built locally. User selected SQLite, complete removal of Appwrite, and PaddleOCR as the initial fully local receipt engine. No hosted application, image registry, cloud inference or Appwrite installation is required. GitHub remains the source repository. Dependency/model downloads at build/setup time are allowed; private data and receipt processing remain local.

Release target is Fuel Dash 1.2.1. Verified Portainer 2.39.1 connects directly to a standalone Linux x86_64 Docker socket, with 4 CPUs and approximately 15.3 GiB total RAM. GPU availability is not assumed. These are total resources, not measured free capacity.

## Approaches

User chose SQLite over a PostgreSQL service to keep personal deployment and backups simple. User approved PaddleOCR after considering Tesseract and Docling. PaddleOCR will be a CPU worker; Tesseract is an evaluation baseline, and Docling or a local VLM are deferred unless measured failures justify them. No receipt accuracy benchmark has yet been performed. See ../../research/2026-11-29-local-receipt-parsing.md for sources and evaluation requirements.

## Application and persistence

Retain the Next.js dashboard and existing user-facing capabilities: accounts, cars, fuel logs, filters/charts, receipt uploads/downloads, OCR issue review/retry/duplicate resolution, CSV and receipt ZIP export, profile/password settings. Replace cloud-generated insights with deterministic summaries of local data. Preserve existing dirty UI/business improvements after reviewing their diffs; never discard them or commit editor files inadvertently.

Use SQLite with versioned migrations, foreign keys, transactions, busy timeout and WAL on a local Docker volume. Persist users, hashed sessions, cars, fuel logs, receipts, OCR jobs/results and schema version. Keep receipt blobs under generated identifiers in a separate named local volume. Preserve source IDs, owner relationships and original timestamps during migration where possible. Use explicit decimal scaling/integer units for money, volume and unit price rather than binary floating point for accounting checks. Builder chooses library and exact schema with focused tests.

Only the app writes the database; worker receives bounded jobs and returns OCR results over a private Compose network. It has no database or Docker socket access. App persists jobs, leases and attempts in SQLite and dispatches one at a time initially. Restart recovery requeues expired work, bounded retry avoids loops, and idempotent completion cannot create duplicate logs. Worker needs no host-published port. Backpressure, file size/page count, image dimensions and execution limits protect the shared host.

## Local authentication

Keep multi-user ownership isolation and pre-created accounts; no public signup. Use a maintained password hash implementation (scrypt or Argon2id), random opaque server sessions stored as hashes, HttpOnly cookies, same-site controls, origin checks on writes and login rate limits. No Appwrite JWT bridge remains. Seed the first administrator via a one-time local CLI command, with interactive password input or protected runtime secret; never bake credentials into images or Git. Provide a local password-reset CLI. Exported passwords are unavailable, so imported users require new passwords; reset sessions on migration. LAN access remains authenticated. Support HTTP on a trusted LAN initially with explicit cookie configuration; HTTPS through the user's reverse proxy can enable Secure cookies without changing the database.

## Receipt pipeline

Upload authenticates ownership, validates and stores the original, computes SHA256, and creates a durable job. Render supported PDFs locally with bounded pages; support the existing image upload workflow and normalize supported image formats locally. A pinned Python/PaddleOCR worker uses explicit German-capable Latin recognition and mobile detection models, provisioned at image build/setup with artifact hashes. Pin compatible Python dependencies and model versions rather than following changing defaults. Runtime receipt processing must succeed without internet. Initial candidate: PaddleOCR 3.3.0 / PP-OCRv5 mobile detector / Latin PP-OCRv5 recognizer; verify compatibility during implementation.

Keep OCR text, bounding boxes/scores, extracted candidates, evidence and corrected values distinct. Parse German decimal commas/dates, liters, unit price, fuel subtotal, station and currency using deterministic rules. Check liters × unit price against the fuel subtotal with rounding tolerance; other purchased items must not silently become fuel spend. Missing or conflicting fields remain unknown. Initially require confirmation of proposed values before creating a final log; allow manual entry even when OCR fails. Retry must not overwrite user corrections. Preserve and adapt existing duplicate/replace/merge workflows and imported final logs.

Remove OpenAI calls and keys, including the insights endpoint's cloud call. No automatic cloud fallback. Evaluate Paddle against Tesseract on private, manually labeled local samples covering varied stations and image quality; report per-field mistakes, incorrect totals, review rate, cold/warm latency and peak resources. OCR confidence alone is not a calibrated field-correctness probability.

## One-time export import

Build an explicit, offline, idempotent importer for the verified October 31 CarFuelTracker export (33 rows over three tables and 35 storage files reported at export time). It reads a user-supplied local directory mounted only for import; never add exported data or configuration secrets to Git or an image build context. Map actual table schemas and owner/file references from the export, verify file checksums and counts, and produce a sanitized reconciliation report. Do not import obsolete service credentials. Keep original export untouched. Import first into a fresh local database and refuse conflicting existing content unless an explicit, safe resume mode applies. Missing references or files are reported rather than fabricated. The initial importer targets this October 31 snapshot; it is not proof of current cloud contents. Before deployment/cutover, establish with the user whether later entries exist or a newer export is available. If newer cloud records are found, pause cutover for an explicit include/exclude decision and reconciliation. Do not delete or disable the cloud instance. Local development and importer validation can proceed against the preserved snapshot.

## Git preservation and releases

Local branch appwrite-implementation currently points to the committed main baseline 1baea80. It does not yet include existing dirty files. Before removing Appwrite, review dirty tracked code/tests, save an exact local patch/file snapshot outside Git for recovery, and preserve the relevant Appwrite implementation changes in a dedicated commit on that archive branch without editor artifacts or secrets. Do not reset main or rewrite shared history. Main continues forward with the local implementation. Branch mechanics are left to the builder, preserving both dirty work and current history.

Version package metadata as 1.2.1 for the first verified local release, with OCI version/revision labels and runtime version/commit display. Use immutable local image tags combining version and commit; moving main alone is not a release identity. Create a v1.2.1 Git tag only after checks pass, checking first for existing tags. Preserve prior image IDs and database backups for rollback. Do not assume an older binary can read a migrated database.

## Compose and Portainer deployment

Provide a multistage standalone Next.js Dockerfile, CPU OCR Dockerfile, root compose.yaml, strict .dockerignore, persistent named volumes, health checks, restart policies and resource limits. Secrets are supplied at runtime. No Appwrite services, SDK packages, env names or runtime calls remain; a standalone legacy-export import format is the sole intentional compatibility boundary.

Portainer fetches Git main and builds on its local Docker endpoint. Verify actual initial build and a source-only update before claiming Git redeployment rebuilds images. Portainer's normal pull/redeploy controls must not be represented as a guaranteed rebuild. If its Git-stack operation does not rebuild source reliably, use a small explicit homelab build-and-deploy command/job: fetch an exact main commit, build locally with immutable tags, then update the Portainer-managed stack with those local image tags. Keep the same Compose definitions and no external registry. This operational fallback is an assistant proposal, to be documented with observed behavior; do not deploy a Docker-socket-enabled in-app updater.

Select a free LAN port after checking existing workloads. No router forwarding, public ingress, DNS changes or unrelated stack changes. Configure only the new Fuel Dash stack. Keep volumes out of the temporary Git clone. Record clone/build/update/version steps and a manual rollback procedure. Deployment approval comes after the tested artifacts and import reconciliation are reviewable.

## Backups and acceptance

Back up SQLite using its online backup API or a documented paused-writer procedure, plus receipts and a manifest; do not blindly copy only a live WAL database file. Take a pre-migration backup. A clean restore into a separate volume must retain users, relationships, logs and downloadable receipts. Version rollback with incompatible migrations requires restoring its paired backup, with the resulting loss of post-backup writes clearly identified.

Acceptance: pnpm lint and production build; focused tests for authentication/ownership, local receipt parsing, job recovery/deduplication, import idempotency and monetary checks; Docker build and health checks; local end-to-end login, upload/review/save, charts, settings and exports; no runtime Appwrite/OpenAI traffic or SDKs; offline worker processing; host resource measurements; verified Git source-change rebuild, release identity, import reconciliation and backup restore. Preserve existing tests and verify their intended assertions survive migration. A check that cannot run is documented as pending, never passed by assumption.

## Builder decisions and exclusions

Builder chooses exact libraries, schema details, model artifact pins, tolerances after fixture review, resource limits after measurement, free host port and deployment automation mechanics within these constraints. UI redesign, general document archive features, public hosting, GPU/VLM requirement, Kubernetes/Swarm and external registries are excluded. Keep credentials out of docs, logs, commits and image layers. No existing homelab workloads are removed or modified.
