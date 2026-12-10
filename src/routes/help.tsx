import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicPageLayout } from "@/components/SiteChrome";
import {
  CREDITS_PER_STUDIO_VIDEO,
  MAX_STUDIO_VIDEO_SECONDS,
  MIN_STUDIO_VIDEO_SECONDS,
  OPERATOR,
  PRODUCT_PHOTO_LIMITS,
  SALES_OPEN,
  STUDIO_CREDIT_PACKS,
} from "@/lib/studio-config";

export const Route = createFileRoute("/help")({
  head: () => ({
    meta: [
      { title: "Aide — Genius AI Studio" },
      { name: "description", content: "Questions fréquentes sur Genius AI Studio : crédits, approbation des demandes, photos produit, formats et support." },
      { property: "og:title", content: "Aide — Genius AI Studio" },
      { property: "og:description", content: "Comment créer une vidéo publicitaire avec Genius AI Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HelpPage,
});

function HelpPage() {
  const packsText = STUDIO_CREDIT_PACKS.map(
    (pack) => `${pack.name} : ${pack.credits} crédits pour ${pack.amountUsdLabel} HT`,
  ).join(" · ");

  const faq: { question: string; answer: React.ReactNode }[] = [
    {
      question: "Comment créer une vidéo ?",
      answer: (
        <>
          Dans le <Link to="/" className="underline">Studio</Link>, rédigez le texte que le présentateur doit prononcer,
          choisissez un présentateur et un décor, puis ajoutez de {PRODUCT_PHOTO_LIMITS.minCount} à{" "}
          {PRODUCT_PHOTO_LIMITS.maxCount} photos de votre produit. Votre demande est ensuite vérifiée par l'exploitant
          avant le rendu.
        </>
      ),
    },
    {
      question: "Combien coûte une vidéo ?",
      answer: (
        <>
          {CREDITS_PER_STUDIO_VIDEO} crédit = 1 vidéo de {MIN_STUDIO_VIDEO_SECONDS} à {MAX_STUDIO_VIDEO_SECONDS} secondes.
          Les crédits s'achètent en packs, en paiement unique et sans abonnement : {packsText}.{" "}
          {!SALES_OPEN && "Les ventes ne sont pas encore ouvertes."} Voir la page{" "}
          <Link to="/pricing" className="underline">Tarifs</Link>.
        </>
      ),
    },
    {
      question: "Pourquoi ma demande est-elle « en attente d'approbation » ?",
      answer:
        "Chaque demande est relue par l'exploitant avant le rendu, pour vérifier le texte et les photos. Le crédit est réservé pendant ce temps : il n'est pas perdu.",
    },
    {
      question: "Que se passe-t-il si ma demande est refusée ou échoue ?",
      answer: (
        <>
          Le crédit réservé vous est rendu automatiquement, une seule fois. Vous le voyez dans{" "}
          <Link to="/dashboard" className="underline">Mon espace</Link>, rubrique « Historique des crédits ». Pour les
          achats, consultez aussi la <Link to="/refunds" className="underline">politique de remboursement</Link>.
        </>
      ),
    },
    {
      question: "Mes photos produit sont-elles privées ?",
      answer:
        "Oui. Vos photos sont stockées dans un espace privé lié à votre compte. Elles s'affichent à côté du présentateur dans la vidéo et ne servent jamais à créer un avatar.",
    },
    {
      question: "Quels formats sont disponibles ?",
      answer: `Vertical 9:16 (Reels, TikTok, Stories) et horizontal 16:9 (YouTube, site web), de ${MIN_STUDIO_VIDEO_SECONDS} à ${MAX_STUDIO_VIDEO_SECONDS} secondes.`,
    },
    {
      question: "Où retrouver mes vidéos ?",
      answer: (
        <>
          Dans <Link to="/dashboard" className="underline">Mon espace</Link>, rubrique « Ma bibliothèque ». Vous pouvez y
          regarder, télécharger une vidéo terminée ou copier son texte pour le réutiliser.
        </>
      ),
    },
  ];

  return (
    <PublicPageLayout title="Aide" subtitle="Les réponses aux questions les plus fréquentes.">
      <div className="space-y-3">
        {faq.map((item) => (
          <details key={item.question} className="group rounded-2xl border border-border bg-card p-5">
            <summary className="cursor-pointer list-none font-semibold text-foreground">
              <span className="mr-2 text-primary group-open:hidden">+</span>
              <span className="mr-2 hidden text-primary group-open:inline">−</span>
              {item.question}
            </summary>
            <div className="mt-3 text-muted-foreground">{item.answer}</div>
          </details>
        ))}
      </div>
      <section className="rounded-2xl border border-border bg-card p-6">
        <p className="font-semibold text-foreground">Vous ne trouvez pas votre réponse ?</p>
        <p className="mt-1 text-muted-foreground">
          Écrivez au support :{" "}
          <a href={`mailto:${OPERATOR.email}`} className="font-semibold text-primary underline">
            {OPERATOR.email}
          </a>
        </p>
      </section>
    </PublicPageLayout>
  );
}
