import { z } from "zod";

const TRANSACTION_ID = /^txn_[a-z0-9]{26}$/;
const resultSchema = z.object({ data: z.object({ id: z.string().regex(TRANSACTION_ID) }) });

export function canStartSandboxCheckout(userId: string, env: Record<string, string | undefined>) {
  return env["GENIUS_PADDLE_SANDBOX_ENABLED"] === "true" &&
    !!env["GENIUS_PADDLE_SANDBOX_TESTER_USER_ID"] &&
    userId === env["GENIUS_PADDLE_SANDBOX_TESTER_USER_ID"];
}

export async function createSandboxTransaction(
  apiKey: string, order: { id: string; priceId: string }, request: typeof fetch = fetch,
): Promise<string> {
  if (!apiKey.startsWith("pdl_sdbx_")) throw new Error("sandbox_key_required");
  const response = await request("https://sandbox-api.paddle.com/transactions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ price_id: order.priceId, quantity: 1 }],
      currency_code: "USD",
      collection_mode: "automatic",
      custom_data: { order_id: order.id },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 201) throw new Error("paddle_transaction_rejected");
  return resultSchema.parse(await response.json()).data.id;
}
