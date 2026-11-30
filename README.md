# Fuel Dash 1.2.3

A private fuel dashboard running on your homelab: Next.js, SQLite, local receipt files and a CPU PaddleOCR/Tesseract worker. Receipt processing and storage stay local. Initial dependency/model downloads and GitHub source updates require internet; the running parser does not.

## Development

Node 22.13+ and pnpm 10.28.2:

```sh
corepack enable
pnpm install
pnpm dev
pnpm test
pnpm lint
pnpm build
```

Local state defaults to `data/fuel.sqlite` and `data/receipts`. Set `APP_ORIGIN=http://localhost:3000` when using that development address. Create a user with `pnpm manage create-user you@example.com`, providing a 12–128 character password on standard input, then end input. Passwords use salted scrypt; sessions are opaque HttpOnly cookies expiring after seven days. There is no public signup.

## Compose deployment

```sh
LAN_IP=127.0.0.1 APP_PORT=5482 APP_ORIGIN=http://127.0.0.1:5482 docker compose up --build -d
```

The app publishes one port; OCR has no published port and is attached only to an internal network. Named volumes hold SQLite, original receipts and backups. An admin creates/resets accounts using `node --import tsx scripts/manage.ts create-user EMAIL` or `password EMAIL` inside the app container; pass the password through standard input. Resetting a password revokes existing sessions. Use Settings to change your password normally.

Uploads accept JPEG, PNG, WebP and PDF (20 MiB maximum, five PDF pages, bounded image sizes). The local worker runs PaddleOCR and an independent Tesseract reader (English Latin model) entirely on the CPU. The app prefers a complete, arithmetically consistent reading, uses the second reader when the first is incomplete or contradictory, and clears conflicting numeric/date fields when both complete readers disagree. No missing number is invented from arithmetic. If the second reader fails, the review shows a warning; manual entry remains available. The app proposes fuel fields. The dashboard shows a persistent notice and a popup linking to **Receipt review** whenever receipts need attention, including failed OCR, possible duplicates and unfinished uploads. The review page highlights fields where readers disagree, shows both values, and lets you select or enter the correct value against the original image. Check/correct every field, then confirm. Failed OCR still allows manual field entry. Duplicate receipts can be attached to an existing log or explicitly kept. Original images remain in the named `receipts` volume after confirmation or replacement. Receipt review also offers **Download all saved originals**, which includes unlinked images and ignores dashboard filters. Each saved fuel log links to its originals, and completed jobs remain available in Receipt review. No receipt silently becomes a final fuel log. Insights are calculated from your owned local records.

## Automatic homelab updates

The deployed application stack is `fuel-dash`. Its separate trusted management stack, `fuel-dash-updater`, polls GitHub `main` every 60 seconds. It builds images **on the homelab**, runs application tests/lint/build as part of the image build, backs up the previous state and updates only `fuel-dash` through Portainer. Nothing is built or hosted in GitHub Actions; no image registry is needed. The public repository needs no Git credential.

Images use `<package-version>-<12-character-commit>` tags. `/api/health` reports the version and complete source revision. The OCR image is reused when its source tree is unchanged. Failed builds retain the current running release and retry; a failed post-deployment health check restores the previous Compose definition. The controller refuses a changed `fuelDashSchemaVersion` before building/deploying until an explicit migration is prepared. Automatic binary rollback is limited to the same schema version; it does not reverse schema changes.

`deploy/updater.py` is infrastructure, not part of the app runtime. Its management container has the host Docker socket and a read-only secret volume containing `/secrets/config.json`; only this controller receives the Portainer key. That authority is needed to build and deploy locally. No key is stored in this repository, app/OCR images or stack environment variables. The controller trusts the provisioned Portainer certificate. Its state volume records the successful revision, image tags and previous Compose definition. Updating controller code itself requires rebuilding its image; normal app and OCR releases need only a push to `main`.

Controller configuration fields: `repository`, `portainer_url`, `portainer_key`, `portainer_certificate` (PEM), `endpoint_id`, `stack_id`, `lan_ip`, `port`, `app_origin`. Provision this private JSON directly into the updater secret volume. To rotate access, replace `portainer_key` in that volume, restart the updater, verify a successful API call, then revoke the old key in Portainer. A certificate replacement likewise requires updating the trusted PEM. Never put these values in a Git file or Compose environment.

## Runtime configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_PATH` | Local SQLite file; container default `/data/fuel.sqlite` |
| `RECEIPTS_PATH` | Original files; container default `/receipts` |
| `APP_ORIGIN` | Exact browser origin allowed for write requests |
| `COOKIE_SECURE` | Set `true` when serving through HTTPS |
| `OCR_URL` | Private worker address; Compose sets `http://ocr:8000` |
| `APP_REVISION` | Source identity embedded during build and shown by health |
| `LAN_IP`, `APP_PORT` | Compose host binding; choose a private LAN interface |
| `IMAGE_TAG`, `OCR_TAG` | Explicit local release image tags |

All runtime secrets stay out of `.env` commits, logs, image arguments and public UI. No external analytics, authentication or AI account is required.

## Import and backups

`scripts/manage.ts import DIRECTORY` reads the legacy export format once into an empty database. Mount the private export read-only for this operation. It validates owners, car/file references, file lengths and the adjoining SHA256 manifest when available. Repeating the same export is safe; importing another into an occupied database is refused. Original IDs and creation dates are retained. User passwords were not exported and must be reset locally. The saved export dates to October 31, 2026; entries created later are outside that snapshot.

Run `node --import tsx scripts/backup.ts` inside the app container to produce a timestamped backup under `/backups`, or pass a new destination directory. Each backup uses SQLite `VACUUM INTO`, copies the snapshot's referenced immutable receipt files and writes a checksum manifest with version/revision. The updater takes one before deploying. Backups contain private data and should also be copied to a separate device according to your homelab backup policy.

For recovery, stop only the Fuel Dash app, preserve the current volumes, restore a matching backup's `fuel.sqlite` and `receipts` into fresh volumes owned by UID/GID 1000, and deploy its corresponding recorded image/Compose version. Do not copy a live WAL database file alone or delete volumes during upgrades. Restore has to be paired with a compatible schema; restoring an older backup loses writes made after it. Keep prior images until their backups are no longer needed.

## Source layout

- `src/`: existing dashboard, charts, settings, review UI and same-origin API adapter.
- `local/`: SQLite, sessions, owned APIs, durable jobs, deterministic parser, export importer and backup implementation/tests.
- `ocr/`: isolated Python/PaddleOCR and Tesseract engines and image with provisioned model files.
- `deploy/`: separate homelab update controller and management stack.
- `scripts/`: local administration and backups.

The former cloud implementation is preserved on branch `appwrite-implementation`. It has no runtime role in this release. See [migration verification](docs/verification.md) and [receipt validation](docs/ocr-validation-2026-11-30.md) for observed evidence and limitations.
