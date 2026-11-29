import { createFileRoute } from "@tanstack/react-router";
import type { Json } from "@/integrations/supabase/types";
import { parsePaddleWebhookPayload, verifyPaddleSignature } from "@/lib/paddle-webhook";

export const Route = createFileRoute("/api/public/paddle-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["PADDLE_WEBHOOK_SECRET"];
        const rawBody = await request.text();
        const signature = request.headers.get("paddle-signature");

        const sig = verifyPaddleSignature(rawBody, signature, secret);
        if (!sig.valid) {
          const status = sig.reason === "missing_secret" ? 503 : 401;
          return Response.json({ ok: false, error: sig.reason ?? "invalid_signature" }, { status });
        }

        let json: unknown;
        try {
          json = JSON.parse(rawBody);
        } catch {
          return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
        }

        const parsed = parsePaddleWebhookPayload(json, process.env);
        if (!parsed.ok) {
          return Response.json({ ok: false, error: parsed.error }, { status: 400 });
        }

        if (parsed.event.kind === "ignored") {
          return Response.json({ ok: true, ignored: true, eventType: parsed.event.eventType });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (parsed.event.kind === "transaction.completed") {
          const ev = parsed.event;
          const { data: bound, error: lookupError } = await supabaseAdmin
            .from("paddle_orders").select("checkout_transaction_id")
            .eq("id", ev.orderId).maybeSingle();
          if (lookupError) return Response.json({ ok: false, error: "order_lookup_failed" }, { status: 500 });
          if (!bound || bound.checkout_transaction_id !== ev.transactionId) {
            return Response.json({ ok: false, error: "checkout_transaction_mismatch" }, { status: 400 });
          }

          const { data, error } = await supabaseAdmin.rpc("credit_paddle_order", {
            _event_id: ev.eventId,
            _event_type: "transaction.completed",
            _order_id: ev.orderId,
            _paddle_transaction_id: ev.transactionId,
            _paddle_customer_id: ev.customerId ?? "",
            _price_id: ev.priceId,
            _currency: ev.currency,
            _quantity: ev.quantity,
            _amount_cents: ev.amountCents,
            _payload: ev.raw as Json,
          });

          if (error) {
            console.error("[paddle-webhook] credit_paddle_order failed:", error.message);
            return Response.json({ ok: false, error: "credit_rpc_failed" }, { status: 500 });
          }

          const result = data as { ok?: boolean; error?: string } | null;
          if (!result?.ok) {
            return Response.json({ ok: false, error: result?.error ?? "credit_rejected" }, { status: 400 });
          }
          return Response.json(result);
        }

        // Refund / dispute / chargeback adjustment
        const adj = parsed.event;
        const { data, error } = await supabaseAdmin.rpc("block_paddle_order_dispute", {
          _event_id: adj.eventId,
          _event_type: adj.eventType,
          _paddle_transaction_id: adj.transactionId,
          _action: adj.action,
          _reason: adj.reason,
          _payload: adj.raw as Json,
        });

        if (error) {
          console.error("[paddle-webhook] block_paddle_order_dispute failed:", error.message);
          return Response.json({ ok: false, error: "dispute_rpc_failed" }, { status: 500 });
        }

        const result = data as { ok?: boolean; error?: string } | null;
        if (!result?.ok) {
          return Response.json({ ok: false, error: result?.error ?? "dispute_rejected" }, { status: 400 });
        }
        return Response.json(result);
      },
    },
  },
});
