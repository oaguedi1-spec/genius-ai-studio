import { createFileRoute } from "@tanstack/react-router";
import { PublicPageLayout } from "@/components/SiteChrome";
import { OPERATOR } from "@/lib/studio-config";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — Genius AI Studio" },
      { name: "description", content: "Contacter l'exploitant de Genius AI Studio : Omar Abdillahi Guedi, Djibouti." },
      { property: "og:title", content: "Contact — Genius AI Studio" },
      { property: "og:description", content: "Support et contact exploitant de Genius AI Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <PublicPageLayout
      title="Contact & Support"
      subtitle="Pour toute question relative à Genius AI Studio, aux demandes vidéo ou à la vérification Paddle."
    >
      <section className="rounded-2xl border border-border bg-card p-6 space-y-3">
        <p><span className="text-muted-foreground">Application :</span> <strong>{OPERATOR.brand}</strong></p>
        <p><span className="text-muted-foreground">Exploitant :</span> <strong>{OPERATOR.name}</strong></p>
        <p><span className="text-muted-foreground">Localisation :</span> <strong>{OPERATOR.country}</strong></p>
        <p>
          <span className="text-muted-foreground">Support par e-mail :</span>{" "}
          <a href={`mailto:${OPERATOR.email}`} className="font-semibold text-primary underline">
            {OPERATOR.email}
          </a>
        </p>
        <p className="pt-2 text-xs text-muted-foreground">
          Statut actuel : aucune vente active et aucun rendu payant ouvert pendant la phase de préparation et de vérification.
        </p>
      </section>
    </PublicPageLayout>
  );
}
