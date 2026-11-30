import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthSession } from "@/lib/supabase-auth";
import {
  getAccountOverview,
  getAvatarDownloadFn,
  registerProductPhoto,
  requestStudioAvatarJob,
} from "@/lib/studio.functions";
import {
  CREDITS_PER_STUDIO_VIDEO,
  MAX_STUDIO_VIDEO_SECONDS,
  PRODUCT_PHOTO_LIMITS,
  STUDIO_BACKDROPS,
  STUDIO_CREDIT_PACKS,
  validateProductPhotoFile,
  validateStudioScriptAndDuration,
  type StudioBackdropKey,
} from "@/lib/studio-config";

const STATUS_LABELS: Record<string, string> = {
  awaiting_approval: "En attente d'approbation exploitant",
  approved: "Approuvée (adaptateur HeyGen Studio OFF)",
  dispatching: "Envoi",
  processing: "En cours",
  completed: "Terminée",
  rejected: "Refusée (crédit rendu)",
  failed: "Échec (crédit rendu)",
};

function extForMime(mime: string): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

export function AvatarIvPanel({
  selectedAvatarKey,
  backdropKey,
  photos,
  prompt,
  aspect,
  duration,
}: {
  selectedAvatarKey: string | null;
  backdropKey: StudioBackdropKey;
  photos: { file: File; url: string }[];
  prompt: string;
  aspect: "16:9" | "9:16";
  duration: number;
}) {
  const { user, ready } = useAuthSession();
  const queryClient = useQueryClient();
  const fetchOverview = useServerFn(getAccountOverview);
  const registerPhoto = useServerFn(registerProductPhoto);
  const getDownload = useServerFn(getAvatarDownloadFn);
  const download = useMutation({
    mutationFn: (jobId: string) => getDownload({ data: { jobId } }),
    onSuccess: (res) => {
      if (res.ok) window.location.assign(res.url);
      else setNotice({ text: "Téléchargement temporairement indisponible.", isError: true });
    },
    onError: () => setNotice({ text: "Téléchargement temporairement indisponible.", isError: true }),
  });
  const submitJob = useServerFn(requestStudioAvatarJob);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);

  const { data: overview } = useQuery({
    queryKey: ["account-overview", user?.id ?? "anon"],
    queryFn: () => fetchOverview(),
    enabled: Boolean(user?.id),
  });

  const authorizedAssets = useMemo(
    () => (overview?.assets ?? []).filter((a) => a.is_authorized && a.consent_confirmed),
    [overview?.assets],
  );
  const matchedAsset = useMemo(
    () => authorizedAssets.find((a) => a.asset_key === selectedAvatarKey) ?? null,
    [authorizedAssets, selectedAvatarKey],
  );
  const scriptValidation = useMemo(
    () => validateStudioScriptAndDuration(prompt, duration),
    [prompt, duration],
  );
  const backdropLabel = useMemo(
    () => STUDIO_BACKDROPS.find((b) => b.key === backdropKey)?.label ?? backdropKey,
    [backdropKey],
  );
  const featuredPack = STUDIO_CREDIT_PACKS.find((p) => p.featured) ?? STUDIO_CREDIT_PACKS[0]!;

  const mutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Connexion obligatoire pour soumettre une demande vidéo.");
      if (!matchedAsset) throw new Error("Sélectionnez un présentateur ci-dessus.");
      if (!scriptValidation.ok) throw new Error(scriptValidation.error);
      if (photos.length < PRODUCT_PHOTO_LIMITS.minCount || photos.length > PRODUCT_PHOTO_LIMITS.maxCount) {
        throw new Error("Ajoutez entre 1 et 3 photos produit avant de soumettre.");
      }

      // Upload 1..3 product photos to private per-user Supabase Storage bucket (never arbitrary URLs)
      const uploadedIds: string[] = [];
      for (const item of photos) {
        const check = validateProductPhotoFile({
          mimeType: item.file.type,
          sizeBytes: item.file.size,
        });
        if (!check.ok) throw new Error(check.error);

        const uniqueName =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? `${crypto.randomUUID()}.${extForMime(item.file.type)}`
            : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${extForMime(item.file.type)}`;
        const storagePath = `${user.id}/${uniqueName}`;

        const { error: uploadError } = await supabase.storage
          .from(PRODUCT_PHOTO_LIMITS.bucket)
          .upload(storagePath, item.file, {
            contentType: item.file.type,
            upsert: false,
          });
        if (uploadError) {
          throw new Error(`Échec de l'envoi privé de "${item.file.name}" : ${uploadError.message}`);
        }

        const reg = await registerPhoto({
          data: {
            storagePath,
            originalFilename: item.file.name || uniqueName,
            mimeType: item.file.type,
            sizeBytes: item.file.size,
          },
        });
        if (!reg.ok) throw new Error(reg.error);
        uploadedIds.push(reg.photo.id);
      }

      const idempotencyKey =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? `req_${crypto.randomUUID()}`
          : `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      return submitJob({
        data: {
          assetId: matchedAsset.id,
          presenterKey: matchedAsset.asset_key,
          backdropKey,
          productPhotoIds: uploadedIds,
          scriptText: prompt.trim(),
          aspectRatio: aspect,
          durationSeconds: duration,
          idempotencyKey,
        },
      });
    },
    onSuccess: (res) => {
      if (res.ok) {
        setNotice({
          text: res.duplicate
            ? "Demande déjà enregistrée (doublon ignoré, aucun double débit)."
            : `Demande Avatar IV Studio mise en file d'approbation (${res.estimatedCredits} crédit vidéo réservé, photos sauvegardées en privé). Aucun appel HeyGen lancé.`,
          isError: false,
        });
        queryClient.invalidateQueries({ queryKey: ["account-overview"] });
      } else {
        setNotice({ text: res.error, isError: true });
      }
    },
    onError: (err) => setNotice({ text: err instanceof Error ? err.message : "Erreur inattendue.", isError: true }),
  });

  const canSubmit =
    !mutation.isPending &&
    Boolean(matchedAsset) &&
    scriptValidation.ok &&
    photos.length >= PRODUCT_PHOTO_LIMITS.minCount &&
    photos.length <= PRODUCT_PHOTO_LIMITS.maxCount &&
    !overview?.account.billing_blocked &&
    (overview?.account.video_credits ?? 0) >= CREDITS_PER_STUDIO_VIDEO;

  return (
    <section className="mt-10 space-y-6 rounded-2xl border border-border bg-card p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            HeyGen Avatar IV Studio · Adaptateur OFF
          </p>
          <h2 className="mt-1 font-display text-xl font-bold">
            Demande vidéo (15 s max) avec approbation exploitant
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Coût client : <strong className="text-foreground">1 crédit vidéo = 1 vidéo jusqu'à {MAX_STUDIO_VIDEO_SECONDS} s</strong>.
            Présentateur existant + 1 à 3 photos produit privées à côté de lui + décor prédéfini (l'adaptateur HeyGen reste OFF).
          </p>
        </div>
        <Link to="/pricing" className="rounded-full border border-border px-4 py-1.5 text-xs text-muted-foreground hover:border-primary hover:text-foreground">
          Packs dès $9.90 HT · {featuredPack.name} {featuredPack.credits} crédits ({featuredPack.amountUsdLabel})
        </Link>
      </div>

      {!ready ? (
        <p className="text-xs text-muted-foreground">Vérification de session…</p>
      ) : !user ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-4 text-xs">
          <p className="text-muted-foreground">
            Compte connecté obligatoire pour acheter un pack, sauvegarder vos photos produit privées et soumettre une demande vidéo.
          </p>
          <Link to="/auth" className="rounded-full bg-primary px-4 py-1.5 font-semibold text-primary-foreground">
            Connexion
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="rounded-full border border-border bg-background px-3 py-1">
              Crédits vidéo (15 s) : <strong>{overview?.account.video_credits ?? 0}</strong>
            </span>
            <span className="rounded-full border border-border bg-background px-3 py-1">
              Réservés : <strong>{overview?.account.reserved_video_credits ?? 0}</strong>
            </span>
            <span className="rounded-full border border-border bg-background px-3 py-1 text-muted-foreground">
              Essai (jamais débité) : {overview?.account.trial_credits ?? 0}
            </span>
            {(overview?.account.purchased_credits ?? 0) > 0 && (
              <span className="rounded-full border border-border bg-background px-3 py-1 text-muted-foreground">
                Ancien solde non converti : {overview?.account.purchased_credits}
              </span>
            )}
            {overview?.account.billing_blocked && (
              <span className="rounded-full border border-destructive/60 bg-destructive/10 px-3 py-1 text-destructive">
                Compte bloqué (remboursement / contestation)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-4 text-xs">
            <div className="space-y-1 text-muted-foreground">
              <p>
                Présentateur : <strong className="text-foreground">{matchedAsset?.label ?? "Choisissez un présentateur ci-dessus"}</strong> · Décor : <strong className="text-foreground">{backdropLabel}</strong>
              </p>
              <p>
                Photos produit privées : <strong className="text-foreground">{photos.length}/3</strong> (1 à 3 requises, JPEG/PNG/WebP, 5 Mo max)
              </p>
            </div>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => mutation.mutate()}
              className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-40"
            >
              {mutation.isPending ? "Envoi privé et réservation…" : "Soumettre pour approbation (1 crédit vidéo)"}
            </button>
          </div>

          {notice && (
            <p role="status" className={`rounded-xl p-3 text-xs ${notice.isError ? "border border-destructive/40 bg-destructive/10 text-destructive" : "border border-primary/40 bg-primary/10 text-foreground"}`}>
              {notice.text}
            </p>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Historique de vos demandes ({overview?.jobs.length ?? 0})
            </p>
            {!overview?.jobs.length ? (
              <p className="text-xs text-muted-foreground">Aucune demande enregistrée sur ce compte.</p>
            ) : (
              <ul className="space-y-2">
                {overview.jobs.map((job) => (
                  <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background/50 px-3 py-2 text-xs">
                    <span className="truncate max-w-md text-foreground">
                      {job.script_text || job.prompt}
                    </span>
                    <span className="text-muted-foreground">
                      {job.backdrop_key ? `${job.backdrop_key} · ` : ""}
                      {Array.isArray(job.product_photo_ids) && job.product_photo_ids.length > 0
                        ? `${job.product_photo_ids.length} photo(s) · `
                        : ""}
                      {job.duration_seconds} s · {job.estimated_credits}{" "}
                      {job.credit_unit === "video_15s" ? "crédit vidéo" : "crédits (ancien)"} ·{" "}
                      <strong>{STATUS_LABELS[job.status] ?? job.status}</strong>
                    </span>
                    {job.status === "completed" && job.credit_unit === "video_15s" && (
                      <button type="button" disabled={download.isPending} onClick={() => download.mutate(job.id)}
                        className="rounded-full border border-border px-3 py-1.5 text-foreground">
                        Télécharger ma vidéo
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
