# Avatar IV — transformation en SaaS (plan par phases)

Le studio vidéo actuel (prompt, avatars, photos, lien, jusqu'à 15 s, téléchargement) est conservé et branché sur le nouveau système de comptes et de crédits. Rien n'est publié, aucun paiement réel n'est activé.

Note : la règle actuelle du projet dit « interface en français ». Elle sera remplacée par : anglais par défaut, français et arabe (de droite à gauche) disponibles.

## Phase 1 — Comptes, rôles, crédits (bouche le trou de sécurité)
- Connexion email + mot de passe ; inscription avec nom complet, entreprise, usage prévu, téléphone optionnel, cases de consentement obligatoires.
- Rôles `super_admin` / `customer` (table séparée) ; votre compte devient super-admin.
- Portefeuille avec historique (ledger) : chaque mouvement = utilisateur, montant, motif, référence, date, job/commande, admin.
- Jobs de génération : statut queued/processing/completed/failed, réglages, coût, ID fournisseur, erreur.
- Débit atomique côté serveur avant l'envoi au fournisseur, clé anti-doublon (double clic / retry), remboursement automatique uniquement en cas d'échec réel (écriture séparée).
- Limite de fréquence par utilisateur ; vidéos accessibles uniquement par leur propriétaire.
- Crédits d'essai configurables à l'inscription vérifiée, vidéos d'essai marquées « filigrane ».

## Phase 2 — Expérience client
- Page d'accueil Avatar IV (EN/FR/AR), cas d'usage, nouveau style sombre anthracite/indigo avec accents violet/cyan.
- Tableau de bord : crédits, vidéos récentes, statut, création rapide, bouton d'upgrade si besoin.
- Studio amélioré : objectif, plateforme, langue, durée, format 9:16 / 1:1 / 16:9, avatar, voix, sous-titres, résolution, coût affiché avant envoi.
- Bibliothèque de modèles de prompts (EN/FR/AR), « Ma bibliothèque » (télécharger, partager, réutiliser le prompt).
- Paramètres du compte (profil, langue, consentements), Aide/FAQ.

## Phase 3 — Tarifs et facturation (prête, non activée)
- Page Tarifs avec bascule mensuel / achat unique : Essai, Starter 19 $/100, Creator 49 $/300, Pro 99 $/750, packs dès 15 $ — tous modifiables par l'admin, équivalent vidéo calculé depuis les coûts réels configurés.
- Tables commandes, abonnements, événements de paiement ; couche « fournisseur de paiement » prête pour Paddle.
- Point de réception des paiements sécurisé (vérification de signature, anti-doublon) — désactivé tant que les clés ne sont pas fournies ; bandeau « Facturation en préparation ».
- Historique des commandes / factures (emplacements), entrée « Gérer la facturation ».

## Phase 4 — Console super-admin
- Indicateurs : clients, actifs, crédits vendus/consommés, coût estimé, revenu estimé, taux d'échec, activité récente.
- Clients : recherche, historique de crédits, ajout/retrait avec motif obligatoire, suspension/réactivation, jobs.
- Configuration des plans, des coûts en crédits, de l'essai gratuit, des modèles ; journal des paiements en lecture seule ; alertes.

## Phase 5 — Légal, confiance, SEO, tests
- Pages CGU, Confidentialité, Usage acceptable, Remboursement/Crédits, Contact + signalement d'abus ; mention « généré par IA ».
- Métadonnées SEO/partage, sitemap, robots, emplacements d'événements analytics.
- Tests automatisés : calcul du coût, débit/remboursement, isolation entre clients, blocage solde insuffisant, octroi admin, changement de langue ; vérification mobile. Aucune vraie vidéo générée pendant les tests.
- Rapport final : ce qui marche, ce qui attend vos clés Paddle / domaine, étapes d'activation.

## Points importants
- C'est un très gros chantier : il sera livré phase par phase, chacune vérifiée avant la suivante. Votre solde de crédits était bas ; chaque phase en consomme.
- Les prix et coûts par défaut proposés : 10 crédits pour 4–6 s, 15 pour 8–10 s, 25 pour 12–15 s, +5 avatar, +5 1080p (modifiables).

## Détails techniques
- Lovable Cloud : tables profiles, user_roles (enum app_role), wallets, credit_ledger, generation_jobs, pricing_config, plans, templates, orders, subscriptions, payment_events ; RLS propriétaire partout, admin via has_role.
- Fonction SQL `reserve_credits` (SECURITY DEFINER, verrou de ligne, idempotency_key unique) et `refund_job` ; serveur via createServerFn + requireSupabaseAuth.
- Route `/api/video/$id` vérifie le propriétaire du job. Webhook `/api/public/paddle-webhook` (HMAC, table d'événements unique).
- i18n léger maison (dictionnaires EN/FR/AR, `dir="rtl"`).
