export const OPERATOR = {
  brand: "Genius AI Studio",
  name: "Omar Abdillahi Guedi",
  country: "Djibouti",
  email: "oaguedi1@gmail.com",
} as const;

/** No active sales until Paddle review and operator launch. */
export const SALES_OPEN = false;

/** Legacy price IDs explicitly forbidden (no fallback to old 12 USD / 300 credits offer). */
export const LEGACY_FORBIDDEN_PRICE_IDS = ["pri_01m8ky8036gw3mk9d3sn6sp5ms"] as const;

export type CreditPackSku = "decouverte" | "createur" | "pro";

export interface CreditPackDefinition {
  sku: CreditPackSku;
  name: string;
  credits: number;
  amountCents: number;
  amountUsdLabel: string;
  currency: "USD";
  quantity: 1;
  billingType: "one_time";
  creditUnit: "video_15s";
  featured: boolean;
  priceIdEnvVar: "PADDLE_PRICE_ID_DECOUVERTE" | "PADDLE_PRICE_ID_CREATEUR" | "PADDLE_PRICE_ID_PRO";
}

/** Validated one-time packs (HT USD, 1 credit = 1 video up to 15 s). */
export const STUDIO_CREDIT_PACKS: readonly CreditPackDefinition[] = [
  {
    sku: "decouverte",
    name: "Découverte",
    credits: 5,
    amountCents: 990,
    amountUsdLabel: "$9.90",
    currency: "USD",
    quantity: 1,
    billingType: "one_time",
    creditUnit: "video_15s",
    featured: false,
    priceIdEnvVar: "PADDLE_PRICE_ID_DECOUVERTE",
  },
  {
    sku: "createur",
    name: "Créateur",
    credits: 10,
    amountCents: 1890,
    amountUsdLabel: "$18.90",
    currency: "USD",
    quantity: 1,
    billingType: "one_time",
    creditUnit: "video_15s",
    featured: true,
    priceIdEnvVar: "PADDLE_PRICE_ID_CREATEUR",
  },
  {
    sku: "pro",
    name: "Pro",
    credits: 25,
    amountCents: 4590,
    amountUsdLabel: "$45.90",
    currency: "USD",
    quantity: 1,
    billingType: "one_time",
    creditUnit: "video_15s",
    featured: false,
    priceIdEnvVar: "PADDLE_PRICE_ID_PRO",
  },
] as const;

export function isLegacyForbiddenPriceId(priceId: string | undefined | null): boolean {
  if (!priceId) return false;
  return (LEGACY_FORBIDDEN_PRICE_IDS as readonly string[]).includes(priceId.trim());
}

export function getPackDefinitionBySku(sku: string): CreditPackDefinition | null {
  return STUDIO_CREDIT_PACKS.find((p) => p.sku === sku) ?? null;
}

/** Resolve sandbox price ID strictly from dedicated env var (never falls back to legacy price). */
export function resolvePackPriceId(
  pack: CreditPackDefinition,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const raw = env[pack.priceIdEnvVar]?.trim();
  if (!raw || isLegacyForbiddenPriceId(raw)) return null;
  return raw;
}

export function resolvePackByPaddlePriceId(
  priceId: string,
  env: Record<string, string | undefined> = process.env,
): { pack: CreditPackDefinition; priceId: string } | null {
  const clean = priceId.trim();
  if (!clean || isLegacyForbiddenPriceId(clean)) return null;
  for (const pack of STUDIO_CREDIT_PACKS) {
    const configured = resolvePackPriceId(pack, env);
    if (configured && configured === clean) {
      return { pack, priceId: configured };
    }
  }
  return null;
}

export function getConfiguredPacksStatus(
  env: Record<string, string | undefined> = process.env,
): Record<CreditPackSku, { configured: boolean; envVar: string }> {
  return {
    decouverte: {
      configured: Boolean(resolvePackPriceId(STUDIO_CREDIT_PACKS[0]!, env)),
      envVar: STUDIO_CREDIT_PACKS[0]!.priceIdEnvVar,
    },
    createur: {
      configured: Boolean(resolvePackPriceId(STUDIO_CREDIT_PACKS[1]!, env)),
      envVar: STUDIO_CREDIT_PACKS[1]!.priceIdEnvVar,
    },
    pro: {
      configured: Boolean(resolvePackPriceId(STUDIO_CREDIT_PACKS[2]!, env)),
      envVar: STUDIO_CREDIT_PACKS[2]!.priceIdEnvVar,
    },
  };
}

/** Video rules: strictly 1 credit = 1 video up to 15 s max. */
export const MIN_STUDIO_VIDEO_SECONDS = 4;
export const MAX_STUDIO_VIDEO_SECONDS = 15;
export const CREDITS_PER_STUDIO_VIDEO = 1;

/** Operator max cost estimate for a 15 s HeyGen Avatar IV Studio clip ($4.83/min, excl. ancillary fees). */
export const HEYGEN_RATE_USD_PER_MINUTE = 4.83;
export const HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP = 1.21;

/**
 * HeyGen Avatar IV Studio safety locks:
 * - Uses Studio Templates API (POST /v3/templates/{template_id}) for presenter + 1-3 product images + script + backdrop.
 * - Verified in official HeyGen OpenAPI spec: neither POST /v3/templates/{template_id} nor POST /v3/videos exposes
 *   a hard server-side max_duration cap (scene duration is derived from TTS audio). Keep OFF until verified.
 */
export const HEYGEN_STUDIO_CONFIG = {
  providerId: "heygen_avatar_iv_studio",
  engine: "avatar_iv",
  resolution: "1080p",
  providerEnabled: false,
  providerDurationCapVerified: false,
  templateApiBaseUrl: "https://api.heygen.com/v3/templates",
  maxDurationSeconds: MAX_STUDIO_VIDEO_SECONDS,
  maxEstimatedCostUsdPerClip: HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP,
  rateUsdPerMinute: HEYGEN_RATE_USD_PER_MINUTE,
} as const;

/** Predefined studio backdrops (not a scene generator). */
export interface StudioBackdrop {
  key: "boutique_luxe" | "studio_clair" | "bureau_moderne" | "showroom_urbain";
  label: string;
  subtitle: string;
  previewClass: string;
  accentClass: string;
}

export const STUDIO_BACKDROPS: readonly StudioBackdrop[] = [
  {
    key: "boutique_luxe",
    label: "Boutique chaleureuse",
    subtitle: "Tons ambre & vitrine douce",
    previewClass: "from-amber-950/90 via-stone-900 to-neutral-950",
    accentClass: "border-amber-500/40",
  },
  {
    key: "studio_clair",
    label: "Studio minimaliste",
    subtitle: "Fond épuré lumineux",
    previewClass: "from-slate-800 via-zinc-800 to-stone-900",
    accentClass: "border-slate-400/40",
  },
  {
    key: "bureau_moderne",
    label: "Bureau contemporain",
    subtitle: "Cadre pro sobre",
    previewClass: "from-sky-950/90 via-slate-900 to-zinc-950",
    accentClass: "border-sky-400/40",
  },
  {
    key: "showroom_urbain",
    label: "Showroom produit",
    subtitle: "Éclairage comptoir retail",
    previewClass: "from-emerald-950/80 via-neutral-900 to-stone-950",
    accentClass: "border-emerald-400/40",
  },
] as const;

export type StudioBackdropKey = StudioBackdrop["key"];

export function isValidStudioBackdropKey(key: string): key is StudioBackdropKey {
  return STUDIO_BACKDROPS.some((b) => b.key === key);
}

/** Private product photo upload constraints (1 to 3 product photos, never arbitrary URLs). */
export const PRODUCT_PHOTO_LIMITS = {
  bucket: "product-photos",
  minCount: 1,
  maxCount: 3,
  maxBytes: 5 * 1024 * 1024, // 5 MB
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] as readonly string[],
} as const;

export function validateProductPhotoFile(input: {
  mimeType: string;
  sizeBytes: number;
}): { ok: true } | { ok: false; code: "invalid_mime" | "invalid_size"; error: string } {
  if (!PRODUCT_PHOTO_LIMITS.allowedMimeTypes.includes(input.mimeType)) {
    return {
      ok: false,
      code: "invalid_mime",
      error: "Format de photo refusé : uniquement JPEG, PNG ou WebP.",
    };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > PRODUCT_PHOTO_LIMITS.maxBytes) {
    return {
      ok: false,
      code: "invalid_size",
      error: "Taille de photo refusée : 5 Mo maximum par image.",
    };
  }
  return { ok: true };
}

export function validatePrivateProductStoragePath(
  userId: string,
  storagePath: string,
): { ok: true; normalizedPath: string } | { ok: false; code: "arbitrary_url_forbidden" | "invalid_storage_path"; error: string } {
  const clean = storagePath.trim();
  if (/^(https?:|data:|blob:|file:|\/\/)/i.test(clean)) {
    return {
      ok: false,
      code: "arbitrary_url_forbidden",
      error: "Les URL externes ou arbitraires sont interdites pour les photos produit.",
    };
  }
  if (
    !userId ||
    clean.includes("..") ||
    clean.includes("\\") ||
    !clean.startsWith(`${userId}/`) ||
    !/^[0-9a-f-]{36}\/[a-zA-Z0-9._-]{4,120}\.(jpg|jpeg|png|webp)$/i.test(clean)
  ) {
    return {
      ok: false,
      code: "invalid_storage_path",
      error: "Chemin de stockage privé invalide ou hors de l'espace utilisateur.",
    };
  }
  return { ok: true, normalizedPath: clean };
}

/** Conservative French/multilingual speaking-rate estimate (~2.4 words/s or ~16 chars/s). */
const WORDS_PER_SECOND = 2.4;
const CHARS_PER_SECOND = 16;
export const MAX_SCRIPT_WORDS_15S = Math.floor(MAX_STUDIO_VIDEO_SECONDS * WORDS_PER_SECOND); // 36 words
export const MAX_SCRIPT_CHARS_15S = MAX_STUDIO_VIDEO_SECONDS * CHARS_PER_SECOND; // 240 chars

export function estimateScriptDurationSeconds(script: string): number {
  const trimmed = script.trim();
  if (!trimmed) return 0;
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const byWords = words / WORDS_PER_SECOND;
  const byChars = trimmed.length / CHARS_PER_SECOND;
  return Math.max(1, Math.ceil(Math.max(byWords, byChars)));
}

export function validateStudioScriptAndDuration(
  script: string,
  durationSeconds: number,
):
  | { ok: true; estimatedSeconds: number; wordCount: number; charCount: number }
  | { ok: false; code: "duration_exceeds_max" | "duration_below_min" | "script_empty" | "script_too_long"; error: string; estimatedSeconds: number } {
  const trimmed = script.trim();
  if (!Number.isInteger(durationSeconds) || durationSeconds < MIN_STUDIO_VIDEO_SECONDS) {
    return {
      ok: false,
      code: "duration_below_min",
      error: `La durée minimale est de ${MIN_STUDIO_VIDEO_SECONDS} secondes.`,
      estimatedSeconds: 0,
    };
  }
  if (durationSeconds > MAX_STUDIO_VIDEO_SECONDS) {
    return {
      ok: false,
      code: "duration_exceeds_max",
      error: `Durée maximale stricte : ${MAX_STUDIO_VIDEO_SECONDS} secondes par vidéo.`,
      estimatedSeconds: 0,
    };
  }
  if (trimmed.length < 3) {
    return {
      ok: false,
      code: "script_empty",
      error: "Rédigez le texte à prononcer par le présentateur (3 caractères minimum).",
      estimatedSeconds: 0,
    };
  }

  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const charCount = trimmed.length;
  const estimatedSeconds = estimateScriptDurationSeconds(trimmed);
  const maxWordsForDuration = Math.max(6, Math.floor(durationSeconds * WORDS_PER_SECOND));
  const maxCharsForDuration = Math.max(40, durationSeconds * CHARS_PER_SECOND);

  if (estimatedSeconds > MAX_STUDIO_VIDEO_SECONDS || estimatedSeconds > durationSeconds || wordCount > maxWordsForDuration || charCount > maxCharsForDuration) {
    return {
      ok: false,
      code: "script_too_long",
      error: `Texte trop long (~${estimatedSeconds} s estimées) pour ${durationSeconds} s demandées (max ${maxWordsForDuration} mots / ${maxCharsForDuration} caractères, plafond strict 15 s).`,
      estimatedSeconds,
    };
  }

  return { ok: true, estimatedSeconds, wordCount, charCount };
}
