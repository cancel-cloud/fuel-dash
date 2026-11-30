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

## Verification status

Local checks: 24 Vitest tests, 4 existing Node regression tests and 2 Python reader tests pass; lint and production build pass using Homebrew Node. Target-image build, live revision/health checks and repeat inference on the homelab are pending at the time of this source commit.
