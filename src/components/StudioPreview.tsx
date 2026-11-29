import {
  MAX_STUDIO_VIDEO_SECONDS,
  STUDIO_BACKDROPS,
  validateStudioScriptAndDuration,
  type StudioBackdropKey,
} from "@/lib/studio-config";

export function StudioPreview({
  presenter,
  backdropKey,
  photos,
  script,
  aspect,
  duration,
}: {
  presenter: { id: string; name: string; src: string } | null;
  backdropKey: StudioBackdropKey;
  photos: { url: string; name: string }[];
  script: string;
  aspect: "9:16" | "16:9";
  duration: number;
}) {
  const backdrop = STUDIO_BACKDROPS.find((b) => b.key === backdropKey) ?? STUDIO_BACKDROPS[0]!;
  const check = validateStudioScriptAndDuration(script, duration);
  const isPortrait = aspect === "9:16";

  return (
    <section className="mt-8 space-y-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Aperçu de mise en scène · Gratuit (non payant)
          </p>
          <p className="text-xs text-muted-foreground">
            Le présentateur parle devant le décor choisi ; vos 1 à 3 photos produit apparaissent à côté de lui (elles ne créent jamais d'avatar).
          </p>
        </div>
        <span className="rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground">
          {aspect} · max {MAX_STUDIO_VIDEO_SECONDS} s · 0 crédit
        </span>
      </div>

      <div
        className={`relative overflow-hidden rounded-2xl border ${backdrop.accentClass} bg-gradient-to-br ${backdrop.previewClass} p-4 ${
          isPortrait ? "mx-auto max-w-xs aspect-[9/16]" : "aspect-video w-full"
        } flex flex-col justify-between`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] text-foreground/85">
          <span className="rounded-full bg-background/70 px-2.5 py-0.5 backdrop-blur">
            Décor : {backdrop.label}
          </span>
          <span className="rounded-full bg-background/70 px-2.5 py-0.5 backdrop-blur">
            {duration} s max
          </span>
        </div>

        <div className={`my-auto grid gap-3 ${isPortrait ? "grid-cols-1 py-2" : "grid-cols-2 items-center"}`}>
          <div className="flex flex-col items-center justify-center rounded-xl border border-border/50 bg-background/45 p-3 text-center backdrop-blur-sm">
            {presenter ? (
              <>
                <img
                  src={presenter.src}
                  alt={presenter.name}
                  className="h-24 w-24 rounded-full border-2 border-primary object-cover"
                />
                <p className="mt-2 text-xs font-semibold text-foreground">{presenter.name}</p>
                <p className="text-[11px] text-muted-foreground">Aperçu local (ID HeyGen mappé côté serveur)</p>
              </>
            ) : (
              <p className="py-6 text-xs text-muted-foreground">Sélectionnez un présentateur ci-dessus</p>
            )}
          </div>

          <div className="rounded-xl border border-border/50 bg-background/55 p-3 backdrop-blur-sm">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Photos produit ({photos.length}/3)
            </p>
            {photos.length === 0 ? (
              <p className="py-5 text-center text-xs text-muted-foreground">
                Ajoutez 1 à 3 photos produit pour les afficher à côté du présentateur
              </p>
            ) : (
              <div className={`grid gap-2 ${photos.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                {photos.map((photo, idx) => (
                  <img
                    key={photo.url}
                    src={photo.url}
                    alt={`Produit ${idx + 1} : ${photo.name}`}
                    className="h-20 w-full rounded-lg border border-border bg-background/80 object-contain p-1"
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-background/75 px-3 py-2 text-xs backdrop-blur">
          <p className="line-clamp-2 text-foreground/95">
            {script.trim() || "Votre texte à prononcer s'affichera ici…"}
          </p>
          <p className={`mt-1 text-[11px] ${!check.ok && script.trim().length > 0 ? "text-destructive" : "text-muted-foreground"}`}>
            {script.trim().length === 0
              ? `Plafond strict : ${MAX_STUDIO_VIDEO_SECONDS} secondes max par vidéo.`
              : check.ok
                ? `Durée parlée estimée : ~${check.estimatedSeconds} s (${check.wordCount} mots) · conforme à ${duration} s.`
                : check.error}
          </p>
        </div>
      </div>
    </section>
  );
}
