# Receipt extraction validation — 2026-11-30

The original 1.2.1 verification exercised one upload/review/save flow. It did not establish extraction accuracy. That validation was insufficient.

## Method and scope

Selected ten existing JPEG receipts across TotalEnergies/Total, HEM, ED, AVIA, Esso, JET and Hoyer layouts from the user's private October 31 export. Read the images independently before inspecting OCR output; stored historical fuel-log values were not used as labels. Labels, native-resolution crops, original OCR results, and comparisons remain outside this public repository in the user's private validation directory. No receipt contents or images are committed.

Compare station identity (brand, allowing extra header text), calendar date, liters, printed unit price and fuel total. Exact numeric comparisons use the printed decimal values. One worn receipt has two ambiguous digits at native resolution: liters and unit price are excluded from field accuracy, and that receipt cannot count as a complete match. Its station/date/total remain labeled. These are selected receipts used during development, not a random or independent held-out benchmark. General accuracy cannot be inferred from this sample.

## Findings before deployment

The unchanged deployed worker was run against all ten receipts in an isolated container with a read-only receipt mount, without creating jobs or changing production records. The old parser produced **0/10 complete five-field matches**. Many numbers were already correctly recognized: the parser missed `/Liter`, `pro Liter`, separate currency/amount OCR boxes and the `l`→`1` glyph confusion. It also confused `TOTAL` payment headings with station identity and omitted ED/Hoyer headers.

The revised parser gives **9/10 complete matches** against the independent readings; the worn receipt remains incomplete. Missing amounts are not calculated from multiplication: a recognized printed candidate must exist and overall totals require agreement with volume × unit price. Synthetic tests cover mixed shopping totals, nearby shop items, alternate glyphs, split lines, ISO dates and contradictory amounts.

## Local fallback

The worker now also runs Tesseract's English Latin model through stdin/stdout, with a 20-second subprocess timeout per page and `OMP_THREAD_LIMIT=1`. The host fault-injection test exposed a multithreading timeout; the explicit thread limit avoids that overhead (see [Tesseract FAQ](https://tesseract-ocr.github.io/tessdoc/FAQ#can-i-increase-speed-of-ocr)). It receives the same orientation-corrected, bounded image as PaddleOCR. No temporary receipt files or cloud calls are involved. Model packages are provisioned during the Docker build.

The app uses an independently consistent complete fallback if the primary read is incomplete or contradictory. When two otherwise complete consistent reads disagree on date or numeric fields, those fields are cleared and review is requested. Incomplete/noisy fallback text cannot overwrite the primary reading. A failed fallback is reported as a review warning. Primary initialization/inference failure can use Tesseract; loss of both readers fails the job and still permits manual entry.

Both readers can make the same error, and arithmetic consistency is not proof of correctness. Receipt review remains part of the product workflow. The fallback does not rescue the worn sample in the local comparison, and no improvement attributable to Tesseract is claimed on this ten-receipt set.

## Final homelab verification

- Repeated inference on all ten development receipts plus **two additional held-out receipts**, selected and read after the parser was frozen. A duplicate photo was excluded. Both held-out receipts matched all five fields; the parser was not changed to fit them.
- Final worker image: `fuel-dash-ocr:1.2.2-7a11f0b4df52`, image SHA256 `fae775042c721743ecb5e5137fafd7f91f827881de86256255275f148c2f7dee`. The isolated evaluation worker and production worker use this identical image. Hashes of server, reader, engine and requirements files match committed source. The worker remains on the internal parsing network, with no published port.
- **11/12 complete five-field matches** against independent visual readings. **57/58 scorable fields matched**; two ambiguous fields on the worn receipt are excluded. The remaining scorable field is a missing fuel-total proposal on that same receipt. It remains flagged for manual entry. This selected, small set is not a general accuracy estimate.
- All twelve requests returned HTTP 200 with no Tesseract fallback errors. The independent fallback did not increase the complete-match count on this sample; the main improvement came from the field parser.
- Fault injection: a separate worker with the primary reader deliberately unavailable returned all five correct fields on a real labeled receipt via Tesseract in **9.84 seconds**. Before limiting Tesseract threads, this same fault check exposed a timeout; the corrected reader passed at full image resolution.
- Running application path: live production OCR response passed through `finishJob` using an in-memory SQLite store, yielding all five correct fields, status `review`, and zero published logs. This exercised the actual job parser without changing production data.
- OCR health endpoint remained responsive during inference (observed HTTP 200 in 187 ms). Production app and OCR health checks passed, with `/api/health` reporting 1.2.2 and the expected source revision.
- Production record digest unchanged before/after: 1 user, 1 car, 30 logs, 2 original jobs and 35 receipts; SQLite integrity check passed. All 35 immutable files match their stored SHA256 checksums.
- Automated checks pass: 24 Vitest tests, 4 existing Node regressions, 2 Python reader tests and 7 controller tests; lint and production build. Local Node commands used Homebrew Node; target image uses official Node 22. The target image build also ran tests, lint and production build.

## Deployment details

An initial OCR rebuild missed the existing dependency cache because the bootstrap tar context used UID/GID 501/20 while the updater checkout used 0/0. File contents were identical. The worker was built from committed source with matching context ownership to reuse the existing installed dependencies and model weights; its verified image/tree were registered in updater state. The updater then performed its normal backup, stack cutover and exact-revision health checks. Normal application updates remain driven by GitHub main polling.

The application runtime now copies installed packages from the dependency stage, keeping generated test-cache files out of that runtime dependency layer. No schema or controller code changed. Private receipts, labels, OCR transcripts and field-by-field comparisons remain outside Git and Docker build contexts. Evaluation containers are removed after collecting results. The final evidence-only main push is checked through the same updater before reporting completion.

## User-confirmed follow-up

After the original validation, the user read the worn receipt and confirmed the correct liters, unit price and total. The private labels now include those confirmed values instead of excluding two fields. Against the saved worker output, 58/60 fields match across twelve receipts, with 11/12 complete matches. The correct readings are split across the two engines on that one receipt. Version 1.2.3 exposes such partial disagreements for manual correction; it does not automatically combine them. See [the review follow-up](verification-receipt-review-2026-11-30.md).
