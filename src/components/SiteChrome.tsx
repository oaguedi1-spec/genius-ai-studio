import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuthSession } from "@/lib/supabase-auth";
import { getAccountOverview } from "@/lib/studio.functions";
import { OPERATOR, SALES_OPEN } from "@/lib/studio-config";

export function StatusNotice() {
  if (SALES_OPEN) return null;
  return (
    <div
      role="status"
      className="border-b border-primary/30 bg-primary/10 px-4 py-2.5 text-center text-xs text-foreground"
    >
      <strong className="font-semibold text-primary">Préparation vérification Paddle · Aucune vente active :</strong>{" "}
      les achats de crédits et les générations payantes sont actuellement fermés dans ce brouillon.
    </div>
  );
}

export function SiteHeader() {
  const { user, ready } = useAuthSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fetchOverview = useServerFn(getAccountOverview);

  const { data: overview } = useQuery({
    queryKey: ["account-overview", user?.id ?? "anon"],
    queryFn: () => fetchOverview(),
    enabled: Boolean(user?.id),
  });

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="relative z-10 border-b border-border bg-background/85 backdrop-blur">
      <StatusNotice />
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <Link to="/" className="font-display text-base font-bold tracking-wide text-foreground">
          {OPERATOR.brand}
        </Link>
        <nav aria-label="Navigation principale" className="flex flex-wrap items-center gap-4 text-sm">
          <Link to="/" className="text-muted-foreground transition hover:text-foreground [&.active]:text-primary">
            Studio
          </Link>
          <Link to="/pricing" className="text-muted-foreground transition hover:text-foreground [&.active]:text-primary">
            Tarifs
          </Link>
          {ready && user && (
            <Link to="/dashboard" className="text-muted-foreground transition hover:text-foreground [&.active]:text-primary">
              Mon espace
            </Link>
          )}
          {ready && user && overview?.isAdmin && (
            <>
              <Link to="/approvals" className="text-muted-foreground transition hover:text-foreground [&.active]:text-primary">
                Approbations
              </Link>
              <Link to="/admin" className="text-muted-foreground transition hover:text-foreground [&.active]:text-primary">
                Admin
              </Link>
            </>
          )}
          {ready && user ? (
            <div className="flex items-center gap-2.5">
              <span className="rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground">
                {overview?.account.video_credits ?? 0} crédit{(overview?.account.video_credits ?? 0) > 1 ? "s" : ""} vidéo
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition hover:border-primary hover:text-foreground"
              >
                Déconnexion
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="rounded-full border border-primary/60 px-3.5 py-1 text-xs font-medium text-primary transition hover:bg-primary hover:text-primary-foreground"
            >
              Connexion
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="relative z-10 mt-16 border-t border-border bg-card/50">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between">
        <div>
          <p className="font-semibold text-foreground">{OPERATOR.brand}</p>
          <p className="mt-1">
            Exploitant : {OPERATOR.name} · {OPERATOR.country} ·{" "}
            <a href={`mailto:${OPERATOR.email}`} className="underline hover:text-foreground">
              {OPERATOR.email}
            </a>
          </p>
        </div>
        <nav aria-label="Liens légaux" className="flex flex-wrap gap-4">
          <Link to="/" className="hover:text-foreground">Accueil</Link>
          <Link to="/pricing" className="hover:text-foreground">Tarifs</Link>
          <Link to="/help" className="hover:text-foreground">Aide</Link>
          <Link to="/terms" className="hover:text-foreground">Conditions</Link>
          <Link to="/privacy" className="hover:text-foreground">Confidentialité</Link>
          <Link to="/refunds" className="hover:text-foreground">Remboursements</Link>
          <Link to="/contact" className="hover:text-foreground">Contact</Link>
        </nav>
      </div>
    </footer>
  );
}

export function PublicPageLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-12">
        <h1 className="font-display text-3xl font-bold md:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>
        <div className="mt-8 space-y-6 text-sm leading-relaxed text-foreground/90">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}