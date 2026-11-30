import { createFileRoute } from "@tanstack/react-router";
import { PublicPageLayout } from "@/components/SiteChrome";
import { MAX_STUDIO_VIDEO_SECONDS, OPERATOR, STUDIO_CREDIT_PACKS } from "@/lib/studio-config";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Conditions d'utilisation — Genius AI Studio" },
      { name: "description", content: "Conditions d'utilisation de Genius AI Studio exploité par Omar Abdillahi Guedi (Djibouti)." },
      { property: "og:title", content: "Conditions d'utilisation — Genius AI Studio" },
      { property: "og:description", content: "Règles d'usage, consentement des contenus, crédits applicatifs et approbation opérateur." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <PublicPageLayout
      title="Conditions d'utilisation"
      subtitle={`Service exploité par ${OPERATOR.name}, ${OPERATOR.country} (${OPERATOR.email}). Aucune vente ni génération payante n'est ouverte actuellement.`}
    >
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">1. Présentation du service</h2>
        <p>
          {OPERATOR.brand} permet de créer des vidéos promotionnelles de {MAX_STUDIO_VIDEO_SECONDS} secondes maximum
          avec un présentateur HeyGen Studio existant, 1 à 3 photos produit affichées à côté de lui, un texte à
          prononcer et un décor prédéfini (les photos produit ne créent jamais d'avatar et le service n'est pas un
          générateur de scènes). Les packs prévus en achat unique HT USD (1 crédit = 1 vidéo jusqu'à {MAX_STUDIO_VIDEO_SECONDS} s)
          sont : {STUDIO_CREDIT_PACKS.map((p) => `${p.name} (${p.credits} crédits à ${p.amountUsdLabel} HT)`).join(", ")}.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">2. Usage autorisé et consentement</h2>
        <p>
          Vous ne pouvez soumettre que des textes, logos, visuels et portraits dont vous détenez les droits et le
          consentement explicite des personnes représentées. Sont strictement interdits : usurpation d'identité,
          deepfakes non consentis, fraude, contenus illégaux, haineux ou trompeurs.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">3. Crédits applicatifs et approbation opérateur</h2>
        <p>
          Les crédits Genius sont des unités internes non transférables, sans valeur monétaire hors de l'application.
          Chaque demande payée réserve le coût affiché et attend l'approbation manuelle de l'exploitant avant tout rendu.
          En cas de refus ou d'échec technique, les crédits réservés sont recrédités automatiquement une seule fois.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">4. Disponibilité des paiements</h2>
        <p>
          Aucun achat ni paiement réel n’est disponible actuellement. Les conditions d’achat et de paiement seront
          publiées avant l’ouverture des ventes. Rien dans ces conditions ne limite les droits impératifs prévus par
          la loi applicable.
        </p>
      </section>
    </PublicPageLayout>
  );
}
