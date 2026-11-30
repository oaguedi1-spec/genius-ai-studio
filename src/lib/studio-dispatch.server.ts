/** Persist the claim before contacting the provider. An uncertain response must never enqueue twice. */
export async function dispatchApprovedStudioJob(deps: {
  claim: () => Promise<boolean>;
  submit: () => Promise<{ ok: true; providerJobId: string } | { ok: false }>;
  markProcessing: (providerJobId: string) => Promise<boolean>;
}) {
  let claimed: boolean;
  try {
    claimed = await deps.claim();
  } catch {
    return { ok: false as const, error: "Impossible de confirmer la réservation du rendu. Vérifiez la file avant de relancer." };
  }
  if (!claimed) return { ok: false as const, error: "Demande non approuvée, bloquée ou déjà transmise." };

  try {
    const submission = await deps.submit();
    if (submission.ok && await deps.markProcessing(submission.providerJobId)) {
      return { ok: true as const, status: "processing" as const };
    }
  } catch {
    // A timeout or a failed DB write does not tell us whether the provider accepted the render.
  }
  return {
    ok: false as const,
    error: "Résultat de l’envoi incertain. Demande mise en attente de vérification; ne relancez pas le rendu.",
  };
}
