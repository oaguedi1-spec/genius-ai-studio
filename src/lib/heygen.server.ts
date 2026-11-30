import {
  HEYGEN_STUDIO_CONFIG,
  PRODUCT_PHOTO_LIMITS,
  isValidStudioBackdropKey,
  validatePrivateProductStoragePath,
  validateStudioScriptAndDuration,
  type StudioBackdropKey,
} from "./studio-config";

export interface HeyGenPresenterMappingEntry {
  heygenAvatarId: string;
  heygenVoiceId: string;
  engine: "avatar_iv";
}

export type HeyGenPresenterMap = Record<string, HeyGenPresenterMappingEntry>;
export type HeyGenTemplateMap = Partial<Record<"9:16" | "16:9", string>>;
export type HeyGenBackdropAssetMap = Partial<Record<StudioBackdropKey, string>>;

export interface HeyGenStudioLockStatus {
  providerEnabled: boolean;
  providerDurationCapVerified: boolean;
  apiKeyConfigured: boolean;
  presenterMappingConfigured: boolean;
  templateMappingConfigured: boolean;
  backdropMappingConfigured: boolean;
  mappedPresenterKeys: string[];
  ready: boolean;
  blockingReasons: string[];
}

/**
 * Local presenter names/portraits (Amina, Youssouf, Sara, Karim) NEVER prove real HeyGen IDs.
 * Server mapping MUST be explicitly configured via HEYGEN_PRESENTER_MAP_JSON (empty by default).
 */
export function parseHeyGenPresenterMap(
  env: Record<string, string | undefined> = process.env,
): HeyGenPresenterMap {
  const raw = env["HEYGEN_PRESENTER_MAP_JSON"]?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: HeyGenPresenterMap = {};
    for (const [localKey, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const rec = val as Record<string, unknown>;
      const avatarId = typeof rec["heygenAvatarId"] === "string" ? rec["heygenAvatarId"].trim() : "";
      const voiceId = typeof rec["heygenVoiceId"] === "string" ? rec["heygenVoiceId"].trim() : "";
      if (avatarId.length >= 4 && voiceId.length >= 4 && avatarId.toLowerCase() !== localKey.toLowerCase()) {
        out[localKey] = { heygenAvatarId: avatarId, heygenVoiceId: voiceId, engine: "avatar_iv" };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Server-configured HeyGen Studio template IDs per aspect ratio (empty by default). */
export function parseHeyGenTemplateMap(
  env: Record<string, string | undefined> = process.env,
): HeyGenTemplateMap {
  const raw = env["HEYGEN_STUDIO_TEMPLATE_MAP_JSON"]?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const rec = parsed as Record<string, unknown>;
    const out: HeyGenTemplateMap = {};
    if (typeof rec["9:16"] === "string" && rec["9:16"].trim().length >= 4) out["9:16"] = rec["9:16"].trim();
    if (typeof rec["16:9"] === "string" && rec["16:9"].trim().length >= 4) out["16:9"] = rec["16:9"].trim();
    return out;
  } catch {
    return {};
  }
}

/** Server-configured HeyGen backdrop asset IDs (empty by default). */
export function parseHeyGenBackdropMap(
  env: Record<string, string | undefined> = process.env,
): HeyGenBackdropAssetMap {
  const raw = env["HEYGEN_BACKDROP_ASSET_MAP_JSON"]?.trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: HeyGenBackdropAssetMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (isValidStudioBackdropKey(key) && typeof val === "string" && val.trim().length >= 4) {
        out[key] = val.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getHeyGenStudioLockStatus(
  env: Record<string, string | undefined> = process.env,
): HeyGenStudioLockStatus {
  const providerEnabled = HEYGEN_STUDIO_CONFIG.providerEnabled && env["AVATAR_RENDER_ENABLED"] === "true";
  const providerDurationCapVerified = HEYGEN_STUDIO_CONFIG.providerDurationCapVerified;
  const apiKeyConfigured = Boolean(env["HEYGEN_API_KEY"]?.trim());
  const presenterMap = parseHeyGenPresenterMap(env);
  const templateMap = parseHeyGenTemplateMap(env);
  const backdropMap = parseHeyGenBackdropMap(env);
  const mappedPresenterKeys = Object.keys(presenterMap);
  const presenterMappingConfigured = mappedPresenterKeys.length > 0;
  const templateMappingConfigured = Boolean(templateMap["9:16"] || templateMap["16:9"]);
  const backdropMappingConfigured = Object.keys(backdropMap).length > 0;

  const blockingReasons: string[] = [];
  if (!providerEnabled) {
    blockingReasons.push("Adaptateur HeyGen Avatar IV Studio désactivé par défaut (OFF).");
  }
  if (!providerDurationCapVerified) {
    blockingReasons.push(
      "Plafond durée 15 s non garanti côté fournisseur : les endpoints officiels HeyGen POST /v3/templates/{template_id} et POST /v3/videos n'exposent aucun paramètre max_duration (durée pilotée par l'audio TTS).",
    );
  }
  if (!apiKeyConfigured) {
    blockingReasons.push("Clé serveur HEYGEN_API_KEY non configurée.");
  }
  if (!presenterMappingConfigured) {
    blockingReasons.push(
      "Mapping serveur des présentateurs HeyGen vide (HEYGEN_PRESENTER_MAP_JSON) : les portraits locaux ne correspondent à aucun ID HeyGen.",
    );
  }
  if (!templateMappingConfigured) {
    blockingReasons.push(
      "Mapping serveur des templates HeyGen Studio vide (HEYGEN_STUDIO_TEMPLATE_MAP_JSON requis pour placer 1 à 3 photos produit à côté du présentateur).",
    );
  }
  if (!backdropMappingConfigured) {
    blockingReasons.push("Mapping serveur des décors HeyGen vide (HEYGEN_BACKDROP_ASSET_MAP_JSON).");
  }

  return {
    providerEnabled,
    providerDurationCapVerified,
    apiKeyConfigured,
    presenterMappingConfigured,
    templateMappingConfigured,
    backdropMappingConfigured,
    mappedPresenterKeys,
    ready: blockingReasons.length === 0,
    blockingReasons,
  };
}

export interface PrivateProductPhotoRef {
  id: string;
  storagePath: string;
  /** Short-lived signed URL minted strictly by server from private bucket, or HeyGen asset_id. */
  signedStorageUrl?: string;
  heygenAssetId?: string;
}

export interface HeyGenAvatarIvStudioRequest {
  jobId: string;
  userId: string;
  presenterKey: string;
  backdropKey: StudioBackdropKey;
  productPhotos: PrivateProductPhotoRef[];
  scriptText: string;
  aspectRatio: "9:16" | "16:9";
  durationSeconds: number;
}

export interface HeyGenDispatchOptions {
  env?: Record<string, string | undefined>;
  /** Strictly for automated tests with mocked HTTP; real calls remain blocked by default locks. */
  fetchImpl?: typeof fetch;
  allowSimulatedLocks?: boolean;
}

export type HeyGenDispatchResult =
  | { ok: true; providerJobId: string; templateId: string; payload: Record<string, unknown> }
  | {
      ok: false;
      code:
        | "PROVIDER_DISABLED"
        | "INVALID_DURATION_OR_SCRIPT"
        | "INVALID_PRODUCT_PHOTOS"
        | "INVALID_BACKDROP"
        | "PRESENTER_NOT_MAPPED"
        | "TEMPLATE_NOT_MAPPED"
        | "BACKDROP_NOT_MAPPED"
        | "PROVIDER_HTTP_ERROR";
      message: string;
    };

/**
 * Builds a verified HeyGen Studio Template request body (POST /v3/templates/{template_id})
 * matching HeyGen's OpenAPI GenerateFromTemplateV3Request schema:
 * - character variable -> existing HeyGen Studio presenter avatar_id (NEVER a product photo)
 * - voice variable -> mapped HeyGen voice_id
 * - text variable -> validated spoken script (<= 15 s)
 * - image variables -> predefined backdrop + 1 to 3 product photos displayed next to presenter
 */
export function buildHeyGenStudioTemplatePayload(params: {
  jobId: string;
  presenter: HeyGenPresenterMappingEntry;
  backdropAssetId: string;
  productPhotos: PrivateProductPhotoRef[];
  scriptText: string;
  aspectRatio: "9:16" | "16:9";
}): Record<string, unknown> {
  const variables: Record<string, unknown> = {
    presenter: {
      type: "character",
      avatar_id: params.presenter.heygenAvatarId,
    },
    voice: {
      type: "voice",
      voice_id: params.presenter.heygenVoiceId,
    },
    script: {
      type: "text",
      content: params.scriptText.trim(),
    },
    backdrop: {
      type: "image",
      asset: { type: "asset_id", asset_id: params.backdropAssetId },
      fit: "cover",
    },
  };

  params.productPhotos.forEach((photo, idx) => {
    const slot = `product_photo_${idx + 1}`;
    variables[slot] = {
      type: "image",
      asset: photo.heygenAssetId
        ? { type: "asset_id", asset_id: photo.heygenAssetId }
        : { type: "url", url: photo.signedStorageUrl },
      fit: "contain",
    };
  });

  const dimension =
    params.aspectRatio === "9:16" ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };

  return {
    title: `Genius Studio ${params.jobId}`,
    caption: false,
    callback_id: params.jobId,
    dimension,
    variables,
  };
}

export async function submitHeyGenAvatarIvStudio(
  req: HeyGenAvatarIvStudioRequest,
  options: HeyGenDispatchOptions = {},
): Promise<HeyGenDispatchResult> {
  const scriptCheck = validateStudioScriptAndDuration(req.scriptText, req.durationSeconds);
  if (!scriptCheck.ok) {
    return {
      ok: false,
      code: "INVALID_DURATION_OR_SCRIPT",
      message: scriptCheck.error,
    };
  }

  if (!isValidStudioBackdropKey(req.backdropKey)) {
    return {
      ok: false,
      code: "INVALID_BACKDROP",
      message: "Décor prédéfini invalide.",
    };
  }

  if (
    req.productPhotos.length < PRODUCT_PHOTO_LIMITS.minCount ||
    req.productPhotos.length > PRODUCT_PHOTO_LIMITS.maxCount
  ) {
    return {
      ok: false,
      code: "INVALID_PRODUCT_PHOTOS",
      message: "Entre 1 et 3 photos produit privées sont requises.",
    };
  }

  for (const photo of req.productPhotos) {
    const pathCheck = validatePrivateProductStoragePath(req.userId, photo.storagePath);
    if (!pathCheck.ok) {
      return {
        ok: false,
        code: "INVALID_PRODUCT_PHOTOS",
        message: pathCheck.error,
      };
    }
    if (!photo.heygenAssetId && !photo.signedStorageUrl) {
      return {
        ok: false,
        code: "INVALID_PRODUCT_PHOTOS",
        message: "Chaque photo produit doit être résolue depuis le stockage privé utilisateur.",
      };
    }
  }

  const env = options.env ?? process.env;
  const presenterMap = parseHeyGenPresenterMap(env);
  const mappedPresenter = presenterMap[req.presenterKey];
  if (!mappedPresenter) {
    return {
      ok: false,
      code: "PRESENTER_NOT_MAPPED",
      message: `Présentateur "${req.presenterKey}" non mappé vers un ID HeyGen Studio autorisé.`,
    };
  }

  const templateMap = parseHeyGenTemplateMap(env);
  const templateId = templateMap[req.aspectRatio];
  if (!templateId) {
    return {
      ok: false,
      code: "TEMPLATE_NOT_MAPPED",
      message: `Aucun template HeyGen Studio configuré pour le format ${req.aspectRatio}.`,
    };
  }

  const backdropMap = parseHeyGenBackdropMap(env);
  const backdropAssetId = backdropMap[req.backdropKey];
  if (!backdropAssetId) {
    return {
      ok: false,
      code: "BACKDROP_NOT_MAPPED",
      message: `Aucun asset de décor HeyGen configuré pour "${req.backdropKey}".`,
    };
  }

  const locks = getHeyGenStudioLockStatus(env);
  if (!locks.ready && !options.allowSimulatedLocks) {
    return {
      ok: false,
      code: "PROVIDER_DISABLED",
      message: locks.blockingReasons.join(" "),
    };
  }

  if (!options.fetchImpl) {
    return {
      ok: false,
      code: "PROVIDER_DISABLED",
      message: "Aucun appel réseau réel HeyGen n'est autorisé dans ce brouillon.",
    };
  }

  const apiKey = env["HEYGEN_API_KEY"]?.trim() ?? "";
  const payload = buildHeyGenStudioTemplatePayload({
    jobId: req.jobId,
    presenter: mappedPresenter,
    backdropAssetId,
    productPhotos: req.productPhotos,
    scriptText: req.scriptText,
    aspectRatio: req.aspectRatio,
  });

  const endpoint = `${HEYGEN_STUDIO_CONFIG.templateApiBaseUrl}/${encodeURIComponent(templateId)}`;
  const response = await options.fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": apiKey,
      "Idempotency-Key": req.jobId,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    return {
      ok: false,
      code: "PROVIDER_HTTP_ERROR",
      message: `HeyGen error [${response.status}]`,
    };
  }

  const body = (await response.json()) as { id?: string; data?: { id?: string; video_id?: string }; video_id?: string };
  const providerJobId = body.id ?? body.data?.id ?? body.data?.video_id ?? body.video_id;
  if (!providerJobId) {
    return {
      ok: false,
      code: "PROVIDER_HTTP_ERROR",
      message: "Réponse HeyGen invalide : identifiant vidéo absent.",
    };
  }

  return { ok: true, providerJobId, templateId, payload };
}
