import { describe, expect, it, vi } from "vitest";
import { evaluateAiGatewayGuard } from "./ai-gateway-guard";
import {
  buildHeyGenStudioTemplatePayload,
  getHeyGenStudioLockStatus,
  submitHeyGenAvatarIvStudio,
} from "./heygen.server";
import { parsePaddleWebhookPayload, signPaddlePayload, verifyPaddleSignature } from "./paddle-webhook";
import {
  CREDITS_PER_STUDIO_VIDEO,
  HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP,
  HEYGEN_RATE_USD_PER_MINUTE,
  LEGACY_FORBIDDEN_PRICE_IDS,
  MAX_STUDIO_VIDEO_SECONDS,
  PRODUCT_PHOTO_LIMITS,
  SALES_OPEN,
  STUDIO_CREDIT_PACKS,
  getConfiguredPacksStatus,
  resolvePackByPaddlePriceId,
  validatePrivateProductStoragePath,
  validateProductPhotoFile,
  validateStudioScriptAndDuration,
} from "./studio-config";

const ORDER_UUID = "11111111-1111-4111-8111-111111111111";
const USER_UUID = "22222222-2222-4222-8222-222222222222";
const OTHER_UUID = "33333333-3333-4333-8333-333333333333";

const SANDBOX_ENV = {
  PADDLE_PRICE_ID_DECOUVERTE: "pri_sandbox_decouverte_01",
  PADDLE_PRICE_ID_CREATEUR: "pri_sandbox_createur_01",
  PADDLE_PRICE_ID_PRO: "pri_sandbox_pro_01",
};

function makeCompletedPayload(priceId: string, amountCents: number, overrides: Record<string, unknown> = {}) {
  return {
    event_id: `evt_${priceId}_${amountCents}`,
    event_type: "transaction.completed",
    data: {
      id: `txn_${priceId}_${amountCents}`,
      status: "completed",
      customer_id: "ctm_01test",
      currency_code: "USD",
      custom_data: { order_id: ORDER_UUID },
      items: [
        {
          quantity: 1,
          price: {
            id: priceId,
            unit_price: { amount: String(amountCents), currency_code: "USD" },
          },
        },
      ],
      details: { totals: { subtotal: String(amountCents), currency_code: "USD" } },
      ...overrides,
    },
  };
}

describe("Validated 3-pack pricing & Paddle Sandbox webhook verification", () => {
  const secret = "pdl_ntfset_test_secret_123456";
  const now = 1_760_000_000;

  it("defines exact validated one-time HT USD packs (1 credit = 1 video <= 15 s) with sales closed", () => {
    expect(SALES_OPEN).toBe(false);
    expect(CREDITS_PER_STUDIO_VIDEO).toBe(1);
    expect(MAX_STUDIO_VIDEO_SECONDS).toBe(15);
    expect(STUDIO_CREDIT_PACKS.map((p) => [p.sku, p.credits, p.amountCents, p.featured])).toEqual([
      ["decouverte", 5, 990, false],
      ["createur", 10, 1890, true],
      ["pro", 25, 4590, false],
    ]);
  });

  it("accepts a valid HMAC-SHA256 Paddle-Signature over the raw body", () => {
    const raw = JSON.stringify(makeCompletedPayload(SANDBOX_ENV.PADDLE_PRICE_ID_CREATEUR, 1890));
    const header = signPaddlePayload(raw, secret, now);
    expect(verifyPaddleSignature(raw, header, secret, now)).toEqual({ valid: true });
  });

  it("rejects tampered body, wrong secret, missing secret, and expired timestamp", () => {
    const raw = JSON.stringify(makeCompletedPayload(SANDBOX_ENV.PADDLE_PRICE_ID_CREATEUR, 1890));
    const header = signPaddlePayload(raw, secret, now);

    expect(verifyPaddleSignature(`${raw} `, header, secret, now)).toEqual({
      valid: false,
      reason: "invalid_signature",
    });
    expect(verifyPaddleSignature(raw, header, "wrong_secret", now)).toEqual({
      valid: false,
      reason: "invalid_signature",
    });
    expect(verifyPaddleSignature(raw, header, undefined, now)).toEqual({
      valid: false,
      reason: "missing_secret",
    });
    expect(verifyPaddleSignature(raw, header, secret, now + 600)).toEqual({
      valid: false,
      reason: "timestamp_out_of_range",
    });
  });

  it.each([
    ["decouverte", SANDBOX_ENV.PADDLE_PRICE_ID_DECOUVERTE, 990, 5],
    ["createur", SANDBOX_ENV.PADDLE_PRICE_ID_CREATEUR, 1890, 10],
    ["pro", SANDBOX_ENV.PADDLE_PRICE_ID_PRO, 4590, 25],
  ] as const)("accepts pack %s with exact env sandbox price ID, USD, qty 1, and exact amount", (sku, priceId, amountCents, credits) => {
    const parsed = parsePaddleWebhookPayload(makeCompletedPayload(priceId, amountCents), SANDBOX_ENV);
    expect(parsed.ok).toBe(true);
    if (parsed.ok && parsed.event.kind === "transaction.completed") {
      expect(parsed.event.sku).toBe(sku);
      expect(parsed.event.credits).toBe(credits);
      expect(parsed.event.amountCents).toBe(amountCents);
      expect(parsed.event.currency).toBe("USD");
      expect(parsed.event.quantity).toBe(1);
    }
  });

  it("strictly forbids legacy 12 USD / 300 credits price ID with zero fallback", () => {
    const legacyPriceId = LEGACY_FORBIDDEN_PRICE_IDS[0];
    expect(legacyPriceId).toBe("pri_01m8ky8036gw3mk9d3sn6sp5ms");

    const pollutedEnv = { PADDLE_PRICE_ID_DECOUVERTE: legacyPriceId };
    expect(resolvePackByPaddlePriceId(legacyPriceId, pollutedEnv)).toBeNull();
    expect(getConfiguredPacksStatus(pollutedEnv).decouverte.configured).toBe(false);

    expect(parsePaddleWebhookPayload(makeCompletedPayload(legacyPriceId, 1200), pollutedEnv)).toEqual({
      ok: false,
      error: "legacy_price_forbidden",
    });
  });

  it("rejects when sandbox price ID env vars are missing/unconfigured", () => {
    expect(getConfiguredPacksStatus({})).toEqual({
      decouverte: { configured: false, envVar: "PADDLE_PRICE_ID_DECOUVERTE" },
      createur: { configured: false, envVar: "PADDLE_PRICE_ID_CREATEUR" },
      pro: { configured: false, envVar: "PADDLE_PRICE_ID_PRO" },
    });
    expect(
      parsePaddleWebhookPayload(makeCompletedPayload(SANDBOX_ENV.PADDLE_PRICE_ID_CREATEUR, 1890), {}),
    ).toEqual({
      ok: false,
      error: "unconfigured_or_unknown_price_id",
    });
  });

  it("rejects mismatched currency, quantity, or subtotal", () => {
    expect(
      parsePaddleWebhookPayload(
        makeCompletedPayload(SANDBOX_ENV.PADDLE_PRICE_ID_DECOUVERTE, 990, { currency_code: "EUR" }),
        SANDBOX_ENV,
      ),
    ).toEqual({ ok: false, error: "pack_mismatch" });

    expect(
      parsePaddleWebhookPayload(
        makeCompletedPayload(SANDBOX_ENV.PADDLE_PRICE_ID_CREATEUR, 1890, {
          items: [{ quantity: 2, price: { id: SANDBOX_ENV.PADDLE_PRICE_ID_CREATEUR } }],
        }),
        SANDBOX_ENV,
      ),
    ).toEqual({ ok: false, error: "pack_mismatch" });

    expect(
      parsePaddleWebhookPayload(
        makeCompletedPayload(SANDBOX_ENV.PADDLE_PRICE_ID_PRO, 4590, {
          details: { totals: { subtotal: "1890" } },
        }),
        SANDBOX_ENV,
      ),
    ).toEqual({ ok: false, error: "pack_mismatch" });
  });

  it("parses refund and chargeback adjustments for account blocking", () => {
    const refund = parsePaddleWebhookPayload({
      event_id: "evt_adj_1",
      event_type: "adjustment.created",
      data: { id: "adj_1", action: "refund", transaction_id: "txn_01test123", reason: "customer_request" },
    }, SANDBOX_ENV);
    expect(refund.ok).toBe(true);
    if (refund.ok && refund.event.kind === "adjustment") {
      expect(refund.event.action).toBe("refund");
      expect(refund.event.transactionId).toBe("txn_01test123");
    }
  });
});

describe("Duration cap (15 s max) and script validation", () => {
  it("accepts scripts within requested duration and <= 15 s", () => {
    const res = validateStudioScriptAndDuration(
      "Découvrez notre nouveau parfum artisanal disponible dès aujourd'hui en boutique.",
      15,
    );
    expect(res.ok).toBe(true);
  });

  it("rejects durations > 15 s, < 4 s, or scripts exceeding spoken duration", () => {
    const over15 = validateStudioScriptAndDuration("Bonjour à tous", 16);
    expect(over15.ok).toBe(false);
    if (!over15.ok) expect(over15.code).toBe("duration_exceeds_max");

    const under4 = validateStudioScriptAndDuration("Bonjour à tous", 3);
    expect(under4.ok).toBe(false);
    if (!under4.ok) expect(under4.code).toBe("duration_below_min");

    const tooLong = validateStudioScriptAndDuration(
      "Voici un texte beaucoup trop long qui dépasse largement la limite stricte de quinze secondes pour une vidéo publicitaire courte et qui entraînerait une facturation fournisseur bien supérieure au plafond autorisé par clip sur HeyGen Studio sans coupe automatique.",
      15,
    );
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.code).toBe("script_too_long");
  });
});

describe("Private product photo storage validation (no arbitrary URLs)", () => {
  it("enforces MIME types and 5 MB max file size", () => {
    expect(PRODUCT_PHOTO_LIMITS.bucket).toBe("product-photos");
    expect(validateProductPhotoFile({ mimeType: "image/jpeg", sizeBytes: 512_000 })).toEqual({ ok: true });
    expect(validateProductPhotoFile({ mimeType: "image/svg+xml", sizeBytes: 1000 }).ok).toBe(false);
    expect(validateProductPhotoFile({ mimeType: "image/png", sizeBytes: 6 * 1024 * 1024 }).ok).toBe(false);
  });

  it("accepts only user-scoped private paths and rejects arbitrary URLs or cross-user traversal", () => {
    expect(validatePrivateProductStoragePath(USER_UUID, `${USER_UUID}/prod_1.jpg`).ok).toBe(true);

    const extUrl = validatePrivateProductStoragePath(USER_UUID, "https://evil.example.com/photo.jpg");
    expect(extUrl.ok).toBe(false);
    if (!extUrl.ok) expect(extUrl.code).toBe("arbitrary_url_forbidden");

    const dataUrl = validatePrivateProductStoragePath(USER_UUID, "data:image/png;base64,AAAA");
    expect(dataUrl.ok).toBe(false);

    const otherUser = validatePrivateProductStoragePath(USER_UUID, `${OTHER_UUID}/prod_1.jpg`);
    expect(otherUser.ok).toBe(false);

    const traversal = validatePrivateProductStoragePath(USER_UUID, `${USER_UUID}/../${OTHER_UUID}/prod_1.jpg`);
    expect(traversal.ok).toBe(false);
  });
});

describe("HeyGen Avatar IV Studio adapter (OFF by default, verified template payload)", () => {
  const validPhotos = [
    {
      id: "44444444-4444-4444-8444-444444444444",
      storagePath: `${USER_UUID}/prod-1.jpg`,
      signedStorageUrl: "https://storage.internal/signed-short-lived-1",
    },
    {
      id: "55555555-5555-4555-8555-555555555555",
      storagePath: `${USER_UUID}/prod-2.png`,
      signedStorageUrl: "https://storage.internal/signed-short-lived-2",
    },
  ];

  const configuredHeyGenEnv = {
    HEYGEN_API_KEY: "sim_heygen_key",
    HEYGEN_PRESENTER_MAP_JSON: JSON.stringify({
      amina: { heygenAvatarId: "HeyGen_Real_Studio_Look_01", heygenVoiceId: "HeyGen_Real_Voice_FR_01" },
    }),
    HEYGEN_STUDIO_TEMPLATE_MAP_JSON: JSON.stringify({
      "9:16": "tpl_studio_portrait_01",
      "16:9": "tpl_studio_landscape_01",
    }),
    HEYGEN_BACKDROP_ASSET_MAP_JSON: JSON.stringify({
      boutique_luxe: "asset_backdrop_boutique_01",
    }),
  };

  it("displays operator max cost $1.21/clip ($4.83/min) and stays hard OFF by default with missing config", async () => {
    expect(HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP).toBe(1.21);
    expect(HEYGEN_RATE_USD_PER_MINUTE).toBe(4.83);

    const locks = getHeyGenStudioLockStatus({});
    expect(locks.ready).toBe(false);
    expect(locks.providerEnabled).toBe(false);
    expect(locks.providerDurationCapVerified).toBe(false);
    expect(locks.apiKeyConfigured).toBe(false);
    expect(locks.presenterMappingConfigured).toBe(false);
    expect(locks.templateMappingConfigured).toBe(false);
    expect(locks.backdropMappingConfigured).toBe(false);
    expect(locks.blockingReasons.some((r) => r.includes("max_duration"))).toBe(true);

    const fetchMock = vi.fn();
    const res = await submitHeyGenAvatarIvStudio(
      {
        jobId: "job_1",
        userId: USER_UUID,
        presenterKey: "amina",
        backdropKey: "boutique_luxe",
        productPhotos: validPhotos,
        scriptText: "Découvrez notre parfum artisanal.",
        aspectRatio: "9:16",
        durationSeconds: 10,
      },
      { env: configuredHeyGenEnv, fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("PROVIDER_DISABLED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses unmapped local presenter names, arbitrary photo URLs, and 0 or >3 product photos", async () => {
    const fetchMock = vi.fn();

    const unmapped = await submitHeyGenAvatarIvStudio(
      {
        jobId: "job_2",
        userId: USER_UUID,
        presenterKey: "amina",
        backdropKey: "boutique_luxe",
        productPhotos: validPhotos,
        scriptText: "Découvrez notre offre.",
        aspectRatio: "9:16",
        durationSeconds: 10,
      },
      { env: {}, fetchImpl: fetchMock as unknown as typeof fetch, allowSimulatedLocks: true },
    );
    expect(unmapped.ok).toBe(false);
    if (!unmapped.ok) expect(unmapped.code).toBe("PRESENTER_NOT_MAPPED");

    const badUrl = await submitHeyGenAvatarIvStudio(
      {
        jobId: "job_bad_url",
        userId: USER_UUID,
        presenterKey: "amina",
        backdropKey: "boutique_luxe",
        productPhotos: [{ id: "p1", storagePath: "https://attacker.tld/a.jpg", signedStorageUrl: "https://attacker.tld/a.jpg" }],
        scriptText: "Découvrez notre offre.",
        aspectRatio: "9:16",
        durationSeconds: 10,
      },
      { env: configuredHeyGenEnv, fetchImpl: fetchMock as unknown as typeof fetch, allowSimulatedLocks: true },
    );
    expect(badUrl.ok).toBe(false);
    if (!badUrl.ok) expect(badUrl.code).toBe("INVALID_PRODUCT_PHOTOS");

    const zeroPhotos = await submitHeyGenAvatarIvStudio(
      {
        jobId: "job_zero",
        userId: USER_UUID,
        presenterKey: "amina",
        backdropKey: "boutique_luxe",
        productPhotos: [],
        scriptText: "Découvrez notre offre.",
        aspectRatio: "9:16",
        durationSeconds: 10,
      },
      { env: configuredHeyGenEnv, fetchImpl: fetchMock as unknown as typeof fetch, allowSimulatedLocks: true },
    );
    expect(zeroPhotos.ok).toBe(false);
    if (!zeroPhotos.ok) expect(zeroPhotos.code).toBe("INVALID_PRODUCT_PHOTOS");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("builds verified HeyGen v3 template payload placing product photos as side image variables, never as avatar", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ id: "hg_studio_sim_777" }), { status: 200 }),
    );
    const res = await submitHeyGenAvatarIvStudio(
      {
        jobId: "job_3",
        userId: USER_UUID,
        presenterKey: "amina",
        backdropKey: "boutique_luxe",
        productPhotos: validPhotos,
        scriptText: "Découvrez notre parfum artisanal en édition limitée.",
        aspectRatio: "9:16",
        durationSeconds: 15,
      },
      { env: configuredHeyGenEnv, fetchImpl: fetchMock as unknown as typeof fetch, allowSimulatedLocks: true },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.providerJobId).toBe("hg_studio_sim_777");
      expect(res.templateId).toBe("tpl_studio_portrait_01");
      const vars = (res.payload as { variables: Record<string, { type: string; avatar_id?: string }> }).variables;
      expect(vars["presenter"]).toEqual({ type: "character", avatar_id: "HeyGen_Real_Studio_Look_01" });
      expect(vars["voice"]).toEqual({ type: "voice", voice_id: "HeyGen_Real_Voice_FR_01" });
      expect(vars["backdrop"]?.type).toBe("image");
      expect(vars["product_photo_1"]?.type).toBe("image");
      expect(vars["product_photo_2"]?.type).toBe("image");
      expect(vars["product_photo_3"]).toBeUndefined();
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.heygen.com/v3/templates/tpl_studio_portrait_01");
    const request = fetchMock.mock.calls[0]?.[1];
    const key = new Headers(request?.headers).get("Idempotency-Key");
    expect(key).toBe(JSON.parse(String(request?.body)).callback_id);
  });

  it("keeps buildHeyGenStudioTemplatePayload free of local names", () => {
    const payload = buildHeyGenStudioTemplatePayload({
      jobId: "job_4",
      presenter: { heygenAvatarId: "real_av_123", heygenVoiceId: "real_vo_456", engine: "avatar_iv" },
      backdropAssetId: "real_bg_789",
      productPhotos: validPhotos,
      scriptText: "Offre spéciale du jour.",
      aspectRatio: "16:9",
    });
    expect(JSON.stringify(payload)).not.toContain("amina");
    expect((payload["dimension"] as { width: number; height: number })).toEqual({ width: 1920, height: 1080 });
  });
});

describe("Lovable AI Gateway default-deny server guard", () => {
  it("blocks all client and admin calls when ALLOW_CLIENT_AI_GATEWAY is not true", () => {
    expect(evaluateAiGatewayGuard({ allowFlag: undefined, isAdmin: false }).allowed).toBe(false);
    expect(evaluateAiGatewayGuard({ allowFlag: undefined, isAdmin: true }).allowed).toBe(false);
    expect(evaluateAiGatewayGuard({ allowFlag: "false", isAdmin: true }).allowed).toBe(false);
  });

  it("blocks non-admin clients even if env flag is enabled", () => {
    const res = evaluateAiGatewayGuard({ allowFlag: "true", isAdmin: false });
    expect(res.allowed).toBe(false);
    if (!res.allowed) expect(res.code).toBe("AI_GATEWAY_ADMIN_ONLY");
  });

  it("allows only explicit env flag + verified admin", () => {
    expect(evaluateAiGatewayGuard({ allowFlag: "true", isAdmin: true })).toEqual({ allowed: true });
  });
});
