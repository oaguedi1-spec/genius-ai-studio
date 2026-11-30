import { createFileRoute } from "@tanstack/react-router";
import { PublicPageLayout } from "@/components/SiteChrome";
import { OPERATOR } from "@/lib/studio-config";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Politique de confidentialité — Genius AI Studio" },
      { name: "description", content: "Données traitées, finalités et sous-traitants de Genius AI Studio." },
      { property: "og:title", content: "Politique de confidentialité — Genius AI Studio" },
      { property: "og:description", content: "Transparence sur les données et sous-traitants de Genius AI Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <PublicPageLayout
      title="Politique de confidentialité"
      subtitle={`Responsable de traitement : ${OPERATOR.name}, ${OPERATOR.country} (${OPERATOR.email}).`}
    >
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">1. Données traitées par l'application</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Compte utilisateur : adresse e-mail, identifiant technique et nom complet si renseigné.</li>
          <li>Crédits et commandes : solde de crédits vidéo (15 s max), journal des opérations et statut des commandes Paddle.</li>
          <li>Photos produit privées : 1 à 3 images stockées dans un espace privé isolé par utilisateur (JPEG/PNG/WebP, 5 Mo max).</li>
          <li>Demandes vidéo : texte à prononcer, format, durée (max 15 s), présentateur, décor prédéfini et statut d'approbation.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">2. Finalités</h2>
        <p>
          Ces données servent uniquement à authentifier le compte, comptabiliser les crédits sans doublon, soumettre les
          demandes à l'approbation de l'exploitant, traiter les commandes et gérer les litiges ou remboursements.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">3. Sous-traitants utilisés ou prévus</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Hostinger</strong> : hébergement de l’application web.</li>
          <li><strong>Supabase</strong> : authentification, base de données et stockage privé des photos et vidéos.</li>
          <li><strong>Paddle</strong> (prévu à l'ouverture des ventes) : encaissement, taxes et gestion des remboursements.</li>
          <li><strong>HeyGen</strong> (adaptateur Avatar IV Studio désactivé actuellement) : rendu vidéo Studio par template après approbation administrateur.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-foreground">4. Vos demandes</h2>
        <p>
          Pour accéder à vos données, demander une correction ou la suppression de votre compte, écrivez à{" "}
          <a href={`mailto:${OPERATOR.email}`} className="text-primary underline">{OPERATOR.email}</a>.
        </p>
      </section>
    </PublicPageLayout>
  );
}
