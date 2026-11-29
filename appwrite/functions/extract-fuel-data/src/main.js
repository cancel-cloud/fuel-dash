import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Client, Databases, Storage, Query, ID, Permission, Role } from "node-appwrite";
import fetch from "node-fetch";

const MAX_OPENAI_ATTEMPTS = 3;
const DUPLICATE_THRESHOLD = 0.85;

function toBase64(buf) {
  return Buffer.isBuffer(buf) ? buf.toString("base64") : Buffer.from(buf).toString("base64");
}

export function normalizeFileBuffer(value) {
  return Buffer.isBuffer(value) ? value : Buffer.from(value);
}

function numNormalize(value) {
  if (!value && value !== 0) return null;
  const text = String(value).replace(/\s/g, "").replace(",", ".");
  const parsed = parseFloat(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function safeJSONParse(raw, fallback = null) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function pickParsedOutput(openaiJson) {
  const outputs = Array.isArray(openaiJson?.output) ? openaiJson.output : [];
  for (const item of outputs) {
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const chunk of content) {
      if (chunk?.type === "output_json" && chunk?.json) {
        return chunk.json;
      }
      if (chunk?.type === "output_text" && typeof chunk?.text === "string") {
        const parsed = safeJSONParse(chunk.text);
        if (parsed) return parsed;
      }
    }
  }

  if (typeof openaiJson?.output_text === "string") {
    return safeJSONParse(openaiJson.output_text);
  }
  return null;
}

async function updateJob(db, jobsCollectionId, jobId, patch, log) {
  if (!jobsCollectionId || !jobId) return;
  try {
    await db.updateDocument(process.env.DB_ID, jobsCollectionId, jobId, patch);
  } catch (err) {
    log("Job update skipped:", String(err?.message || err));
  }
}

function scoreDuplicate(candidate, parsed) {
  let score = 0;
  if (!candidate || !parsed) return score;

  const candidateDate = (candidate.date || "").slice(0, 10);
  const parsedDate = (parsed.date_iso || "").slice(0, 10);
  if (candidateDate && parsedDate && candidateDate === parsedDate) {
    score += 0.35;
  }

  const stationA = String(candidate.stationName || "").toLowerCase().trim();
  const stationB = String(parsed.station_name || "").toLowerCase().trim();
  if (stationA && stationB && stationA === stationB) {
    score += 0.25;
  }

  const totalA = numNormalize(candidate.priceTotal);
  const totalB = numNormalize(parsed.price_total_eur);
  if (totalA != null && totalB != null && Math.abs(totalA - totalB) <= 0.01) {
    score += 0.25;
  }

  const litersA = numNormalize(candidate.liters);
  const litersB = numNormalize(parsed.liters);
  if (litersA != null && litersB != null && Math.abs(litersA - litersB) <= 0.05) {
    score += 0.15;
  }

  return score;
}

async function callOpenAIWithRetry(payload, requestId) {
  let lastError = null;

  for (let attempt = 1; attempt <= MAX_OPENAI_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
          "x-request-id": requestId,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = await response.text();
        const transient = response.status >= 500 || response.status === 429;
        if (!transient || attempt === MAX_OPENAI_ATTEMPTS) {
          throw new Error(`OpenAI failed (${response.status}): ${body}`);
        }
        lastError = new Error(`Transient OpenAI error (${response.status})`);
      } else {
        return await response.json();
      }
    } catch (err) {
      lastError = err;
      if (attempt === MAX_OPENAI_ATTEMPTS) {
        throw err;
      }
    }

    await delay(250 * 2 ** (attempt - 1));
  }

  throw lastError || new Error("OpenAI retry failed");
}

const handler = async ({ req, res, log, error }) => {
  const jobsCollectionId = process.env.OCR_JOBS_COLLECTION_ID || process.env.OCR_JOBS_ID;
  const requestId =
    req?.headers?.["x-request-id"] ||
    req?.headers?.["X-Request-Id"] ||
    randomUUID();

  try {
    const vars = req?.variables ?? {};
    let rawEvent = vars.APPWRITE_FUNCTION_EVENT_DATA || req.body || req.payload || null;
    if (rawEvent && typeof rawEvent === "object") rawEvent = JSON.stringify(rawEvent);

    if (!rawEvent || rawEvent === "{}" || rawEvent === "null") {
      log("No event payload; skipping.");
      return res.json({ skipped: true, reason: "empty payload", requestId });
    }

    const data = typeof rawEvent === "string" ? safeJSONParse(rawEvent, {}) : rawEvent;
    const {
      bucketId,
      $id: fileId,
      chunksUploaded = 1,
      chunksTotal = 1,
      requestId: payloadRequestId,
    } = data || {};

    const effectiveRequestId = payloadRequestId || requestId;

    if (!bucketId || !fileId) {
      log("Missing bucketId or fileId");
      return res.json({ skipped: true, requestId: effectiveRequestId });
    }
    if (chunksUploaded !== chunksTotal) {
      log(`Skipping partial upload (${chunksUploaded}/${chunksTotal})`);
      return res.json({ skipped: true, requestId: effectiveRequestId });
    }

    const client = new Client()
      .setEndpoint(process.env.APPWRITE_ENDPOINT)
      .setProject(process.env.APPWRITE_PROJECT_ID)
      .setKey(process.env.APPWRITE_API_KEY);

    const storage = new Storage(client);
    const db = new Databases(client);

    const dbId = process.env.DB_ID;
    const logsCollectionId = process.env.COLLECTION_ID;

    let job = null;
    if (jobsCollectionId) {
      try {
        job = await db.getDocument(dbId, jobsCollectionId, fileId);
      } catch {
        job = null;
      }
    }

    const ownerUserId =
      job?.ownerUserId ||
      process.env.DEFAULT_OWNER_USER_ID ||
      "68efbd48002488e79301";
    const carId = job?.carId || process.env.DEFAULT_CAR_ID || "audi_a4_2019";

    await updateJob(
      db,
      jobsCollectionId,
      fileId,
      {
        status: "processing",
        attemptCount: (job?.attemptCount || 0) + 1,
        lastRequestId: effectiveRequestId,
      },
      log,
    );

    const fileBuffer = normalizeFileBuffer(await storage.getFileDownload(bucketId, fileId));
    const receiptSha256 = createHash("sha256").update(fileBuffer).digest("hex");

    const existingByHash = await db.listDocuments(dbId, logsCollectionId, [
      Query.equal("ownerUserId", ownerUserId),
      Query.equal("receiptSha256", receiptSha256),
      Query.limit(1),
    ]);

    if (existingByHash.total > 0) {
      const duplicateDoc = existingByHash.documents[0];
      await updateJob(
        db,
        jobsCollectionId,
        fileId,
        {
          status: "duplicate",
          duplicateOfFuelLogId: duplicateDoc.$id,
          receiptSha256,
          errorMessage: "Exact duplicate image hash detected.",
          lastRequestId: effectiveRequestId,
        },
        log,
      );

      return res.json({
        success: false,
        skipped: true,
        reason: "exact_duplicate",
        duplicateOfFuelLogId: duplicateDoc.$id,
        requestId: effectiveRequestId,
      });
    }

    const dataUrl = `data:image/jpeg;base64,${toBase64(fileBuffer)}`;

    const prompt = [
      "You are an expert OCR and data extraction system for German fuel receipts.",
      "Parse the image carefully and return all values in the JSON schema below.",
      "Rules:",
      "- Always read the fuel type (Diesel, Super, E10, etc.).",
      "- The volume is shown after the word 'Liter' or symbol 'L'.",
      "- The price per liter is shown next to '/L' or '/ Liter'.",
      "- The total price (Summe or Gesamt) is the amount paid, in EUR.",
      "- Dates follow DD.MM.YY or DD.MM.YYYY; convert to ISO (YYYY-MM-DD).",
      "- Numbers must use a dot for decimals.",
      "- If value is not visible, return null.",
      "Fields: station_name, date_iso, liters, price_total_eur, price_per_liter_eur, currency.",
    ].join("\n");

    const openaiJson = await callOpenAIWithRetry(
      {
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: prompt },
              { type: "input_image", image_url: dataUrl },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "FuelReceipt",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              properties: {
                station_name: { anyOf: [{ type: "string" }, { type: "null" }] },
                date_iso: { anyOf: [{ type: "string" }, { type: "null" }] },
                liters: { anyOf: [{ type: "number" }, { type: "null" }] },
                price_total_eur: { anyOf: [{ type: "number" }, { type: "null" }] },
                price_per_liter_eur: { anyOf: [{ type: "number" }, { type: "null" }] },
                currency: { anyOf: [{ type: "string" }, { type: "null" }] },
              },
              required: [
                "station_name",
                "date_iso",
                "liters",
                "price_total_eur",
                "price_per_liter_eur",
                "currency",
              ],
            },
          },
        },
      },
      effectiveRequestId,
    );

    const parsed = pickParsedOutput(openaiJson);
    if (!parsed) {
      throw new Error("Failed to parse structured JSON from OpenAI response.");
    }

    const liters = numNormalize(parsed.liters);
    const priceTotal = numNormalize(parsed.price_total_eur);
    const pricePerLiter =
      numNormalize(parsed.price_per_liter_eur) ??
      (liters && priceTotal ? +(priceTotal / liters).toFixed(3) : null);

    const stationName = parsed.station_name || "Unknown";
    const dateIso = parsed.date_iso || new Date().toISOString();

    const possibleDuplicates = await db.listDocuments(dbId, logsCollectionId, [
      Query.equal("ownerUserId", ownerUserId),
      Query.orderDesc("date"),
      Query.limit(60),
    ]);

    let bestCandidate = null;
    let bestScore = 0;
    for (const candidate of possibleDuplicates.documents) {
      const score = scoreDuplicate(candidate, parsed);
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = candidate;
      }
    }

    const parsedPayload = JSON.stringify({
      stationName,
      dateIso,
      liters,
      priceTotal,
      pricePerLiter,
      currency: parsed.currency || "EUR",
    });

    if (bestCandidate && bestScore >= DUPLICATE_THRESHOLD) {
      await updateJob(
        db,
        jobsCollectionId,
        fileId,
        {
          status: "duplicate",
          duplicateOfFuelLogId: bestCandidate.$id,
          receiptSha256,
          parsedPayload,
          errorMessage: `Fuzzy duplicate suspected (score ${bestScore.toFixed(2)}).`,
          lastRequestId: effectiveRequestId,
        },
        log,
      );

      return res.json({
        success: false,
        skipped: true,
        reason: "fuzzy_duplicate",
        duplicateOfFuelLogId: bestCandidate.$id,
        score: bestScore,
        requestId: effectiveRequestId,
      });
    }

    const fuelLog = await db.createDocument(
      dbId,
      logsCollectionId,
      ID.unique(),
      {
        ownerUserId,
        carId,
        date: dateIso,
        liters,
        pricePerLiter,
        priceTotal,
        stationName,
        currency: parsed.currency || "EUR",
        receiptFileId: fileId,
        receiptFileIds: [fileId],
        receiptSha256,
        dedupeStatus: "none",
        aiParsed: true,
      },
      [
        Permission.read(Role.user(ownerUserId)),
        Permission.update(Role.user(ownerUserId)),
        Permission.delete(Role.user(ownerUserId)),
      ],
    );

    await updateJob(
      db,
      jobsCollectionId,
      fileId,
      {
        status: "completed",
        fuelLogId: fuelLog.$id,
        receiptSha256,
        parsedPayload,
        errorMessage: "",
        lastRequestId: effectiveRequestId,
      },
      log,
    );

    return res.json({
      success: true,
      fuelLogId: fuelLog.$id,
      requestId: effectiveRequestId,
    });
  } catch (err) {
    error(err);

    try {
      const vars = req?.variables ?? {};
      const rawEvent = vars.APPWRITE_FUNCTION_EVENT_DATA || req.body || req.payload || null;
      const payload = typeof rawEvent === "string" ? safeJSONParse(rawEvent, {}) : rawEvent;
      const fileId = payload?.$id;

      if (fileId) {
        const client = new Client()
          .setEndpoint(process.env.APPWRITE_ENDPOINT)
          .setProject(process.env.APPWRITE_PROJECT_ID)
          .setKey(process.env.APPWRITE_API_KEY);
        const db = new Databases(client);

        await updateJob(
          db,
          jobsCollectionId,
          fileId,
          {
            status: "failed",
            errorMessage: String(err?.message || err),
            lastRequestId: requestId,
          },
          () => undefined,
        );
      }
    } catch {
      // Best effort only.
    }

    return res.json({ success: false, message: String(err?.message || err), requestId });
  }
};

export default handler;
