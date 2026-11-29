import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createPaddleSandboxOrder } from "@/lib/studio.functions";
import { openPaddleSandboxCheckout } from "@/lib/paddle-browser";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicPageLayout } from "@/components/SiteChrome";
import { useAuthSession } from "@/lib/supabase-auth";
import {
  MAX_STUDIO_VIDEO_SECONDS,
  OPERATOR,
  STUDIO_CREDIT_PACKS,
} from "@/lib/studio-config";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Tarifs — Genius AI Studio (Packs vidéo 15 s max)" },
      {
        name: "description",
        content:
          "Achat unique HT USD, 1 crédit = 1 vidéo jusqu'à 15 s : Découverte (5 à $9.90), Créateur (10 à $18.90), Pro (25 à $45.90). Aucune vente ouverte actuellement.",
      },
      { property: "og:title", content: "Tarifs — Genius AI Studio" },
      {
        property: "og:description",
        content: "Packs achat unique HT USD : Découverte 5/$9.90, Créateur 10/$18.90, Pro 25/$45.90. Ventes fermées.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PricingPage,
});

function PricingPage() {
  const { user } = useAuthSession();
  const createOrder = useServerFn(createPaddleSandboxOrder);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const sandboxTestBuild = import.meta.env["VITE_GENIUS_PADDLE_SANDBOX_UI"] === "true";

  async function startCheckout(sku: (typeof STUDIO_CREDIT_PACKS)[number]["sku"]) {
    if (!user || !sandboxTestBuild || pending) return;
    setPending(true);
    setNotice("");
    try {
      const result = await createOrder({ data: { sku } });
      if (!result.ok) { setNotice(result.error); return; }
      await openPaddleSandboxCheckout(result.clientToken, result.transactionId);
      setNotice("Le solde est mis à jour après confirmation du paiement par Paddle.");
    } catch {
      setNotice("Le paiement de test n’a pas pu s’ouvrir.");
    } finally {
      setPending(false);
    }
  }


  return (
    <PublicPageLayout
      title="Tarifs — Packs vidéo (15 s max)"
      subtitle="Achat unique en USD hors taxes, sans abonnement ni renouvellement automatique. 1 crédit = 1 vidéo jusqu'à 15 secondes. Aucune vente n'est ouverte actuellement."
    >
      {notice && <p role="status">{notice}</p>}
      <section className="grid gap-5 md:grid-cols-3">
        {STUDIO_CREDIT_PACKS.map((pack) => (
          <article
            key={pack.sku}
            className={`flex flex-col justify-between rounded-2xl border p-5 ${
              pack.featured
                ? "border-primary bg-card shadow-glow"
                : "border-border bg-card/80"
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-foreground">{pack.name}</h2>
                {pack.featured && (
                  <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    Recommandé
                  </span>
                )}
              </div>
              <p className="mt-3 font-display text-3xl font-bold text-primary">{pack.amountUsdLabel}</p>
              <p className="text-xs text-muted-foreground">USD HT (excl. tax) · Achat unique</p>
              <p className="mt-3 text-sm font-semibold text-foreground">
                {pack.credits} crédits ({pack.credits} vidéos max {MAX_STUDIO_VIDEO_SECONDS} s)
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
                <li>• 1 crédit = 1 vidéo jusqu'à {MAX_STUDIO_VIDEO_SECONDS} s</li>
                <li>• Présentateur HeyGen Studio existant + décor prédéfini</li>
                <li>• 1 à 3 photos produit privées affichées à côté du présentateur</li>
                <li>• Approbation manuelle exploitant avant rendu</li>
              </ul>
            </div>

            <div className="mt-6 space-y-2">
              <button
                type="button"
                disabled={!sandboxTestBuild || !user || pending}
                onClick={() => void startCheckout(pack.sku)}
                className="w-full rounded-full bg-primary px-4 py-2.5 font-display text-xs font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
              >
                {!sandboxTestBuild
                  ? "Ventes non ouvertes actuellement"
                  : !user
                    ? "Connexion requise pour acheter"
                    : pending ? "Ouverture…" : `Tester ${pack.name} (${pack.amountUsdLabel} HT)`}
              </button>
              <p className="text-[11px] text-muted-foreground">
                Variable prix Sandbox : <code className="text-foreground">{pack.priceIdEnvVar}</code>
              </p>
            </div>
          </article>
        ))}
      </section>

      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/60 p-4 text-xs">
          <p className="text-muted-foreground">
            L'achat de crédits et la demande de vidéo sont réservés aux comptes connectés.
          </p>
          <Link to="/auth" className="rounded-full border border-primary px-4 py-1.5 font-semibold text-primary hover:bg-primary hover:text-primary-foreground">
            Se connecter / Créer un compte
          </Link>
        </div>
      )}

      <section className="space-y-2 rounded-xl border border-border bg-card/50 p-5 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">Ce qui est inclus (et exclu)</p>
        <p>
          Chaque crédit vidéo produit un clip de <strong>{MAX_STUDIO_VIDEO_SECONDS} secondes maximum</strong> mettant en scène un présentateur
          HeyGen Studio existant devant un décor prédéfini, avec vos 1 à 3 photos produit affichées à côté de lui et le
          texte à prononcer validé. Vos photos produit ne créent jamais un avatar et le service n'est pas un générateur
          de scènes libres.
        </p>
        <p>
          Chaque demande reste soumise à l'approbation préalable de l'exploitant ({OPERATOR.name}). En cas de refus ou
          d'échec technique, le crédit réservé est recrédité automatiquement une seule fois.
        </p>
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-card/50 p-5 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">Facturation et taxes (lors de l'ouverture des ventes)</p>
        <p>
          Une fois le paiement activé, le règlement sera traité par Paddle.com en qualité de revendeur officiel
          (Merchant of Record), incluant le calcul des taxes applicables selon le pays de l'acheteur. Tant que la
          vérification n'est pas finalisée et que les clés/prix Sandbox dédiés ne sont pas configurés, aucun paiement n'est accepté.
        </p>
      </section>
    </PublicPageLayout>
  );
}
