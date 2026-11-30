import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  CREDITS_PER_STUDIO_VIDEO,
  HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP,
  MAX_STUDIO_VIDEO_SECONDS,
  MIN_STUDIO_VIDEO_SECONDS,
  PRODUCT_PHOTO_LIMITS,
  SALES_OPEN,
  estimateScriptDurationSeconds,
  getConfiguredPacksStatus,
  getPackDefinitionBySku,
  isValidStudioBackdropKey,
  resolvePackPriceId,
  validatePrivateProductStoragePath,
  validateProductPhotoFile,
  validateStudioScriptAndDuration,
} from "./studio-config";

const createOrderSchema = z.object({
  sku: z.enum(["decouverte", "createur", "pro"]),
});

const registerPhotoSchema = z.object({
  storagePath: z.string().trim().min(5).max(300),
  originalFilename: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(3).max(60),
  sizeBytes: z.number().int().positive().max(PRODUCT_PHOTO_LIMITS.maxBytes),
});

const deletePhotoSchema = z.object({
  photoId: z.string().uuid(),
});

const requestStudioJobSchema = z.object({
  assetId: z.string().uuid(),
  presenterKey: z.string().trim().min(1).max(60),
  backdropKey: z.string().trim().min(1).max(60),
  productPhotoIds: z
    .array(z.string().uuid())
    .min(PRODUCT_PHOTO_LIMITS.minCount)
    .max(PRODUCT_PHOTO_LIMITS.maxCount),
  scriptText: z.string().trim().min(3).max(500),
  aspectRatio: z.enum(["9:16", "16:9"]),
  durationSeconds: z.number().int().min(MIN_STUDIO_VIDEO_SECONDS).max(MAX_STUDIO_VIDEO_SECONDS),
  idempotencyKey: z.string().trim().min(8).max(120),
});

const decideJobSchema = z.object({
  jobId: z.string().uuid(),
  decision: z.enum(["approve", "reject"]),
  notes: z.string().trim().max(500).optional(),
});

const dispatchJobSchema = z.object({
  jobId: z.string().uuid(),
});

export const getAccountOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [
      { data: account },
      { data: isAdmin },
      { data: assets },
      { data: jobs },
      { data: orders },
      { data: productPhotos },
    ] = await Promise.all([
      supabase
        .from("credit_accounts")
        .select(
          "video_credits, reserved_video_credits, purchased_credits, trial_credits, reserved_credits, billing_blocked, billing_block_reason",
        )
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase
        .from("avatar_assets")
        .select("id, asset_key, label, source_type, is_authorized, consent_confirmed")
        .eq("active", true)
        .order("created_at", { ascending: true }),
      supabase
        .from("avatar_jobs")
        .select(
          "id, asset_id, presenter_key, backdrop_key, product_photo_ids, prompt, script_text, aspect_ratio, duration_seconds, estimated_credits, estimated_provider_cost_usd, credit_unit, status, approval_notes, failure_reason, created_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("paddle_orders")
        .select(
          "id, sku, paddle_price_id, amount_cents, currency, quantity, credits_to_grant, credit_unit, status, created_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("product_photo_uploads")
        .select("id, storage_path, original_filename, mime_type, size_bytes, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const { getHeyGenStudioLockStatus } = await import("./heygen.server");
    const heygenLocks = getHeyGenStudioLockStatus();

    return {
      userId,
      isAdmin: Boolean(isAdmin),
      account: account ?? {
        video_credits: 0,
        reserved_video_credits: 0,
        purchased_credits: 0,
        trial_credits: 0,
        reserved_credits: 0,
        billing_blocked: false,
        billing_block_reason: null,
      },
      assets: assets ?? [],
      jobs: jobs ?? [],
      orders: orders ?? [],
      productPhotos: productPhotos ?? [],
      salesOpen: SALES_OPEN,
      packsStatus: getConfiguredPacksStatus(),
      paddleConfigured: Boolean(
        process.env["PADDLE_API_KEY"] &&
          process.env["PADDLE_WEBHOOK_SECRET"] &&
          process.env["PADDLE_CLIENT_TOKEN"],
      ),
      heygenLocks,
      aiGatewayBlocked: process.env["ALLOW_CLIENT_AI_GATEWAY"] !== "true",
    };
  });

/** Register a private user-owned product photo uploaded to Supabase Storage (no arbitrary URLs). */
export const registerProductPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => registerPhotoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const fileCheck = validateProductPhotoFile({
      mimeType: data.mimeType,
      sizeBytes: data.sizeBytes,
    });
    if (!fileCheck.ok) {
      return { ok: false as const, code: fileCheck.code, error: fileCheck.error };
    }

    const pathCheck = validatePrivateProductStoragePath(context.userId, data.storagePath);
    if (!pathCheck.ok) {
      return { ok: false as const, code: pathCheck.code, error: pathCheck.error };
    }

    // Verify the file exists in this user's private folder in the private bucket
    const folder = context.userId;
    const filename = pathCheck.normalizedPath.slice(folder.length + 1);
    const { data: listed, error: listErr } = await context.supabase.storage
      .from(PRODUCT_PHOTO_LIMITS.bucket)
      .list(folder, { search: filename, limit: 5 });

    const found = (listed ?? []).some((item) => item.name === filename);
    if (listErr || !found) {
      return {
        ok: false as const,
        code: "file_not_found_in_private_storage" as const,
        error: "Photo introuvable dans votre espace privé de stockage.",
      };
    }

    const { data: inserted, error } = await context.supabase
      .from("product_photo_uploads")
      .insert({
        user_id: context.userId,
        storage_bucket: PRODUCT_PHOTO_LIMITS.bucket,
        storage_path: pathCheck.normalizedPath,
        original_filename: data.originalFilename.slice(0, 160),
        mime_type: data.mimeType,
        size_bytes: data.sizeBytes,
      })
      .select("id, storage_path, original_filename, mime_type, size_bytes, created_at")
      .single();

    if (error || !inserted) {
      return {
        ok: false as const,
        code: "register_photo_failed" as const,
        error: "Impossible d'enregistrer la photo produit privée.",
      };
    }

    return { ok: true as const, photo: inserted };
  });

/** Delete a user's own private product photo from registry and private storage. */
export const deleteProductPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => deletePhotoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: row } = await context.supabase
      .from("product_photo_uploads")
      .select("id, storage_path")
      .eq("id", data.photoId)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (!row) {
      return { ok: false as const, error: "Photo produit introuvable." };
    }

    await context.supabase.storage.from(PRODUCT_PHOTO_LIMITS.bucket).remove([row.storage_path]);
    await context.supabase
      .from("product_photo_uploads")
      .delete()
      .eq("id", row.id)
      .eq("user_id", context.userId);

    return { ok: true as const };
  });

/**
 * Server-owned Paddle Sandbox order creation attached to the authenticated customer.
 * Strictly validates SKU (decouverte | createur | pro), reads dedicated env sandbox price ID
 * with ZERO fallback on legacy 12 USD / 300 credits price, and remains blocked while SALES_OPEN=false.
 */
export const createPaddleSandboxOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => createOrderSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { canStartSandboxCheckout, createSandboxTransaction } = await import("./paddle-checkout.server");
    if (!canStartSandboxCheckout(context.userId, process.env)) {
      return {
        ok: false as const,
        code: "SALES_CLOSED" as const,
        error: "Aucune vente n'est ouverte actuellement. Le paiement reste désactivé en phase de vérification.",
      };
    }

    const pack = getPackDefinitionBySku(data.sku);
    if (!pack) {
      return { ok: false as const, code: "UNKNOWN_PACK" as const, error: "Pack invalide." };
    }

    const priceId = resolvePackPriceId(pack, process.env);
    if (!priceId) {
      return {
        ok: false as const,
        code: "PACK_PRICE_NOT_CONFIGURED" as const,
        error: `Identifiant de prix Paddle Sandbox non configuré (${pack.priceIdEnvVar}). Aucun repli sur l'ancien prix.`,
      };
    }

    const clientToken = process.env["PADDLE_CLIENT_TOKEN"]?.trim();
    const webhookSecret = process.env["PADDLE_WEBHOOK_SECRET"]?.trim();
    const apiKey = process.env["PADDLE_API_KEY"]?.trim() ?? "";
    if (!clientToken?.startsWith("test_") || !webhookSecret || !apiKey.startsWith("pdl_sdbx_")) {
      return {
        ok: false as const,
        code: "PADDLE_NOT_CONFIGURED" as const,
        error: "Configuration Paddle Sandbox manquante côté serveur (clés non renseignées).",
      };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: account } = await supabaseAdmin
      .from("credit_accounts")
      .select("billing_blocked")
      .eq("user_id", context.userId)
      .maybeSingle();

    if (account?.billing_blocked) {
      return {
        ok: false as const,
        code: "BILLING_BLOCKED" as const,
        error: "Compte bloqué suite à un remboursement ou une contestation.",
      };
    }

    const { data: order, error } = await supabaseAdmin
      .from("paddle_orders")
      .insert({
        user_id: context.userId,
        sku: pack.sku,
        paddle_price_id: priceId,
        amount_cents: pack.amountCents,
        currency: pack.currency,
        quantity: pack.quantity,
        credits_to_grant: pack.credits,
        credit_unit: pack.creditUnit,
        status: "pending",
      })
      .select("id, sku, paddle_price_id, amount_cents, currency, quantity, credits_to_grant, credit_unit, status")
      .single();

    if (error || !order) {
      return {
        ok: false as const,
        code: "ORDER_CREATE_FAILED" as const,
        error: "Impossible de créer la commande serveur.",
      };
    }

    try {
      const transactionId = await createSandboxTransaction(apiKey, { id: order.id, priceId });
      const { data: bound, error: bindingError } = await supabaseAdmin
        .from("paddle_orders")
        .update({ checkout_transaction_id: transactionId })
        .eq("id", order.id)
        .eq("status", "pending")
        .select("id")
        .single();
      if (bindingError || !bound) throw new Error("paddle_binding_failed");
      return { ok: true as const, transactionId, clientToken };
    } catch {
      return { ok: false as const, code: "CHECKOUT_FAILED" as const, error: "Impossible d’ouvrir le paiement de test." };
    }
  });

/**
 * Reserve 1 video credit (max 15 s) — NEVER trial credits, NEVER legacy balances —
 * and queue a HeyGen Avatar IV Studio request (presenter + 1–3 private product photos + backdrop + validated script)
 * for mandatory operator approval.
 */
export const requestStudioAvatarJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => requestStudioJobSchema.parse(d))
  .handler(async ({ data, context }) => {
    if (!isValidStudioBackdropKey(data.backdropKey)) {
      return { ok: false as const, code: "invalid_backdrop", error: "Décor prédéfini invalide." };
    }

    const scriptCheck = validateStudioScriptAndDuration(data.scriptText, data.durationSeconds);
    if (!scriptCheck.ok) {
      return { ok: false as const, code: scriptCheck.code, error: scriptCheck.error };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: result, error } = await supabaseAdmin.rpc("reserve_studio_avatar_job", {
      _user_id: context.userId,
      _idempotency_key: data.idempotencyKey,
      _asset_id: data.assetId,
      _presenter_key: data.presenterKey,
      _backdrop_key: data.backdropKey,
      _product_photo_ids: data.productPhotoIds,
      _prompt: data.scriptText,
      _script_text: data.scriptText,
      _aspect_ratio: data.aspectRatio,
      _duration_seconds: data.durationSeconds,
    });

    if (error) {
      return { ok: false as const, error: "Échec lors de la réservation de la demande." };
    }

    const res = result as {
      ok?: boolean;
      duplicate?: boolean;
      job_id?: string;
      status?: string;
      estimated_credits?: number;
      estimated_provider_cost_usd?: number;
      error?: string;
    } | null;

    if (!res?.ok) {
      const messages: Record<string, string> = {
        billing_blocked: "Compte bloqué suite à un remboursement ou une contestation.",
        presenter_not_authorized: "Présentateur non autorisé.",
        product_photo_not_owned: "Toutes les photos produit doivent appartenir à votre espace privé.",
        invalid_product_photo_count: "Ajoutez entre 1 et 3 photos produit privées.",
        duplicate_product_photos: "Chaque photo produit ne peut être sélectionnée qu'une fois.",
        duration_out_of_range: "Durée strictement plafonnée entre 4 et 15 secondes.",
        missing_backdrop: "Sélectionnez un décor prédéfini.",
        insufficient_video_credits:
          "Crédits vidéo insuffisants (1 crédit = 1 vidéo max 15 s ; les crédits d'essai et anciens soldes ne sont jamais débités).",
      };
      return {
        ok: false as const,
        code: res?.error ?? "reserve_failed",
        error: messages[res?.error ?? ""] ?? "Impossible d'enregistrer la demande.",
      };
    }

    return {
      ok: true as const,
      duplicate: Boolean(res.duplicate),
      jobId: res.job_id ?? "",
      status: res.status ?? "awaiting_approval",
      estimatedCredits: res.estimated_credits ?? CREDITS_PER_STUDIO_VIDEO,
      estimatedProviderCostUsd: res.estimated_provider_cost_usd ?? HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP,
    };
  });

/** Admin-only queue of Avatar IV Studio requests awaiting operator approval. */
export const listApprovalQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) {
      return { ok: false as const, error: "Accès réservé à l'exploitant administrateur.", jobs: [], heygenLocks: null };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: jobs }, { data: profiles }, { data: assets }, { data: uploads }] = await Promise.all([
      supabaseAdmin
        .from("avatar_jobs")
        .select(
          "id, user_id, asset_id, presenter_key, backdrop_key, product_photo_ids, prompt, script_text, aspect_ratio, duration_seconds, estimated_credits, estimated_provider_cost_usd, credit_unit, status, approval_notes, failure_reason, created_at, approved_at, rejected_at",
        )
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin.from("profiles").select("id, email, full_name"),
      supabaseAdmin.from("avatar_assets").select("id, asset_key, label"),
      supabaseAdmin.from("product_photo_uploads").select("id, storage_path, original_filename, mime_type, size_bytes"),
    ]);

    const emailById = new Map((profiles ?? []).map((p) => [p.id, p.email ?? p.id]));
    const assetById = new Map((assets ?? []).map((a) => [a.id, a.label]));
    const uploadById = new Map((uploads ?? []).map((u) => [u.id, u]));
    const { getHeyGenStudioLockStatus } = await import("./heygen.server");

    return {
      ok: true as const,
      jobs: (jobs ?? []).map((j) => ({
        ...j,
        requesterEmail: emailById.get(j.user_id) ?? j.user_id,
        assetLabel: assetById.get(j.asset_id) ?? j.asset_id,
        estimatedScriptSeconds: estimateScriptDurationSeconds(j.script_text),
        productPhotoCount: (j.product_photo_ids ?? []).length,
        productPhotoNames: (j.product_photo_ids ?? [])
          .map((pid) => uploadById.get(pid)?.original_filename ?? pid)
          .slice(0, 3),
      })),
      heygenLocks: getHeyGenStudioLockStatus(),
    };
  });

/** Admin-only approval or rejection (rejection refunds reserved credits strictly once). */
export const decideAvatarJobFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => decideJobSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) {
      return { ok: false as const, error: "Accès réservé à l'exploitant administrateur." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("decide_avatar_job", {
      _admin_id: context.userId,
      _job_id: data.jobId,
      _decision: data.decision,
      _notes: data.notes ?? "",
    });

    if (error) {
      return { ok: false as const, error: "Impossible de traiter la décision." };
    }
    const res = result as { ok?: boolean; status?: string; error?: string; refunded_credits?: number } | null;
    if (!res?.ok) {
      return { ok: false as const, error: res?.error ?? "Décision refusée." };
    }
    return {
      ok: true as const,
      status: res.status ?? data.decision,
      refundedCredits: res.refunded_credits ?? 0,
    };
  });

/** Admin-only dispatch trigger: stays hard-blocked while HeyGen Studio locks are not satisfied. */
export const dispatchAvatarJobFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => dispatchJobSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) {
      return { ok: false as const, error: "Accès réservé à l'exploitant administrateur." };
    }

    const { getHeyGenStudioLockStatus } = await import("./heygen.server");
    const locks = getHeyGenStudioLockStatus();
    if (!locks.ready) {
      return {
        ok: false as const,
        code: "PROVIDER_DISABLED" as const,
        error: locks.blockingReasons.join(" "),
      };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { dispatchApprovedStudioJob } = await import("./studio-dispatch.server");
    const { submitHeyGenAvatarIvStudio, parseHeyGenPresenterMap, parseHeyGenTemplateMap, parseHeyGenBackdropMap } =
      await import("./heygen.server");
    const { data: job, error: jobError } = await supabaseAdmin.from("avatar_jobs")
      .select("id,user_id,presenter_key,backdrop_key,product_photo_ids,script_text,aspect_ratio,duration_seconds,status")
      .eq("id", data.jobId)
      .maybeSingle();
    if (jobError || !job || job.status !== "approved") {
      return { ok: false as const, error: "Demande non approuvée ou déjà transmise." };
    }
    const { presenter_key: presenterKey, backdrop_key: backdropKey, aspect_ratio: aspectRatio } = job;
    const photoIds = job.product_photo_ids ?? [];
    if (!presenterKey || !backdropKey || !isValidStudioBackdropKey(backdropKey) ||
        (aspectRatio !== "9:16" && aspectRatio !== "16:9") ||
        !Object.hasOwn(parseHeyGenPresenterMap(), presenterKey) ||
        !parseHeyGenTemplateMap()[aspectRatio] || !parseHeyGenBackdropMap()[backdropKey] ||
        !validateStudioScriptAndDuration(job.script_text, job.duration_seconds).ok ||
        photoIds.length < PRODUCT_PHOTO_LIMITS.minCount || photoIds.length > PRODUCT_PHOTO_LIMITS.maxCount ||
        new Set(photoIds).size !== photoIds.length) {
      return { ok: false as const, error: "Paramètres ou correspondances HeyGen incomplets pour cette demande." };
    }
    const { data: uploadRows, error: uploadError } = await supabaseAdmin.from("product_photo_uploads")
      .select("id,storage_path")
      .eq("user_id", job.user_id)
      .in("id", photoIds);
    if (uploadError || uploadRows?.length !== photoIds.length) {
      return { ok: false as const, error: "Photos privées de cette demande introuvables." };
    }
    const paths = new Map(uploadRows.map((row) => [row.id, row.storage_path]));
    const photos: Array<{ id: string; storagePath: string; signedStorageUrl: string }> = [];
    for (const id of photoIds) {
      const storagePath = paths.get(id);
      if (!storagePath || !validatePrivateProductStoragePath(job.user_id, storagePath).ok) {
        return { ok: false as const, error: "Photos privées de cette demande invalides." };
      }
      const { data: signed, error } = await supabaseAdmin.storage.from("product-photos").createSignedUrl(storagePath, 600);
      if (error || !signed?.signedUrl) {
        return { ok: false as const, error: "Impossible de préparer les photos privées." };
      }
      photos.push({ id, storagePath, signedStorageUrl: signed.signedUrl });
    }

    return dispatchApprovedStudioJob({
      claim: async () => {
        const { data: claim, error } = await supabaseAdmin.rpc("claim_avatar_dispatch", {
          _admin_id: context.userId, _job_id: job.id,
        });
        if (error) throw error;
        return (claim as { ok?: boolean } | null)?.ok === true;
      },
      submit: () => submitHeyGenAvatarIvStudio({
        jobId: job.id, userId: job.user_id, presenterKey, backdropKey, productPhotos: photos,
        scriptText: job.script_text, aspectRatio, durationSeconds: job.duration_seconds,
      }, { fetchImpl: fetch }),
      markProcessing: async (providerJobId) => {
        const { data: saved, error } = await supabaseAdmin.from("avatar_jobs")
          .update({ status: "processing", provider_job_id: providerJobId, updated_at: new Date().toISOString() })
          .eq("id", job.id).eq("status", "dispatching").select("id").maybeSingle();
        return !error && Boolean(saved);
      },
    });
  });

/** Reconcile a previously approved provider job. This polls status; it never creates a render. */
export const refreshAvatarDeliveryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => dispatchJobSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) return { ok: false as const, message: "Accès réservé à l’exploitant." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { parseStudioVideoStatus, readStudioMP4, studioOutputKey, STUDIO_OUTPUT_BUCKET } =
      await import("./studio-delivery.server");
    const { data: job, error } = await supabaseAdmin.from("avatar_jobs")
      .select("id,user_id,provider_job_id,duration_seconds,status,provider,credit_unit")
      .eq("id", data.jobId).maybeSingle();
    if (error || !job || job.provider !== "heygen_avatar_iv_studio" || job.credit_unit !== "video_15s") {
      return { ok: false as const, message: "Rendu Studio introuvable." };
    }
    if (job.status === "completed" || job.status === "failed") {
      return { ok: true as const, message: "Ce rendu a déjà été traité." };
    }
    const providerId = job.provider_job_id;
    const apiKey = process.env["HEYGEN_API_KEY"]?.trim();
    if (job.status !== "processing" || !providerId || !/^[a-zA-Z0-9_-]{4,120}$/.test(providerId) || !apiKey) {
      return { ok: false as const, message: "Aucun rendu HeyGen confirmé à vérifier." };
    }
    const key = studioOutputKey(job.user_id, job.id);
    if (!key) return { ok: false as const, message: "Référence vidéo invalide." };

    try {
      const response = await fetch(`https://api.heygen.com/v3/videos/${encodeURIComponent(providerId)}`, {
        headers: { "X-Api-Key": apiKey }, redirect: "error", signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error("status_unavailable");
      const result = parseStudioVideoStatus(await response.json(), providerId, job.duration_seconds);
      if (result.state === "wait") return { ok: true as const, message: "Rendu ou métadonnées encore en attente. Aucun crédit modifié." };

      if (result.state === "ready") {
        const storage = supabaseAdmin.storage.from(STUDIO_OUTPUT_BUCKET);
        const { data: exists } = await storage.exists(key);
        if (!exists) {
          const video = await readStudioMP4(result.url, process.env["HEYGEN_VIDEO_DOWNLOAD_HOSTS"] ?? "");
          const { error: uploadError } = await storage.upload(key, video, { contentType: "video/mp4", upsert: false });
          if (uploadError && !(await storage.exists(key)).data) throw uploadError;
        }
      }
      const { data: settled, error: settleError } = await supabaseAdmin.rpc("settle_avatar_job", {
        _job_id: job.id,
        _provider_job_id: providerId,
        _outcome: result.state === "ready" ? "completed" : "failed",
        ...(result.state === "ready" ? { _output_url: key } : { _failure_reason: result.reason }),
      });
      if (settleError || !(settled as { ok?: boolean } | null)?.ok) throw new Error("settlement_unconfirmed");
      return { ok: true as const, message: result.state === "ready" ? "Vidéo disponible dans l’espace du client." : result.reason };
    } catch {
      return { ok: false as const, message: "Vérification ou livraison indisponible. Aucun nouveau rendu n’a été lancé." };
    }
  });

/** Only the authenticated owner can mint a short-lived download for a completed Studio job. */
export const getAvatarDownloadFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => dispatchJobSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: job } = await context.supabase.from("avatar_jobs")
      .select("id,output_url").eq("id", data.jobId).eq("user_id", context.userId)
      .eq("status", "completed").eq("credit_unit", "video_15s").maybeSingle();
    const { studioOutputKey, STUDIO_OUTPUT_BUCKET } = await import("./studio-delivery.server");
    const key = studioOutputKey(context.userId, data.jobId);
    if (!job || !key || job.output_url !== key) return { ok: false as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: link } = await supabaseAdmin.storage.from(STUDIO_OUTPUT_BUCKET)
      .createSignedUrl(key, 90, { download: `genius-${job.id}.mp4` });
    return link?.signedUrl ? { ok: true as const, url: link.signedUrl } : { ok: false as const };
  });
