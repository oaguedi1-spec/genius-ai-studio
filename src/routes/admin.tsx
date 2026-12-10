import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { PublicPageLayout } from "@/components/SiteChrome";
import { useAuthSession } from "@/lib/supabase-auth";
import { getAdminConsole } from "@/lib/admin.functions";
import {
  formatDateFr,
  formatUsdCents,
  JOB_STATUS_LABELS,
  LEDGER_BUCKET_LABELS,
  LEDGER_KIND_LABELS,
} from "@/lib/labels";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Console exploitant — Genius AI Studio" },
      { name: "description", content: "Console administrateur : clients, crédits, demandes et commandes." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

const STATUS_ORDER = ["awaiting_approval", "approved", "dispatching", "processing", "completed", "rejected", "failed"];

function AdminPage() {
  const { user, ready } = useAuthSession();
  const fetchConsole = useServerFn(getAdminConsole);
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-console", user?.id ?? "anon"],
    queryFn: () => fetchConsole(),
    enabled: Boolean(user?.id),
  });

  const clients = useMemo(() => {
    if (!data?.ok) return [];
    const term = search.trim().toLowerCase();
    if (!term) return data.clients;
    return data.clients.filter(
      (c) => c.email.toLowerCase().includes(term) || c.fullName.toLowerCase().includes(term),
    );
  }, [data, search]);

  return (
    <PublicPageLayout
      title="Console exploitant"
      subtitle="Vue d'ensemble des clients, des crédits, des demandes et des commandes (lecture seule)."
    >
      {!ready ? (
        <p className="text-muted-foreground">Chargement de la session…</p>
      ) : !user ? (
        <div className="rounded-2xl border border-border bg-card p-6">
          <p>Connectez-vous avec un compte administrateur pour ouvrir la console.</p>
          <Link to="/auth" className="mt-4 inline-block rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground">
            Se connecter
          </Link>
        </div>
      ) : isLoading ? (
        <p className="text-muted-foreground">Chargement de la console…</p>
      ) : !data?.ok ? (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-sm">
          {data?.error ?? "Accès réservé à l'exploitant administrateur."}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Link to="/approvals" className="rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground">
              File d'approbation ({data.stats.jobsByStatus["awaiting_approval"] ?? 0} en attente)
            </Link>
          </div>

          <section aria-labelledby="kpi-title" className="space-y-3">
            <h2 id="kpi-title" className="font-display text-lg font-semibold">Indicateurs</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Kpi label="Clients inscrits" value={String(data.stats.clients)} />
              <Kpi label="Clients avec au moins une demande" value={String(data.stats.activeClients)} />
              <Kpi label="Comptes bloqués" value={String(data.stats.blockedAccounts)} />
              <Kpi label="Crédits vidéo disponibles (tous clients)" value={String(data.stats.availableVideoCredits)} />
              <Kpi label="Crédits réservés" value={String(data.stats.reservedVideoCredits)} />
              <Kpi label="Demandes vidéo" value={String(data.stats.totalRequests)} />
              <Kpi label="Commandes payées" value={String(data.stats.completedOrders)} />
              <Kpi label="Crédits vendus" value={String(data.stats.creditsSold)} />
              <Kpi label="Chiffre d'affaires (HT)" value={formatUsdCents(data.stats.revenueCents)} />
              <Kpi
                label="Coût fournisseur estimé (vidéos terminées)"
                value={`$${data.stats.completedProviderCostUsd.toFixed(2)}`}
              />
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {STATUS_ORDER.map((status) => (
                <span key={status} className="rounded-full border border-border bg-card px-3 py-1 text-muted-foreground">
                  {JOB_STATUS_LABELS[status] ?? status} : <strong className="text-foreground">{data.stats.jobsByStatus[status] ?? 0}</strong>
                </span>
              ))}
            </div>
          </section>

          <section aria-labelledby="clients-title" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="clients-title" className="font-display text-lg font-semibold">Clients ({clients.length})</h2>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par e-mail ou nom"
                aria-label="Rechercher un client"
                className="w-full rounded-full border border-border bg-background px-4 py-2 text-xs sm:w-64"
              />
            </div>
            {!clients.length ? (
              <p className="text-xs text-muted-foreground">Aucun client trouvé.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-card text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Client</th>
                      <th className="px-3 py-2 font-medium">Inscrit le</th>
                      <th className="px-3 py-2 text-right font-medium">Crédits</th>
                      <th className="px-3 py-2 text-right font-medium">Réservés</th>
                      <th className="px-3 py-2 text-right font-medium">Demandes</th>
                      <th className="px-3 py-2 font-medium">Dernière demande</th>
                      <th className="px-3 py-2 font-medium">État</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((client) => (
                      <tr key={client.id} className="border-t border-border">
                        <td className="px-3 py-2">
                          <p className="text-foreground">{client.fullName || "—"}</p>
                          <p className="text-muted-foreground">{client.email || client.id}</p>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">{formatDateFr(client.createdAt)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{client.videoCredits}</td>
                        <td className="px-3 py-2 text-right">{client.reservedVideoCredits}</td>
                        <td className="px-3 py-2 text-right">{client.requestCount}</td>
                        <td className="px-3 py-2 text-muted-foreground">{formatDateFr(client.lastRequestAt)}</td>
                        <td className="px-3 py-2">
                          {client.billingBlocked ? (
                            <span className="text-destructive" title={client.billingBlockReason ?? undefined}>Bloqué</span>
                          ) : (
                            <span className="text-muted-foreground">Actif</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="ledger-title" className="space-y-3">
            <h2 id="ledger-title" className="font-display text-lg font-semibold">Derniers mouvements de crédits</h2>
            {!data.ledger.length ? (
              <p className="text-xs text-muted-foreground">Aucun mouvement enregistré.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-card text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Client</th>
                      <th className="px-3 py-2 font-medium">Opération</th>
                      <th className="px-3 py-2 font-medium">Compte</th>
                      <th className="px-3 py-2 text-right font-medium">Mouvement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.ledger.map((entry) => (
                      <tr key={entry.id} className="border-t border-border">
                        <td className="px-3 py-2 text-muted-foreground">{formatDateFr(entry.created_at)}</td>
                        <td className="px-3 py-2">{entry.email}</td>
                        <td className="px-3 py-2">{LEDGER_KIND_LABELS[entry.kind] ?? entry.kind}</td>
                        <td className="px-3 py-2 text-muted-foreground">{LEDGER_BUCKET_LABELS[entry.bucket] ?? entry.bucket}</td>
                        <td className="px-3 py-2 text-right font-semibold">{entry.delta > 0 ? `+${entry.delta}` : entry.delta}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <p className="text-[11px] text-muted-foreground">
            Chiffres calculés sur les {data.rowLimit} enregistrements les plus récents de chaque table. Les crédits ne
            peuvent pas être modifiés depuis cette page.
          </p>
        </>
      )}
    </PublicPageLayout>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-xl font-bold text-foreground">{value}</p>
    </div>
  );
}
