# Local receipt parsing research

Date: 2026-11-29. Target: Linux x86-64 Docker host, 4 CPUs, approximately 15.3 GiB RAM, no exposed NVIDIA runtime. No receipt benchmark was performed.

## Recommendation

Start with a separate CPU-only Python worker using **PaddleOCR 3.3.0**, pinned alongside its compatible PaddlePaddle runtime and locked dependencies. Explicitly select `PP-OCRv5_mobile_det` and `latin_PP-OCRv5_mobile_rec`, rather than relying on defaults: Paddle documents the Latin model as covering German and numeric text, and its newer pipeline defaults have changed to PP-OCRv6. Pin exact model artifacts and hashes as well as the image digest; bundle them in the image or pre-provision them so receipt processing does not depend on runtime downloads. The documented models are candidates, not a demonstrated winner for this collection. [PaddleOCR 3.3.0 multilingual models](https://www.paddleocr.ai/v3.3.0/en/version3.x/algorithm/PP-OCRv5/PP-OCRv5_multi_languages.html); [current OCR pipeline and defaults](https://www.paddleocr.ai/latest/en/version3.x/pipeline_usage/OCR.html).

Run one bounded job at a time initially, set CPU/thread and memory limits, and validate actual latency and memory on this host. Keep original uploads and processing local, render PDF pages locally, and disable worker network access after models are provisioned. Exchange jobs/results with the Next.js app over an internal interface; persist records and job state in SQLite using a single controlled writer and durable local volumes. Apply file type, size, page count and processing time limits. Exact deployment topology and throughput need measurement.

## Alternatives

- **Tesseract:** useful small, straightforward CPU baseline. Install and pin the binary and German `deu` traineddata; optionally test `deu+eng`. TSV and hOCR can provide text and positions. Compare segmentation and quality on the same receipt set rather than assuming Paddle wins. [Tesseract command line](https://tesseract-ocr.github.io/tessdoc/Command-Line-Usage); [German configuration](https://tesseract-ocr.github.io/tessdoc/Installation).
- **Docling:** a document conversion and layout pipeline wrapping selectable OCR engines, not a replacement for field extraction. It can be useful if multi-page PDFs or complex document layout become important, but introduces another pipeline and model dependencies for simple receipts. It supports explicitly selected Tesseract or RapidOCR and CPU execution; its PDF models may need provisioning in advance. [OCR engines](https://docling-project.github.io/docling/concepts/OCR/); [CPU configuration](https://docling-project.github.io/docling/_generated/examples/run_with_accelerator/); [model weights](https://docling-project.github.io/docling/faq/).
- **Local vision-language model:** optional later experiment for difficult layouts, with pinned model and local-only inference, after measuring CPU latency and memory. Structured output is still a proposal requiring validation and review; do not assume a VLM is accurate or necessary. It should not be a required dependency of the first worker.

## Parsing and review

OCR produces recognized text, positions and recognition scores; it does **not** reliably assign business meaning. Add a separate deterministic extraction stage that retains source line/box references and candidates. Normalize German dates and decimal commas carefully; identify liters, price per liter, total and station using labels and proximity, allowing missing values. Distinguish totals from unit prices and other purchased items. Use integer cents or decimal arithmetic and check `liters × unit price ≈ fuel subtotal` with a documented rounding tolerance; do not infer a receipt total from that equation when other items may be present.

Show the receipt alongside proposed values, source evidence and alternatives for correction. Missing, ambiguous, conflicting or low-confidence values require review; OCR scores are not calibrated probabilities of field correctness. Start with manual confirmation for every receipt and calibrate any later thresholds against labeled local examples. Preserve corrected values separately from raw OCR and never silently overwrite a user's corrections.

## Local evaluation before rollout

Use a private, representative, manually labeled set spanning stations, photo angles, faded/blurred receipts, multi-item purchases, tax/discounts and German number formats. Compare the pinned Paddle candidate with pinned Tesseract using the **same** samples and ground truth. Report per-field exact-match and missing/incorrect rates, critical wrong totals, review rate, full-receipt correctness, cold/warm latency, peak RAM and CPU on the actual host. Keep images, labels and results local; do not upload receipts or OCR text to external services. Choose defaults only after inspecting failures and costs; retain a manual-entry path when processing fails.

## Target-host compatibility finding

Implementation testing found Intel Celeron J3455 (SSE4.2, no AVX). PaddlePaddle 3.2.0 initialization exited 132 (illegal instruction). The implementation therefore uses PaddleOCR 3.7.0 with ONNX Runtime 1.23.2 and explicit PP-OCRv5 mobile/Latin models; verify actual inference before claiming support. [Official inference engines](https://www.paddleocr.ai/latest/en/version3.x/inference_deployment/local_inference/inference_engine.html), [pinned engine interface](https://github.com/PaddlePaddle/PaddleOCR/blob/v3.7.0/paddleocr/_common_args.py).
