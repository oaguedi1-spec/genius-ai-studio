import { createFileRoute } from "@tanstack/react-router";
import { PublicPageLayout } from "@/components/SiteChrome";
import { OPERATOR } from "@/lib/studio-config";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    meta: [
      { title: "Politique de remboursement — Genius AI Studio" },
      { name: "description", content: "Politique de remboursement de Genius AI Studio et régime Paddle." },
      { property: "og:title", content: "Politique de remboursement — Genius AI Studio" },
      { property: "og:description", content: "Remboursements Paddle, droits légaux impératifs et recrédit automatique des demandes refusées ou échouées." },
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
      subtitle="Aucune vente n'est active actuellement. Les règles ci-dessous s'appliqueront dès l'ouverture du paiement Paddle."
    >
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">1. Paiements traités par Paddle</h2>
        <p>
          Lorsque les ventes seront ouvertes, les paiements seront traités par Paddle en tant que Merchant of Record.
          Les demandes de remboursement relèveront de la politique de remboursement Paddle disponible sur{" "}
          <a href="https://www.paddle.com/legal/refund-policy" target="_blank" rel="noopener noreferrer" className="text-primary underline">
            paddle.com/legal/refund-policy
          </a>{" "}
          et de l'assistance acheteur sur{" "}
          <a href="https://paddle.net/" target="_blank" rel="noopener noreferrer" className="text-primary underline">
            paddle.net
          </a>.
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
        <h2 className="font-display text-lg font-semibold text-foreground">3. Crédits applicatifs et contestations</h2>
        <p>
          Si une demande vidéo est refusée par l'exploitant ou échoue lors du traitement, les crédits applicatifs
          réservés sont automatiquement rendus à votre solde. En cas de remboursement monétaire ou de contestation
          bancaire confirmés par Paddle, les crédits restants du compte sont bloqués.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">4. Contact</h2>
        <p>
          Pour toute question avant ou après achat, contactez {OPERATOR.name} à{" "}
          <a href={`mailto:${OPERATOR.email}`} className="text-primary underline">{OPERATOR.email}</a>.
        </p>
      </section>
    </PublicPageLayout>
  );
}
