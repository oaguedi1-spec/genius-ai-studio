import { describe, expect, it, vi } from "vitest";
import { canStartSandboxCheckout, createSandboxTransaction } from "./paddle-checkout.server";

describe("private Paddle sandbox", () => {
  const tester = "tester-id";
  const env = { GENIUS_PADDLE_SANDBOX_ENABLED: "true", GENIUS_PADDLE_SANDBOX_TESTER_USER_ID: tester };
  const order = { id: "order-id", priceId: "pri_test" };
  const txn = "txn_" + "a".repeat(26);
  it("is off by default and only authorizes the configured tester", () => {
    expect(canStartSandboxCheckout(tester, {})).toBe(false);
    expect(canStartSandboxCheckout("other", env)).toBe(false);
    expect(canStartSandboxCheckout(tester, env)).toBe(true);
  });
  it("never sends a live key", async () => {
    const request = vi.fn<typeof fetch>();
    await expect(createSandboxTransaction("pdl_live_test", order, request)).rejects.toThrow("sandbox_key_required");
    expect(request).not.toHaveBeenCalled();
  });
  it("binds a one-item USD checkout to the server order", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: { id: txn } }, { status: 201 }));
    await expect(createSandboxTransaction("pdl_sdbx_test", order, request)).resolves.toBe(txn);
    expect(request.mock.calls[0]?.[0]).toBe("https://sandbox-api.paddle.com/transactions");
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
      items: [{ price_id: order.priceId, quantity: 1 }], currency_code: "USD",
      collection_mode: "automatic", custom_data: { order_id: order.id },
    });
  });
  it("rejects provider failure without returning an unbound transaction", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 400 }));
    await expect(createSandboxTransaction("pdl_sdbx_test", order, request)).rejects.toThrow("paddle_transaction_rejected");
  });
});
