import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { startVideo, checkVideo, extendVideo } from "@/lib/video.functions";
import { toInlineImage, splitDuration } from "@/lib/image-utils";
import { normalizeUrl, siteName } from "@/lib/link-utils";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { AvatarIvPanel } from "@/components/AvatarIvPanel";
import { StudioPreview } from "@/components/StudioPreview";
import {
  MAX_STUDIO_VIDEO_SECONDS,
  PRODUCT_PHOTO_LIMITS,
  STUDIO_BACKDROPS,
  validateProductPhotoFile,
  type StudioBackdropKey,
} from "@/lib/studio-config";
import amina from "@/assets/avatar-amina.jpg";
import youssouf from "@/assets/avatar-youssouf.jpg";
import sara from "@/assets/avatar-sara.jpg";
import karim from "@/assets/avatar-karim.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Genius AI Studio — Vidéos présentateur et photos produit (15 s max)" },
      { name: "description", content: "Choisissez un présentateur HeyGen Studio, ajoutez 1 à 3 photos produit à côté de lui, rédigez votre texte et choisissez un décor prédéfini (15 s max). Ventes fermées." },
      { property: "og:title", content: "Genius AI Studio — Vidéos présentateur et photos produit" },
      { property: "og:description", content: "Présentateur Studio, 1 à 3 photos produit privées, décor prédéfini et aperçu gratuit (15 s max)." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const AVATARS = [
  { id: "amina", name: "Amina", src: amina },
  { id: "youssouf", name: "Youssouf", src: youssouf },
  { id: "sara", name: "Sara", src: sara },
  { id: "karim", name: "Karim", src: karim },
];

const IDEAS = [
  "Présente notre nouveau parfum avec élégance, slogan : « L'essence de Djibouti »",
  "Pub pour un café local : vapeur, grains torréfiés, ambiance chaleureuse du matin",
  "Vagues turquoise sur une plage de Djibouti, drone lent, lumière dorée",
];

const DURATIONS = [4, 6, 8, 10, 12, 15] as const;
type Phase = "idle" | "working" | "done" | "error";

function Index() {
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState<"16:9" | "9:16">("9:16");
  const [duration, setDuration] = useState<number>(8);
  const [ad, setAd] = useState(true);
  const [avatarId, setAvatarId] = useState<string | null>("amina");
  const [backdropKey, setBackdropKey] = useState<StudioBackdropKey>("boutique_luxe");
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [clips, setClips] = useState<string[]>([]);
  const [playing, setPlaying] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  useEffect(() => () => { alive.current = false; }, []);

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    setPhotoError(null);
    const remaining = PRODUCT_PHOTO_LIMITS.maxCount - photos.length;
    const accepted: { file: File; url: string }[] = [];
    for (const file of Array.from(files)) {
      if (accepted.length >= remaining) break;
      const check = validateProductPhotoFile({ mimeType: file.type, sizeBytes: file.size });
      if (!check.ok) {
        setPhotoError(check.error);
        continue;
      }
      accepted.push({ file, url: URL.createObjectURL(file) });
    }
    if (accepted.length > 0) {
      setPhotos((p) => [...p, ...accepted]);
    }
  };

  const wait = async (id: string, label: string) => {
    while (alive.current) {
      await new Promise((r) => setTimeout(r, 4000));
      const r = await checkVideo({ data: { id } });
      setStatus(`${label} ${r.progress > 0 ? `· ${Math.round(r.progress)} %` : ""}`);
      if (r.status === "completed") return;
      if (r.status === "failed") throw new Error(r.error ?? "La génération a échoué.");
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 3 || phase === "working") return;
    setPhase("working"); setError(null); setClips([]); setPlaying(0);
    try {
      const parts = splitDuration(duration);
      setStatus("Préparation des images…");
      const av = AVATARS.find((a) => a.id === avatarId);
      const avatar = av ? await toInlineImage(av.src, 768) : null;
      const imgs = await Promise.all(photos.map((p) => toInlineImage(p.file)));
      const label1 = parts.length > 1 ? "Tournage partie 1/2" : "Tournage en cours";
      setStatus(label1);
      const r1 = await startVideo({ data: { prompt, aspect, seconds: parts[0], ad, avatar, photos: imgs, link: link.trim() || null } });
      if (!r1.ok) throw new Error(r1.error);
      await wait(r1.id, label1);
      const done = [r1.id];
      if (parts.length > 1) {
        setStatus("Tournage partie 2/2");
        const r2 = await extendVideo({ data: { id: r1.id, prompt, aspect, seconds: parts[1], link: link.trim() || null } });
        if (!r2.ok) throw new Error(r2.error);
        await wait(r2.id, "Tournage partie 2/2");
        done.push(r2.id);
      }
      setClips(done); setPhase("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "La génération a échoué."); setPhase("error");
    }
  };

  const site = useMemo(() => normalizeUrl(link), [link]);
  const linkTouched = link.trim().length > 0 && !site;
  const selectedPresenter = useMemo(() => AVATARS.find((a) => a.id === avatarId) ?? null, [avatarId]);

  const frame = aspect === "16:9" ? "aspect-video" : "mx-auto aspect-[9/16] max-w-xs";

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />
      <main className="relative flex-1">
      <div className="glow-bg pointer-events-none fixed inset-0" />
      <div className="relative mx-auto max-w-3xl px-5 py-12 md:py-20">
        <p className="font-display text-sm uppercase tracking-[0.3em] text-primary">Genius AI Studio</p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-6xl">
          Écrivez une scène.<br /><span className="text-gradient">Regardez-la prendre vie.</span>
        </h1>

        <form onSubmit={submit} noValidate className="mt-10 space-y-6 rounded-2xl border border-border bg-card p-4 shadow-glow md:p-6">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={2000}
            rows={4}
            placeholder="Texte à prononcer par le présentateur (15 secondes max) : présentez votre produit, son avantage et votre offre…"
            className="w-full resize-none bg-transparent text-lg placeholder:text-muted-foreground focus:outline-none"
          />

          <div>
            <Label>Présentateur Studio (aperçu local · mapping HeyGen côté serveur)</Label>
            <div className="flex gap-3 overflow-x-auto pb-1">
              <button type="button" onClick={() => setAvatarId(null)}
                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 text-xs ${avatarId === null ? "border-primary text-foreground" : "border-border text-muted-foreground"}`}>
                Aucun
              </button>
              {AVATARS.map((a) => (
                <button key={a.id} type="button" onClick={() => setAvatarId(a.id)} className="shrink-0 text-center">
                  <img src={a.src} alt={a.name} loading="lazy" width={64} height={64}
                    className={`h-16 w-16 rounded-full border-2 object-cover transition ${avatarId === a.id ? "border-primary scale-105" : "border-border opacity-70 hover:opacity-100"}`} />
                  <span className="mt-1 block text-xs text-muted-foreground">{a.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label>Décor prédéfini</Label>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {STUDIO_BACKDROPS.map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setBackdropKey(b.key)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    backdropKey === b.key
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-background/60 text-muted-foreground hover:border-primary/50"
                  }`}
                >
                  <div className={`mb-2 h-8 w-full rounded-lg bg-gradient-to-br ${b.previewClass}`} />
                  <p className="text-xs font-semibold text-foreground">{b.label}</p>
                  <p className="text-[11px] text-muted-foreground">{b.subtitle}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label>Photos produit à afficher à côté du présentateur · 1 à 3 (JPEG/PNG/WebP, 5 Mo max)</Label>
            <div className="flex flex-wrap gap-3">
              {photos.map((p, i) => (
                <div key={p.url} className="relative">
                  <img src={p.url} alt="" className="h-20 w-20 rounded-xl border border-border object-cover" />
                  <button type="button" aria-label="Retirer" onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))}
                    className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-secondary text-xs text-secondary-foreground">✕</button>
                </div>
              ))}
              {photos.length < 3 && (
                <button type="button" onClick={() => fileRef.current?.click()}
                  className="flex h-20 w-20 items-center justify-center rounded-xl border-2 border-dashed border-border text-2xl text-muted-foreground transition hover:border-primary hover:text-primary">
                  +
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden
                onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
            </div>
            {photoError && <p className="mt-1.5 text-xs text-destructive">{photoError}</p>}
            <p className="mt-1 text-xs text-muted-foreground">
              Stockage privé isolé par compte. Vos photos produit ne créent jamais un avatar.
            </p>
          </div>

          <div>
            <Label>Lien du site ou de la fiche produit</Label>
            <div className={`flex items-center gap-2 rounded-xl border bg-background px-3 transition focus-within:border-primary ${linkTouched ? "border-destructive/60" : "border-border"}`}>
              <span aria-hidden className="text-muted-foreground">↗</span>
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={300}
                placeholder="https://ma-boutique.com/parfum"
                className="w-full bg-transparent py-2.5 text-sm placeholder:text-muted-foreground focus:outline-none"
              />
              {link && (
                <button type="button" aria-label="Retirer le lien" onClick={() => setLink("")}
                  className="h-6 w-6 shrink-0 rounded-full bg-secondary text-xs text-secondary-foreground">✕</button>
              )}
            </div>
            <p className={`mt-1.5 text-xs ${linkTouched ? "text-destructive" : "text-muted-foreground"}`}>
              {linkTouched
                ? "Lien invalide : indique une adresse de site, ex. ma-boutique.com/parfum"
                : site
                  ? `La pub invitera à acheter sur ${siteName(site)}, et un bouton « Visiter » s'affichera sous la vidéo.`
                  : "Optionnel : la pub prononcera le nom du site et finira sur un appel à l'action."}
            </p>
          </div>

          <div>
            <Label>Durée (plafond strict : {MAX_STUDIO_VIDEO_SECONDS} s max)</Label>
            <Seg value={String(duration)} onChange={(v) => setDuration(Number(v))} options={DURATIONS.map((d) => [String(d), `${d} s`])} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Seg value={aspect} onChange={setAspect} options={[["9:16", "Portrait"], ["16:9", "Paysage"]]} />
            <button type="button" onClick={() => setAd(!ad)}
              className={`rounded-full border px-4 py-2 text-sm transition ${ad ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
              {ad ? "✓ " : ""}Style publicitaire
            </button>
            <button type="submit" disabled={phase === "working" || prompt.trim().length < 3}
              className="ml-auto rounded-full bg-primary px-6 py-3 font-display font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-40">
              {phase === "working" ? "Création…" : "Générer"}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Protection crédits : les appels clients vers Lovable AI Gateway sont bloqués par défaut côté serveur.
          </p>
        </form>

        <div className="mt-4 flex flex-wrap gap-2">
          {IDEAS.map((i) => (
            <button key={i} onClick={() => setPrompt(i)} className="rounded-full border border-border px-3 py-1.5 text-left text-xs text-muted-foreground transition hover:border-primary hover:text-foreground">
              {i}
            </button>
          ))}
        </div>

        <section className="mt-10">
          {phase === "working" && (
            <div className={`flex items-center justify-center rounded-2xl border border-border bg-card ${frame}`}>
              <div className="px-4 text-center">
                <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                <p className="mt-4 text-sm text-muted-foreground">{status}</p>
                <p className="mt-1 text-xs text-muted-foreground">Comptez 1 à 3 minutes par partie.</p>
              </div>
            </div>
          )}
          {phase === "error" && error && (
            <p className="rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-sm">{error}</p>
          )}
          {phase === "done" && clips.length > 0 && (
            <div className={aspect === "9:16" ? "mx-auto max-w-xs" : ""}>
              <video key={clips[playing]} src={`/api/video/${clips[playing]}`} controls autoPlay playsInline
                onEnded={() => setPlaying((p) => (p + 1) % clips.length)}
                className="w-full rounded-2xl border border-border shadow-glow" />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {site && (
                  <a href={site} target="_blank" rel="noopener noreferrer"
                    className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition hover:brightness-110">
                    Visiter {siteName(site)} ↗
                  </a>
                )}
                {clips.map((c, i) => (
                  <a key={c} href={`/api/video/${c}?dl=${i + 1}`} target="_blank" rel="noopener"
                    className="rounded-full border border-primary px-5 py-2 text-sm text-primary transition hover:bg-primary hover:text-primary-foreground">
                    Télécharger{clips.length > 1 ? ` partie ${i + 1}` : ""}
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>

        <StudioPreview
          presenter={selectedPresenter}
          backdropKey={backdropKey}
          photos={photos.map((p) => ({ url: p.url, name: p.file.name }))}
          script={prompt}
          aspect={aspect}
          duration={duration}
        />

        <AvatarIvPanel
          selectedAvatarKey={avatarId}
          backdropKey={backdropKey}
          photos={photos}
          prompt={prompt}
          aspect={aspect}
          duration={duration}
        />
      </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</p>;
}

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="inline-flex flex-wrap rounded-full border border-border p-1">
      {options.map(([v, label]) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={`rounded-full px-3 py-1.5 text-sm transition ${value === v ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

