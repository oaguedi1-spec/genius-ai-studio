import { createFileRoute } from "@tanstack/react-router";
import { PublicPageLayout } from "@/components/SiteChrome";
import { OPERATOR } from "@/lib/studio-config";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    meta: [
      { title: "Politique de remboursement — Genius AI Studio" },
      { name: "description", content: "Informations sur les remboursements, les droits légaux et le recrédit des demandes vidéo." },
      { property: "og:title", content: "Politique de remboursement — Genius AI Studio" },
      { property: "og:description", content: "Droits légaux impératifs et recrédit automatique des demandes vidéo refusées ou échouées." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RefundsPage,
});

function RefundsPage() {
  return (
    <PublicPageLayout
      title="Politique de remboursement"
      subtitle="Aucun achat ni paiement réel n’est disponible actuellement."
    >
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">1. Paiements et remboursements</h2>
        <p>
          Les conditions applicables aux remboursements seront publiées avant l’ouverture des ventes. Les crédits de
          test ne correspondent pas à un paiement réel.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">2. Droits impératifs préservés</h2>
        <p>
          Rien dans cette politique ne limite ni n'exclut les droits légaux impératifs dont vous bénéficiez en vertu de
          la loi applicable dans votre pays de résidence.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">3. Recrédit des demandes vidéo</h2>
        <p>
          Si une demande vidéo est refusée par l'exploitant ou échoue lors du traitement, les crédits applicatifs
          réservés sont automatiquement recrédités une seule fois sur votre solde.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">4. Contact</h2>
        <p>
          Pour toute question au sujet de cette politique, contactez {OPERATOR.name} à{" "}
          <a href={`mailto:${OPERATOR.email}`} className="text-primary underline">{OPERATOR.email}</a>.
        </p>
      </section>
    </PublicPageLayout>
  );
}
