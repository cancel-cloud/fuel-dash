import { NextRequest } from "next/server";
import { z } from "zod";
import type { FuelLog } from "@/lib/types";
import { makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

type Granularity = "month" | "year";

type Filters = { carId: string | null; granularity: Granularity; year: number | "all" };

type InsightBody = { filters: Filters; sample: FuelLog[] };

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_MODEL || "gpt-5-mini";

const bodySchema = z.object({
  filters: z.object({
    carId: z.string().nullable(),
    granularity: z.enum(["month", "year"]),
    year: z.union([z.literal("all"), z.number().int().min(1900).max(3000)]),
  }),
  sample: z.array(z.any()).max(150),
});

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_COUNT = 4;
const rateStore = new Map<string, number[]>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (rateStore.get(key) ?? []).filter((t) => now - t <= RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_COUNT) {
    rateStore.set(key, recent);
    return true;
  }
  recent.push(now);
  rateStore.set(key, recent);
  return false;
}

export async function POST(req: NextRequest) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));

  const auth = await requireBridgeUser();
  if (!auth.user) {
    return errorJson(401, "Not authenticated", requestId);
  }
  if (!OPENAI_API_KEY) {
    return errorJson(500, "OPENAI_API_KEY is not configured", requestId);
  }

  if (rateLimited(auth.user.$id)) {
    return errorJson(429, "Rate limit exceeded. Try again in a minute.", requestId);
  }

  let payload: InsightBody;
  try {
    const raw = await req.json();
    const parsed = bodySchema.parse(raw);
    payload = parsed as InsightBody;
  } catch {
    return errorJson(400, "Invalid request body", requestId);
  }

  const prompt = [
    "You are an assistant analyzing personal fuel logs. Summarize briefly:",
    "- Trends in price per liter.",
    "- Most frequent stations.",
    "- Total spend for the selected period and notable spikes.",
    "Be concise (max ~120 words). Output plain text.",
  ].join("\n");

  const compact = (payload.sample ?? [])
    .slice(0, 80)
    .map((log: FuelLog) =>
      `${(log.date || log.$createdAt).slice(0, 10)} | ${log.stationName ?? "?"} | total=${log.priceTotal ?? "?"} | L=${log.liters ?? "?"} | €/L=${log.pricePerLiter ?? "?"}`,
    )
    .join("\n");

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
      "x-request-id": requestId,
    },
    body: JSON.stringify({
      model: MODEL,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: "You write concise, fact-based summaries." }],
        },
        {
          role: "user",
          content: [
            { type: "input_text", text: prompt },
            { type: "input_text", text: `Filters: ${JSON.stringify(payload.filters)}` },
            { type: "input_text", text: `Data sample:\n${compact}` },
          ],
        },
      ],
      response_format: { type: "text" },
    }),
  });

  if (!response.ok) {
    return errorJson(502, "Insight provider returned an error", requestId);
  }

  const jsonPayload = (await response.json()) as {
    output?: Array<{ content?: Array<{ text?: string }> }>;
  };

  const text = jsonPayload.output?.[0]?.content?.[0]?.text ?? "No content";
  return withRequestId({ text }, { status: 200 }, requestId);
}
