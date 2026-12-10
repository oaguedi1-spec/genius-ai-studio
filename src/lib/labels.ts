/** French display labels shared by the customer space and the operator console. */

export const JOB_STATUS_LABELS: Record<string, string> = {
  awaiting_approval: "En attente d'approbation",
  approved: "Approuvée",
  dispatching: "Envoi en cours",
  processing: "En cours de rendu",
  completed: "Terminée",
  rejected: "Refusée (crédit rendu)",
  failed: "Échec (crédit rendu)",
};

export const LEDGER_KIND_LABELS: Record<string, string> = {
  paddle_purchase: "Achat de crédits",
  job_reserve: "Réservation pour une vidéo",
  job_settle: "Vidéo terminée",
  job_refund: "Crédit rendu",
  billing_block: "Blocage après remboursement ou contestation",
  admin_adjustment: "Ajustement par l'exploitant",
};

export const LEDGER_BUCKET_LABELS: Record<string, string> = {
  purchased: "Crédits vidéo",
  trial: "Crédits d'essai",
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "En attente de paiement",
  completed: "Payée",
  refunded: "Remboursée",
  disputed: "Contestée",
  cancelled: "Annulée",
};

export function formatDateFr(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatUsdCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Only https links produced by the server are shown to users; anything else is ignored. */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
