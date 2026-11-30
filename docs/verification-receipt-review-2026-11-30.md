# Receipt review follow-up — 1.2.3

## Data and storage

Backed up SQLite and all 35 original files before persisting the existing receipt's user-confirmed values, integer amount representations and confirmation metadata. The record and its existing original-file link were retained; no duplicate log or production test job was created. The numeric values already matched the imported record, but the user's verification is now explicitly recorded.

The original exists and matches its stored SHA256 checksum in the named `fuel-dash_receipts` volume mounted at `/receipts`. No restore or replacement was necessary. Upload confirmation and replacement never delete originals. Saved logs now link to every attached image, and review history includes completed and replaced jobs. Five originals have no log/job reference; the all-originals ZIP includes every owned image, including these unlinked files, independent of dashboard filters.

No SQLite table/schema or OCR engine/image changes. Confirmation metadata is part of the existing JSON record, so the normal full-record backup preserves it.

## Warning behavior

The previous dashboard popup only counted `review` jobs, and parser disagreement reporting required two complete numerical/date readings. The attention queue now includes review, failed, possible duplicate and incomplete upload jobs, with a persistent dashboard notice plus a popup linking to review. Polling does not repeatedly reopen an unchanged popup.

Partial reader disagreements are retained per field, including station-brand differences. Different header text for the same recognized brand is not treated as a brand disagreement. The review card names the affected fields and shows each reader's value with an explicit selection button and editable input. No automatic mixing or publication was added. Existing conservative clearing for contradictory complete readings remains.

Completed jobs display their saved corrected values without active historical warnings. Job changes refresh the form; unchanged polling preserves edits. Preview metadata is owner-scoped. Images use an authenticated same-origin fitted image preview; PDFs use the document viewer. Receipt responses remain private/no-store and sandboxed, with inline viewer styles allowed while default resource loading and scripts remain blocked.

## Checks

- 31 Vitest tests and 4 existing Node regression tests pass, including partial conflicts, station identity, owned attention/finished queues, owner-scoped preview metadata, retained private receipt bytes and security headers. The all-originals archive test checks byte retention, unlinked inclusion, filter independence and exclusion of another account’s files. Lint and production build pass.
- Independent read-only review found stale-form and historical-warning issues; these were corrected and reviewed again. Final metadata and preview changes also passed review.
- Isolated browser fixture: dashboard notice and popup counted both review and failed jobs; popup opened the attention page; differing liters and unit prices were displayed beside the saved original. Selecting values from different readers and entering the printed total persisted the correction. Completed history displayed the saved values and removed the active disagreement warning. Original file remained available after confirmation.
- Browser image check uses a real private receipt outside the repository. Screenshots, labels, fixture database and read-back evidence stay in the private validation directory; no private receipts are committed or included in Docker build contexts.
- Local browser daemon verified under Homebrew Node v26.13.0, with an isolated SQLite database and receipt directory. It does not touch production records.

## Deployment acceptance

The normal main watcher builds the application locally, reuses the unchanged OCR image, backs up live data, updates the stack and checks both services plus the exact new application revision. Completion requires matching `/api/health`, updater state, healthy app/OCR services, the user's persisted confirmation and original-file checksums after cutover. Runtime proof is retained privately alongside the browser evidence.
