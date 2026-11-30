# Receipt review follow-up

User request: persist the confirmed values for the existing receipt, keep original uploads for later checks, and expose unresolved OCR disagreement in the overview and UI notification.

- Back up the live database and receipts before saving the existing record's confirmed decimal/integer amounts and user confirmation metadata. Preserve its identity, ownership and attached original.
- Verify originals already persist in the named receipts volume; restore only missing/corrupt originals from the private export. Never replace an existing immutable blob or put private data in Git/build contexts.
- Extend the existing review workflow: include failed OCR, duplicate candidates and incomplete uploads in the attention queue, with a persistent dashboard notice and a popup linking to it.
- Preserve reader disagreements for incomplete results and show the individual candidate values against the original image. Require manual confirmation; no automatic fusion or publication. Keep existing conservative clearing for conflicting complete numerical readings.
- Link original images from saved logs. Completed jobs show corrected saved values, with historical warnings kept out of the active correction UI.
- Verify parser and owned queue tests, existing suites, lint/build, isolated browser confirmation flow, review, automatic deployment and exact live revision/health. Preserve unrelated IDE changes.

No SQLite table/schema changes or OCR image/dependency changes are required. Added confirmation metadata lives inside the existing JSON record and is preserved by the existing full-record backup/restore process.
