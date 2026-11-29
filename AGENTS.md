# Repository Guidelines

## Structure and commands

`src/app` contains Next.js pages and a catch-all API adapter. Shared UI is in `src/components`. Business logic is in `local/`: SQLite, auth, owned API handling, OCR jobs/parser, import and backups. `ocr/` contains the local CPU worker. `deploy/` contains the separate privileged homelab updater; app and OCR must never receive its Docker socket or Portainer secret.

Use Node 22.13+ and pnpm 10.28.2. Run `pnpm test`, `pnpm lint`, `pnpm build`, plus `python3 -m unittest discover -s deploy -p 'test_*.py'` for controller changes. Tests use Vitest for local logic and preserve existing Node regression tests. Use real SQLite fixtures and focused ownership, import, job and parser tests. Never use private receipts as committed fixtures.

## Style and releases

TypeScript, two-space indentation, named utility exports, PascalCase components and camelCase functions. Keep business units focused. Use conventional commits under 72 characters. Preserve existing dirty work. Release images identify both package version and exact Git revision. Normal `main` pushes are built/deployed on the homelab by the updater; confirm deployed health/revision before claiming success. Update README for configuration changes.

## Local data and secrets

Persist SQLite and immutable receipts only in named local volumes. Runtime secrets and private import exports must never enter Git, Docker build contexts or logs. Keep account ownership checks on every record/file/job operation and origin checks on writes. No cloud parsing fallback or external inference dependency. Changes to SQLite schema require a versioned migration and matching backup/restore plan. Review OCR proposals before publishing logs.
