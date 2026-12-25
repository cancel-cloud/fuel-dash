# Fuel Dash

Private homelab fuel tracker. Keep receipt processing local, with no cloud fallback or external inference. Show conflicting OCR values alongside the original and require user confirmation before creating a fuel log.

## Data and deployment boundaries

- Enforce account ownership on every record, file and job operation. Check the request origin on writes.
- In deployment, persist SQLite and immutable receipt originals only in named local volumes. Keep runtime secrets and private import exports out of Git, Docker build contexts and logs. Never commit private receipt fixtures.
- SQLite schema changes require a tested, versioned migration and matching backup/restore plan. The updater blocks automatic upgrades when `fuelDashSchemaVersion` changes. Rolling back an image cannot undo a migration.
- Only the separate updater in `deploy/` may receive the Docker socket and Portainer key. Never expose them to the app or OCR worker. Updater changes require a separate image rebuild.

## Verification and releases

- Use Node 22.13+ and pnpm 10.28.2. For app changes run `pnpm test` (Vitest and Node regressions), `pnpm lint` and `pnpm build`. Use real SQLite fixtures for ownership, import and job tests. Cover parser changes with focused tests.
- For OCR reader or updater changes run `python3 -m unittest discover -s ocr -p 'test_*.py'` or substitute `deploy` for `ocr`, respectively.
- Use two-space TypeScript, named utility exports, PascalCase components and camelCase functions. Update README for configuration changes. Preserve unrelated work and use conventional commit subjects under 72 characters.
- The homelab updater builds and deploys from `main`. Identify releases by package version and exact Git revision. Before claiming deployment, verify both containers are healthy and `/api/health` reports the expected version and full commit SHA.
