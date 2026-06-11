// src/lib/types.ts
import type { Models } from "appwrite";

// Common base is the Appwrite document meta fields ($id, $createdAt, etc.)
export type BaseDoc = Models.Document;

export type FuelLog = BaseDoc & {
  ownerUserId: string;
  carId: string;
  date?: string;            // ISO string from your OCR/function
  liters?: number;
  pricePerLiter?: number;
  priceTotal?: number;
  stationName?: string;
  currency?: string;
  receiptFileId?: string;   // storage file id
  receiptFileIds?: string[];
  receiptSha256?: string;
  dedupeStatus?: "none" | "suspected" | "merged" | "kept";
  aiParsed?: boolean;
};

export type Car = BaseDoc & {
  ownerUserId: string;
  brand: string;
  model: string;
  nickname?: string;
};

export type OCRJobStatus =
  | "pending"
  | "processing"
  | "failed"
  | "duplicate"
  | "completed"
  | "resolved_merged"
  | "resolved_kept"
  | "replaced";

export type OCRJob = BaseDoc & {
  ownerUserId: string;
  carId: string;
  receiptFileId: string;
  receiptSha256?: string;
  status: OCRJobStatus;
  attemptCount: number;
  errorMessage?: string;
  parsedPayload?: string;
  fuelLogId?: string;
  duplicateOfFuelLogId?: string;
  supersededByJobId?: string;
  lastRequestId?: string;
};
