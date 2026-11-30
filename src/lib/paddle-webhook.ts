import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  isLegacyForbiddenPriceId,
  resolvePackByPaddlePriceId,
  type CreditPackSku,
} from "./studio-config";

const DEFAULT_TOLERANCE_SECONDS = 300;

export interface SignatureCheckResult {
  valid: boolean;
  reason?: "missing_secret" | "missing_header" | "malformed_header" | "timestamp_out_of_range" | "invalid_signature";
}

/**
 * Verify Paddle Billing webhook `Paddle-Signature: ts=<unix>;h1=<hex>` over the raw request body.
 * Formula: HMAC-SHA256(secret, `${ts}:${rawBody}`).
 */
export function verifyPaddleSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
): SignatureCheckResult {
  if (!secret || secret.trim().length === 0) {
    return { valid: false, reason: "missing_secret" };
  }
  if (!signatureHeader || signatureHeader.trim().length === 0) {
    return { valid: false, reason: "missing_header" };
  }

  const parts = signatureHeader.split(";").map((part) => part.trim()).filter(Boolean);
  let tsRaw: string | null = null;
  const hashes: string[] = [];

  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === "ts") tsRaw = val;
    if (key === "h1") hashes.push(val);
  }

  if (!tsRaw || !/^\d+$/.test(tsRaw) || hashes.length === 0) {
    return { valid: false, reason: "malformed_header" };
  }

  const ts = Number(tsRaw);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > toleranceSeconds) {
    return { valid: false, reason: "timestamp_out_of_range" };
  }

  const expectedHex = createHmac("sha256", secret).update(`${tsRaw}:${rawBody}`).digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  for (const candidate of hashes) {
    if (!/^[0-9a-fA-F]{64}$/.test(candidate)) continue;
    const candidateBuf = Buffer.from(candidate.toLowerCase(), "utf8");
    if (candidateBuf.length === expectedBuf.length && timingSafeEqual(candidateBuf, expectedBuf)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "invalid_signature" };
}

/** Helper used in tests to sign a simulated Paddle payload. */
export function signPaddlePayload(rawBody: string, secret: string, tsSeconds: number): string {
  const digest = createHmac("sha256", secret).update(`${tsSeconds}:${rawBody}`).digest("hex");
  return `ts=${tsSeconds};h1=${digest}`;
}

const paddleBaseEventSchema = z.object({
  event_id: z.string().min(1).max(200),
  event_type: z.string().min(1).max(120),
  data: z.record(z.string(), z.unknown()),
});

const transactionCompletedDataSchema = z.object({
  id: z.string().min(1).max(200),
  status: z.string().optional(),
  customer_id: z.string().nullable().optional(),
  currency_code: z.string().min(3).max(10),
  custom_data: z.object({
    order_id: z.string().uuid(),
  }),
  items: z.array(
    z.object({
      quantity: z.number().int().positive(),
      price: z.object({
        id: z.string().min(1),
        unit_price: z.object({
          amount: z.string().regex(/^\d+$/),
          currency_code: z.string().min(3).max(10),
        }).optional(),
      }),
    }),
  ).length(1),
  details: z.object({
    totals: z.object({
      subtotal: z.string().regex(/^\d+$/),
      currency_code: z.string().min(3).max(10).optional(),
    }),
  }).optional(),
});

const adjustmentDataSchema = z.object({
  id: z.string().min(1).max(200),
  action: z.string().min(1).max(80),
  transaction_id: z.string().min(1).max(200),
  status: z.string().optional(),
  reason: z.string().max(300).optional(),
});

export type ParsedPaddleEvent =
  | {
      kind: "transaction.completed";
      eventId: string;
      transactionId: string;
      customerId: string | null;
      orderId: string;
      sku: CreditPackSku;
      credits: number;
      priceId: string;
      currency: string;
      quantity: number;
      amountCents: number;
      raw: Record<string, unknown>;
    }
  | {
      kind: "adjustment";
      eventId: string;
      eventType: string;
      adjustmentId: string;
      transactionId: string;
      action: string;
      reason: string;
      raw: Record<string, unknown>;
    }
  | { kind: "ignored"; eventId: string; eventType: string };

export function parsePaddleWebhookPayload(
  json: unknown,
  env: Record<string, string | undefined> = process.env,
): { ok: true; event: ParsedPaddleEvent } | { ok: false; error: string } {
  const base = paddleBaseEventSchema.safeParse(json);
  if (!base.success) return { ok: false, error: "invalid_event_envelope" };

  const { event_id: eventId, event_type: eventType, data } = base.data;

  if (eventType === "transaction.completed") {
    const parsed = transactionCompletedDataSchema.safeParse(data);
    if (!parsed.success) return { ok: false, error: "invalid_transaction_payload" };

    const item = parsed.data.items[0];
    if (!item) return { ok: false, error: "missing_item" };

    const subtotalRaw = parsed.data.details?.totals.subtotal ?? item.price.unit_price?.amount;
    if (!subtotalRaw) return { ok: false, error: "missing_subtotal" };

    const amountCents = Number.parseInt(subtotalRaw, 10);
    const currency = parsed.data.currency_code.toUpperCase();

    if (isLegacyForbiddenPriceId(item.price.id)) {
      return { ok: false, error: "legacy_price_forbidden" };
    }

    const matched = resolvePackByPaddlePriceId(item.price.id, env);
    if (!matched) {
      return { ok: false, error: "unconfigured_or_unknown_price_id" };
    }

    const { pack } = matched;
    if (
      currency !== pack.currency ||
      item.quantity !== pack.quantity ||
      amountCents !== pack.amountCents
    ) {
      return { ok: false, error: "pack_mismatch" };
    }

    return {
      ok: true,
      event: {
        kind: "transaction.completed",
        eventId,
        transactionId: parsed.data.id,
        customerId: parsed.data.customer_id ?? null,
        orderId: parsed.data.custom_data.order_id,
        sku: pack.sku,
        credits: pack.credits,
        priceId: item.price.id,
        currency,
        quantity: item.quantity,
        amountCents,
        raw: json as Record<string, unknown>,
      },
    };
  }

  if (eventType === "adjustment.created" || eventType === "adjustment.updated") {
    const parsed = adjustmentDataSchema.safeParse(data);
    if (!parsed.success) return { ok: false, error: "invalid_adjustment_payload" };
    const action = parsed.data.action.toLowerCase();
    if (!["refund", "chargeback", "chargeback_warning", "credit"].includes(action)) {
      return { ok: true, event: { kind: "ignored", eventId, eventType } };
    }
    return {
      ok: true,
      event: {
        kind: "adjustment",
        eventId,
        eventType,
        adjustmentId: parsed.data.id,
        transactionId: parsed.data.transaction_id,
        action,
        reason: parsed.data.reason ?? action,
        raw: json as Record<string, unknown>,
      },
    };
  }

  return { ok: true, event: { kind: "ignored", eventId, eventType } };
}
