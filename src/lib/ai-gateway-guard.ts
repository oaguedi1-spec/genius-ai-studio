/**
 * Default-deny gate for Lovable AI Gateway calls.
 * Clients cannot trigger paid Lovable AI Gateway operations directly or indirectly
 * unless explicitly enabled via server env AND invoked by a verified admin.
 */
export interface AiGatewayGuardInput {
  allowFlag: string | undefined;
  isAdmin: boolean;
}

export type AiGatewayGuardResult =
  | { allowed: true }
  | { allowed: false; code: "AI_GATEWAY_DISABLED_FOR_CLIENTS" | "AI_GATEWAY_ADMIN_ONLY"; message: string };

export function evaluateAiGatewayGuard(input: AiGatewayGuardInput): AiGatewayGuardResult {
  if (input.allowFlag !== "true") {
    return {
      allowed: false,
      code: "AI_GATEWAY_DISABLED_FOR_CLIENTS",
      message:
        "Les appels Lovable AI Gateway sont bloqués par défaut côté serveur. Aucun crédit Lovable n'est consommé.",
    };
  }
  if (!input.isAdmin) {
    return {
      allowed: false,
      code: "AI_GATEWAY_ADMIN_ONLY",
      message: "Seul l'exploitant administrateur peut déclencher ce générateur.",
    };
  }
  return { allowed: true };
}
