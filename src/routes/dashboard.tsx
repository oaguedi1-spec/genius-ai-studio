import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { PublicPageLayout } from "@/components/SiteChrome";
import { useAuthSession } from "@/lib/supabase-auth";
import { getAccountOverview } from "@/lib/studio.functions";
import { getMyLibraryAndHistory } from "@/lib/account.functions";
import { getPackDefinitionBySku, SALES_OPEN, STUDIO_BACKDROPS } from "@/lib/studio-config";
import {
  formatDateFr,
  formatUsdCents,
  JOB_STATUS_LABELS,
  LEDGER_BUCKET_LABELS,
  LEDGER_KIND_LABELS,
  ORDER_STATUS_LABELS,
  safeHttpsUrl,
} from "@/lib/labels";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Mon espace — Genius AI Studio" },
      { name: "description", content: "Vos crédits vidéo, vos demandes, votre bibliothèque de vidéos et vos commandes." },
      { property: "og:title", content: "Mon espace — Genius AI Studio" },
      { property: "og:description", content: "Crédits, demandes, bibliothèque et commandes de votre compte Genius AI Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardPage,
});

const PENDING_STATUSES = new Set(["awaiting_approval", "approved", "dispatching", "processing"]);
const CLOSED_STATUSES = new Set(["rejected", "failed"]);

function backdropLabel(key: string | null): string | null {
  if (!key) return null;
  return STUDIO_BACKDROPS.find((b) => b.key === key)?.label ?? key;
}

function DashboardPage() {
  const { user, ready } = useAuthSession();
  const fetchOverview = useServerFn(getAccountOverview);
  const fetchLibrary = useServerFn(getMyLibraryAndHistory);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: overview, isLoading: overviewLoading } = useQuery({
    queryKey: ["account-overview", user?.id ?? "anon"],
    queryFn: () => fetchOverview(),
    enabled: Boolean(user?.id),
  });

  const { data: library, isLoading: libraryLoading } = useQuery({
    queryKey: ["my-library", user?.id ?? "anon"],
    queryFn: () => fetchLibrary(),
    enabled: Boolean(user?.id),
  });

  async function copyScript(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 2000);
    } catch {
      setCopiedId(null);
    }
  }

  if (!ready) {
    return (
      <PublicPageLayout title="Mon espace" subtitle="Vos crédits, vos demandes et vos vidéos.">
        <p className="text-muted-foreground">Chargement de la session…</p>
      </PublicPageLayout>
    );
  }

  if (!user) {
    return (
      <PublicPageLayout title="Mon espace" subtitle="Vos crédits, vos demandes et vos vidéos.">
        <div className="rounded-2xl border border-border bg-card p-6">
          <p>Connectez-vous pour voir vos crédits, vos demandes et votre bibliothèque de vidéos.</p>
          <Link to="/auth" className="mt-4 inline-block rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground">
            Se connecter
          </Link>
        </div>
      </PublicPageLayout>
    );
  }

  const account = overview?.account;
  const jobs = overview?.jobs ?? [];
  const orders = overview?.orders ?? [];
  const pendingCount = jobs.filter((j) => PENDING_STATUSES.has(j.status)).length;
  const completedCount = jobs.filter((j) => j.status === "completed").length;
  const closedCount = jobs.filter((j) => CLOSED_STATUSES.has(j.status)).length;
  const videos = library?.videos ?? [];
  const ledger = library?.ledger ?? [];

  return (
    <PublicPageLayout title="Mon espace" subtitle={`Connecté : ${user.email ?? ""}`}>
      {account?.billing_blocked && (
        <p role="status" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Compte bloqué suite à un remboursement ou une contestation
          {account.billing_block_reason ? ` (${account.billing_block_reason})` : ""}. Contactez le support pour le débloquer.
        </p>
      )}

      <section aria-labelledby="credits-title" className="space-y-3">
        <h2 id="credits-title" className="font-display text-lg font-semibold">Mes crédits</h2>
        {overviewLoading ? (
          <p className="text-muted-foreground">Chargement…</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Crédits vidéo disponibles" value={account?.video_credits ?? 0} hint="1 crédit = 1 vidéo de 15 s max" highlight />
            <Stat label="Crédits réservés" value={account?.reserved_video_credits ?? 0} hint="Bloqués par des demandes en cours" />
            <Stat label="Crédits d'essai" value={account?.trial_credits ?? 0} hint="Jamais débités pour le Studio" />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Link to="/" className="rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground">
            Créer une vidéo
          </Link>
          <Link to="/pricing" className="rounded-full border border-border px-5 py-2 text-xs font-semibold text-foreground transition hover:border-primary">
            {SALES_OPEN ? "Acheter des crédits" : "Voir les tarifs"}
          </Link>
        </div>
      </section>

      <section aria-labelledby="requests-title" className="space-y-3">
        <h2 id="requests-title" className="font-display text-lg font-semibold">Mes demandes récentes</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="En cours" value={pendingCount} />
          <Stat label="Terminées" value={completedCount} />
          <Stat label="Refusées ou en échec" value={closedCount} />
        </div>
        {!jobs.length ? (
          <p className="text-xs text-muted-foreground">
            Aucune demande pour l'instant. Rédigez votre texte dans le Studio pour créer votre première vidéo.
          </p>
        ) : (
          <ul className="space-y-2">
            {jobs.map((job) => (
              <li key={job.id} className="rounded-xl border border-border bg-card px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground">{formatDateFr(job.created_at)}</span>
                  <strong className={job.status === "completed" ? "text-primary" : "text-foreground"}>
                    {JOB_STATUS_LABELS[job.status] ?? job.status}
                  </strong>
                </div>
                <p className="mt-1.5 line-clamp-2 text-foreground">{job.script_text || job.prompt}</p>
                <p className="mt-1 text-muted-foreground">
                  {job.aspect_ratio} · {job.duration_seconds} s
                  {backdropLabel(job.backdrop_key) ? ` · ${backdropLabel(job.backdrop_key)}` : ""}
                </p>
                {job.failure_reason && CLOSED_STATUSES.has(job.status) && (
                  <p className="mt-1 text-destructive">Motif : {job.failure_reason}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="library-title" className="space-y-3">
        <h2 id="library-title" className="font-display text-lg font-semibold">Ma bibliothèque</h2>
        {libraryLoading ? (
          <p className="text-muted-foreground">Chargement…</p>
        ) : !videos.length ? (
          <p className="text-xs text-muted-foreground">
            Aucune vidéo terminée pour l'instant. Vos vidéos apparaîtront ici après approbation et rendu.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {videos.map((video) => {
              const url = safeHttpsUrl(video.output_url);
              const text = video.script_text || video.prompt;
              return (
                <li key={video.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-xs">
                  {url ? (
                    <video
                      src={url}
                      controls
                      preload="metadata"
                      className={`w-full rounded-lg bg-black ${video.aspect_ratio === "9:16" ? "mx-auto aspect-[9/16] max-h-80" : "aspect-video"}`}
                    />
                  ) : (
                    <p className="rounded-lg border border-dashed border-border p-4 text-center text-muted-foreground">
                      Fichier vidéo pas encore disponible.
                    </p>
                  )}
                  <p className="line-clamp-3 text-foreground">{text}</p>
                  <p className="text-muted-foreground">
                    {formatDateFr(video.created_at)} · {video.aspect_ratio} · {video.duration_seconds} s
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {url && (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-full bg-primary px-3.5 py-1.5 font-semibold text-primary-foreground"
                      >
                        Ouvrir / télécharger
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void copyScript(video.id, text)}
                      className="rounded-full border border-border px-3.5 py-1.5 text-foreground transition hover:border-primary"
                    >
                      {copiedId === video.id ? "Texte copié" : "Copier le texte"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="ledger-title" className="space-y-3">
        <h2 id="ledger-title" className="font-display text-lg font-semibold">Historique des crédits</h2>
        {!ledger.length ? (
          <p className="text-xs text-muted-foreground">Aucun mouvement de crédits pour l'instant.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-card text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Opération</th>
                  <th className="px-3 py-2 font-medium">Compte</th>
                  <th className="px-3 py-2 text-right font-medium">Mouvement</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((entry) => (
                  <tr key={entry.id} className="border-t border-border">
                    <td className="px-3 py-2 text-muted-foreground">{formatDateFr(entry.created_at)}</td>
                    <td className="px-3 py-2">{LEDGER_KIND_LABELS[entry.kind] ?? entry.kind}</td>
                    <td className="px-3 py-2 text-muted-foreground">{LEDGER_BUCKET_LABELS[entry.bucket] ?? entry.bucket}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${entry.delta >= 0 ? "text-primary" : "text-foreground"}`}>
                      {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="orders-title" className="space-y-3">
        <h2 id="orders-title" className="font-display text-lg font-semibold">Mes commandes</h2>
        {!orders.length ? (
          <p className="text-xs text-muted-foreground">Aucune commande pour l'instant.</p>
        ) : (
          <ul className="space-y-2">
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs">
                <span>
                  <strong>Pack {getPackDefinitionBySku(order.sku)?.name ?? order.sku}</strong> · {order.credits_to_grant} crédit
                  {order.credits_to_grant > 1 ? "s" : ""} · {formatUsdCents(order.amount_cents)} HT
                </span>
                <span className="text-muted-foreground">
                  {formatDateFr(order.created_at)} · {ORDER_STATUS_LABELS[order.status] ?? order.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Une question ? Consultez l'<Link to="/help" className="underline hover:text-foreground">aide</Link> ou{" "}
        <Link to="/contact" className="underline hover:text-foreground">contactez le support</Link>.
      </p>
    </PublicPageLayout>
  );
}

function Stat({ label, value, hint, highlight }: { label: string; value: number; hint?: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border bg-card p-4 ${highlight ? "border-primary/50" : "border-border"}`}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 font-display text-2xl font-bold ${highlight ? "text-primary" : "text-foreground"}`}>{value}</p>
      {hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
