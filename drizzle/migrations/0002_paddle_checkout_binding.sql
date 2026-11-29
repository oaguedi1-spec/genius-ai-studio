-- A server-created checkout transaction is bound before its ID reaches the client.
ALTER TABLE public.paddle_orders ADD COLUMN IF NOT EXISTS checkout_transaction_id text;
CREATE UNIQUE INDEX IF NOT EXISTS paddle_orders_checkout_transaction_idx
  ON public.paddle_orders (checkout_transaction_id)
  WHERE checkout_transaction_id IS NOT NULL;
