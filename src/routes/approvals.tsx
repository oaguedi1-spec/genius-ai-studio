import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { PublicPageLayout } from "@/components/SiteChrome";
import { useAuthSession } from "@/lib/supabase-auth";
import { decideAvatarJobFn, dispatchAvatarJobFn, listApprovalQueue, refreshAvatarDeliveryFn } from "@/lib/studio.functions";
import {
  HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP,
  HEYGEN_RATE_USD_PER_MINUTE,
  MAX_STUDIO_VIDEO_SECONDS,
} from "@/lib/studio-config";

export const Route = createFileRoute("/approvals")({
  head: () => ({
    meta: [
      { title: "Approbations opérateur — Genius AI Studio" },
      { name: "description", content: "File d'approbation exploitant pour les demandes Avatar IV Studio (15 s max, coût estimé $1.21/clip)." },
      { property: "og:title", content: "Approbations opérateur — Genius AI Studio" },
      { property: "og:description", content: "Validation administrateur obligatoire avant tout envoi HeyGen Avatar IV Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ApprovalsPage,
});

const STATUS_LABELS: Record<string, string> = {
  awaiting_approval: "En attente d'approbation",
  approved: "Approuvée (adaptateur HeyGen Studio OFF)",
  dispatching: "Envoi en cours",
  processing: "Traitement",
  completed: "Terminée",
  rejected: "Refusée (crédit rendu)",
  failed: "Échec (crédit rendu)",
};

function ApprovalsPage() {
  const { user, ready } = useAuthSession();
  const queryClient = useQueryClient();
  const fetchQueue = useServerFn(listApprovalQueue);
  const decideJob = useServerFn(decideAvatarJobFn);
  const dispatchJob = useServerFn(dispatchAvatarJobFn);
  const refreshDelivery = useServerFn(refreshAvatarDeliveryFn);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["approval-queue", user?.id ?? "anon"],
    queryFn: () => fetchQueue(),
    enabled: Boolean(user?.id),
  });

  const decisionMutation = useMutation({
    mutationFn: (vars: { jobId: string; decision: "approve" | "reject"; notes?: string }) =>
      decideJob({ data: vars }),
    onSuccess: (res) => {
      setFeedback(
        res.ok
          ? res.status === "rejected"
            ? `Demande refusée · ${res.refundedCredits} crédit vidéo remboursé une seule fois.`
            : "Demande approuvée. L'adaptateur HeyGen Avatar IV Studio reste bloqué (OFF)."
          : res.error,
      );
      queryClient.invalidateQueries({ queryKey: ["approval-queue"] });
      queryClient.invalidateQueries({ queryKey: ["account-overview"] });
    },
  });

  const dispatchMutation = useMutation({
    mutationFn: (jobId: string) => dispatchJob({ data: { jobId } }),
    onSuccess: (res) => {
      setFeedback(res.ok ? "Demande transmise; rendu en cours." : res.error);
      queryClient.invalidateQueries({ queryKey: ["approval-queue"] });
      queryClient.invalidateQueries({ queryKey: ["account-overview"] });
    },
  });

  const refreshMutation = useMutation({
    mutationFn: (jobId: string) => refreshDelivery({ data: { jobId } }),
    onSuccess: (res) => {
      setFeedback(res.message);
      queryClient.invalidateQueries({ queryKey: ["approval-queue"] });
      queryClient.invalidateQueries({ queryKey: ["account-overview"] });
    },
    onError: () => setFeedback("Vérification indisponible. Aucun nouveau rendu lancé."),
  });

  return (
    <PublicPageLayout
      title="Approbations opérateur"
      subtitle={`Approbation administrateur obligatoire avant tout rendu. Durée max ${MAX_STUDIO_VIDEO_SECONDS} s · coût fournisseur HeyGen estimé max : $${HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP.toFixed(2)} par clip ($${HEYGEN_RATE_USD_PER_MINUTE.toFixed(2)}/min, hors frais annexes).`}
    >
      {!ready ? (
        <p className="text-muted-foreground">Chargement de la session…</p>
      ) : !user ? (
        <div className="rounded-2xl border border-border bg-card p-6">
          <p>Connectez-vous avec un compte administrateur pour consulter et décider la file d'approbation.</p>
          <Link to="/auth" className="mt-4 inline-block rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground">
            Se connecter
          </Link>
        </div>
      ) : isLoading ? (
        <p className="text-muted-foreground">Chargement de la file…</p>
      ) : !data?.ok ? (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-sm">
          {data?.error ?? "Accès réservé à l'exploitant administrateur."}
        </div>
      ) : (
        <>
          {data.heygenLocks && (
            <section className="rounded-2xl border border-border bg-card p-5 space-y-2 text-xs">
              <p className="font-semibold text-foreground">
                Verrous HeyGen Avatar IV Studio (adaptateur OFF · coût max affiché : ${HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP.toFixed(2)}/clip à ${HEYGEN_RATE_USD_PER_MINUTE.toFixed(2)}/min hors frais annexes)
              </p>
              <ul className="space-y-1 text-muted-foreground">
                {data.heygenLocks.blockingReasons.map((reason) => (
                  <li key={reason}>• {reason}</li>
                ))}
              </ul>
            </section>
          )}

          {feedback && (
            <p role="status" className="rounded-xl border border-primary/40 bg-primary/10 p-3 text-xs text-foreground">
              {feedback}
            </p>
          )}

          {data.jobs.length === 0 ? (
            <p className="rounded-2xl border border-border bg-card p-6 text-muted-foreground">
              Aucune demande Avatar IV Studio enregistrée pour l'instant.
            </p>
          ) : (
            <div className="space-y-4">
              {data.jobs.map((job) => (
                <article key={job.id} className="rounded-2xl border border-border bg-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-foreground">
                        {job.assetLabel} · Décor : {job.backdrop_key ?? "—"} · {job.duration_seconds} s ({job.aspect_ratio})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Client : {job.requesterEmail} · {job.productPhotoCount} photo(s) produit privées
                        {job.productPhotoNames.length > 0 ? ` (${job.productPhotoNames.join(", ")})` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-base font-bold text-primary">
                        ${Number(job.estimated_provider_cost_usd ?? HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP).toFixed(2)} max · {job.estimated_credits}{" "}
                        {job.credit_unit === "video_15s" ? "crédit vidéo" : "crédits (ancien)"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        ${HEYGEN_RATE_USD_PER_MINUTE.toFixed(2)}/min hors frais annexes · {STATUS_LABELS[job.status] ?? job.status}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-foreground/90">
                    {job.script_text}{" "}
                    <span className="text-muted-foreground">(~{job.estimatedScriptSeconds} s parlées estimées)</span>
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {job.status === "awaiting_approval" && (
                      <>
                        <button
                          type="button"
                          disabled={decisionMutation.isPending}
                          onClick={() => decisionMutation.mutate({ jobId: job.id, decision: "approve" })}
                          className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                        >
                          Approuver (${Number(job.estimated_provider_cost_usd ?? HEYGEN_MAX_ESTIMATED_COST_USD_PER_CLIP).toFixed(2)} max)
                        </button>
                        <button
                          type="button"
                          disabled={decisionMutation.isPending}
                          onClick={() => decisionMutation.mutate({ jobId: job.id, decision: "reject", notes: "Refusé par l'exploitant" })}
                          className="rounded-full border border-destructive/60 px-4 py-1.5 text-xs text-destructive disabled:opacity-50"
                        >
                          Refuser et rembourser
                        </button>
                      </>
                    )}
                    {job.status === "processing" && (
                      <button type="button" disabled={refreshMutation.isPending}
                        onClick={() => refreshMutation.mutate(job.id)}
                        className="rounded-full border border-border px-4 py-1.5 text-xs text-foreground">
                        Vérifier et livrer
                      </button>
                    )}
                    {job.status === "approved" && (
                      <button
                        type="button"
                        disabled={dispatchMutation.isPending}
                        onClick={() => dispatchMutation.mutate(job.id)}
                        className="rounded-full border border-border px-4 py-1.5 text-xs text-muted-foreground"
                      >
                        Tester verrou d'envoi HeyGen Studio
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </PublicPageLayout>
  );
}
