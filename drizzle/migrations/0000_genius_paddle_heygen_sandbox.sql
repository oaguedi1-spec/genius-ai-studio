-- 1. Roles enum and table
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- 2. Profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Users update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 3. Credit accounts (strict separation: trial_credits vs purchased_credits)
CREATE TABLE public.credit_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  purchased_credits integer NOT NULL DEFAULT 0 CHECK (purchased_credits >= 0),
  trial_credits integer NOT NULL DEFAULT 0 CHECK (trial_credits >= 0),
  reserved_credits integer NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
  billing_blocked boolean NOT NULL DEFAULT false,
  billing_block_reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.credit_accounts TO authenticated;
GRANT ALL ON public.credit_accounts TO service_role;
ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own credit account"
  ON public.credit_accounts FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

-- 4. Credit ledger (immutable audit trail)
CREATE TABLE public.credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('purchased', 'trial')),
  kind text NOT NULL CHECK (kind IN ('paddle_purchase', 'job_reserve', 'job_settle', 'job_refund', 'billing_block', 'admin_adjustment')),
  reference_type text NOT NULL,
  reference_id text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.credit_ledger TO authenticated;
GRANT ALL ON public.credit_ledger TO service_role;
ALTER TABLE public.credit_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own credit ledger"
  ON public.credit_ledger FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

CREATE INDEX credit_ledger_user_idx ON public.credit_ledger(user_id, created_at DESC);

-- 5. Paddle Sandbox orders
CREATE TABLE public.paddle_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sku text NOT NULL DEFAULT 'avatar_starter',
  paddle_price_id text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  credits_to_grant integer NOT NULL CHECK (credits_to_grant > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'refunded', 'disputed', 'cancelled')),
  paddle_transaction_id text UNIQUE,
  paddle_customer_id text,
  credited_at timestamptz,
  blocked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.paddle_orders TO authenticated;
GRANT ALL ON public.paddle_orders TO service_role;
ALTER TABLE public.paddle_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own paddle orders"
  ON public.paddle_orders FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

CREATE INDEX paddle_orders_user_idx ON public.paddle_orders(user_id, created_at DESC);

-- 6. Paddle webhook events (server-only)
CREATE TABLE public.paddle_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  paddle_transaction_id text,
  order_id uuid REFERENCES public.paddle_orders(id) ON DELETE SET NULL,
  payload jsonb NOT NULL,
  processing_status text NOT NULL DEFAULT 'processed',
  received_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.paddle_webhook_events TO service_role;
ALTER TABLE public.paddle_webhook_events ENABLE ROW LEVEL SECURITY;

-- 7. Authorized avatar assets (4 local built-in avatars + future authorized assets)
CREATE TABLE public.avatar_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  asset_key text NOT NULL,
  label text NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('local_builtin', 'uploaded_authorized')),
  consent_confirmed boolean NOT NULL DEFAULT false,
  is_authorized boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX avatar_assets_builtin_key_idx
  ON public.avatar_assets (asset_key) WHERE user_id IS NULL;
CREATE UNIQUE INDEX avatar_assets_user_key_idx
  ON public.avatar_assets (user_id, asset_key) WHERE user_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON public.avatar_assets TO authenticated;
GRANT ALL ON public.avatar_assets TO service_role;
ALTER TABLE public.avatar_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read active builtin or own assets"
  ON public.avatar_assets FOR SELECT TO authenticated
  USING (
    (user_id IS NULL AND active = true)
    OR user_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE POLICY "Read active builtin assets publicly"
  ON public.avatar_assets FOR SELECT TO anon
  USING (user_id IS NULL AND active = true AND is_authorized = true);

GRANT SELECT ON public.avatar_assets TO anon;

CREATE POLICY "Users register unauthorized uploaded assets"
  ON public.avatar_assets FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND source_type = 'uploaded_authorized'
    AND is_authorized = false
  );

CREATE POLICY "Admins manage avatar assets"
  ON public.avatar_assets FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.avatar_assets (user_id, asset_key, label, source_type, consent_confirmed, is_authorized, active)
VALUES
  (NULL, 'amina', 'Amina (avatar local)', 'local_builtin', true, true, true),
  (NULL, 'youssouf', 'Youssouf (avatar local)', 'local_builtin', true, true, true),
  (NULL, 'sara', 'Sara (avatar local)', 'local_builtin', true, true, true),
  (NULL, 'karim', 'Karim (avatar local)', 'local_builtin', true, true, true);

-- 8. Avatar IV Photo jobs (must await operator approval)
CREATE TABLE public.avatar_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  provider text NOT NULL DEFAULT 'heygen_avatar_iv_photo',
  asset_id uuid NOT NULL REFERENCES public.avatar_assets(id),
  prompt text NOT NULL,
  script_text text NOT NULL,
  aspect_ratio text NOT NULL CHECK (aspect_ratio IN ('9:16', '16:9')),
  duration_seconds integer NOT NULL CHECK (duration_seconds BETWEEN 4 AND 60),
  estimated_credits integer NOT NULL CHECK (estimated_credits > 0),
  status text NOT NULL DEFAULT 'awaiting_approval'
    CHECK (status IN ('awaiting_approval', 'approved', 'dispatching', 'processing', 'completed', 'rejected', 'failed')),
  approval_notes text,
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  rejected_by uuid REFERENCES auth.users(id),
  rejected_at timestamptz,
  provider_job_id text,
  output_url text,
  failure_reason text,
  refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);

GRANT SELECT ON public.avatar_jobs TO authenticated;
GRANT ALL ON public.avatar_jobs TO service_role;
ALTER TABLE public.avatar_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own avatar jobs"
  ON public.avatar_jobs FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

CREATE INDEX avatar_jobs_user_idx ON public.avatar_jobs(user_id, created_at DESC);
CREATE INDEX avatar_jobs_status_idx ON public.avatar_jobs(status, created_at DESC);

-- 9. Auto-create profile and credit account on auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.credit_accounts (user_id, purchased_credits, trial_credits, reserved_credits)
  VALUES (NEW.id, 0, 0, 0)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 10. Atomic Paddle credit function (idempotent, verifies price/currency/quantity/amount)
CREATE OR REPLACE FUNCTION public.credit_paddle_order(
  _event_id text,
  _event_type text,
  _order_id uuid,
  _paddle_transaction_id text,
  _paddle_customer_id text,
  _price_id text,
  _currency text,
  _quantity integer,
  _amount_cents integer,
  _payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.paddle_orders%ROWTYPE;
  v_account public.credit_accounts%ROWTYPE;
  v_new_balance integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.paddle_webhook_events WHERE event_id = _event_id) THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', true, 'credits_granted', 0);
  END IF;

  IF _paddle_transaction_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.paddle_orders WHERE paddle_transaction_id = _paddle_transaction_id
  ) THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, _order_id, _payload, 'duplicate_transaction');
    RETURN jsonb_build_object('ok', true, 'already_processed', true, 'credits_granted', 0);
  END IF;

  SELECT * INTO v_order
  FROM public.paddle_orders
  WHERE id = _order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, NULL, _payload, 'unknown_order');
    RETURN jsonb_build_object('ok', false, 'error', 'order_not_found');
  END IF;

  IF v_order.status = 'completed' OR v_order.credited_at IS NOT NULL THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, v_order.id, _payload, 'already_credited');
    RETURN jsonb_build_object('ok', true, 'already_processed', true, 'credits_granted', 0);
  END IF;

  IF v_order.status <> 'pending' THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, v_order.id, _payload, 'invalid_status');
    RETURN jsonb_build_object('ok', false, 'error', 'order_not_pending');
  END IF;

  IF v_order.paddle_price_id <> _price_id
     OR UPPER(v_order.currency) <> UPPER(_currency)
     OR v_order.quantity <> _quantity
     OR v_order.amount_cents <> _amount_cents THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, v_order.id, _payload, 'mismatch');
    RETURN jsonb_build_object('ok', false, 'error', 'order_mismatch');
  END IF;

  INSERT INTO public.credit_accounts (user_id)
  VALUES (v_order.user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_account
  FROM public.credit_accounts
  WHERE user_id = v_order.user_id
  FOR UPDATE;

  IF v_account.billing_blocked THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, v_order.id, _payload, 'account_blocked');
    RETURN jsonb_build_object('ok', false, 'error', 'account_blocked');
  END IF;

  UPDATE public.paddle_orders
  SET status = 'completed',
      paddle_transaction_id = _paddle_transaction_id,
      paddle_customer_id = _paddle_customer_id,
      credited_at = now(),
      updated_at = now()
  WHERE id = v_order.id;

  UPDATE public.credit_accounts
  SET purchased_credits = purchased_credits + v_order.credits_to_grant,
      updated_at = now()
  WHERE user_id = v_order.user_id
  RETURNING purchased_credits INTO v_new_balance;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    v_order.user_id,
    v_order.credits_to_grant,
    'purchased',
    'paddle_purchase',
    'paddle_order',
    v_order.id::text,
    'paddle_credit:' || v_order.id::text,
    jsonb_build_object(
      'paddle_transaction_id', _paddle_transaction_id,
      'price_id', _price_id,
      'amount_cents', _amount_cents,
      'currency', UPPER(_currency)
    )
  );

  INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
  VALUES (_event_id, _event_type, _paddle_transaction_id, v_order.id, _payload, 'credited');

  RETURN jsonb_build_object(
    'ok', true,
    'already_processed', false,
    'credits_granted', v_order.credits_to_grant,
    'new_balance', v_new_balance
  );
END;
$$;

-- 11. Atomic Paddle refund / dispute block
CREATE OR REPLACE FUNCTION public.block_paddle_order_dispute(
  _event_id text,
  _event_type text,
  _paddle_transaction_id text,
  _action text,
  _reason text,
  _payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.paddle_orders%ROWTYPE;
  v_next_status text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.paddle_webhook_events WHERE event_id = _event_id) THEN
    RETURN jsonb_build_object('ok', true, 'already_processed', true);
  END IF;

  SELECT * INTO v_order
  FROM public.paddle_orders
  WHERE paddle_transaction_id = _paddle_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, NULL, _payload, 'unknown_transaction');
    RETURN jsonb_build_object('ok', false, 'error', 'transaction_not_found');
  END IF;

  v_next_status := CASE WHEN COALESCE(_action, '') ILIKE '%chargeback%' THEN 'disputed' ELSE 'refunded' END;

  UPDATE public.paddle_orders
  SET status = v_next_status,
      blocked_at = COALESCE(blocked_at, now()),
      updated_at = now()
  WHERE id = v_order.id;

  INSERT INTO public.credit_accounts (user_id)
  VALUES (v_order.user_id)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.credit_accounts
  SET billing_blocked = true,
      billing_block_reason = COALESCE(NULLIF(_reason, ''), v_next_status || ':' || _paddle_transaction_id),
      updated_at = now()
  WHERE user_id = v_order.user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    v_order.user_id,
    0,
    'purchased',
    'billing_block',
    'paddle_order',
    v_order.id::text,
    'paddle_block:' || _event_id,
    jsonb_build_object('action', _action, 'paddle_transaction_id', _paddle_transaction_id, 'reason', _reason)
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
  VALUES (_event_id, _event_type, _paddle_transaction_id, v_order.id, _payload, 'blocked_' || v_next_status);

  RETURN jsonb_build_object('ok', true, 'already_processed', false, 'status', v_next_status, 'user_id', v_order.user_id);
END;
$$;

-- 12. Atomic Avatar IV Photo job reservation (NEVER spends trial_credits, deduplicated by idempotency_key)
CREATE OR REPLACE FUNCTION public.reserve_avatar_job(
  _user_id uuid,
  _idempotency_key text,
  _asset_id uuid,
  _prompt text,
  _script_text text,
  _aspect_ratio text,
  _duration_seconds integer,
  _estimated_credits integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.avatar_jobs%ROWTYPE;
  v_account public.credit_accounts%ROWTYPE;
  v_asset public.avatar_assets%ROWTYPE;
  v_job public.avatar_jobs%ROWTYPE;
BEGIN
  IF _estimated_credits <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_cost');
  END IF;

  SELECT * INTO v_existing
  FROM public.avatar_jobs
  WHERE user_id = _user_id AND idempotency_key = _idempotency_key;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'job_id', v_existing.id,
      'status', v_existing.status,
      'estimated_credits', v_existing.estimated_credits
    );
  END IF;

  INSERT INTO public.credit_accounts (user_id)
  VALUES (_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_account
  FROM public.credit_accounts
  WHERE user_id = _user_id
  FOR UPDATE;

  IF v_account.billing_blocked THEN
    RETURN jsonb_build_object('ok', false, 'error', 'billing_blocked');
  END IF;

  SELECT * INTO v_asset
  FROM public.avatar_assets
  WHERE id = _asset_id
    AND active = true
    AND is_authorized = true
    AND consent_confirmed = true
    AND (user_id IS NULL OR user_id = _user_id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'asset_not_authorized');
  END IF;

  -- Strictly purchased credits only: trial_credits are NEVER debited for paid requests
  IF v_account.purchased_credits < _estimated_credits THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'insufficient_purchased_credits',
      'purchased_credits', v_account.purchased_credits,
      'required_credits', _estimated_credits
    );
  END IF;

  INSERT INTO public.avatar_jobs (
    user_id, idempotency_key, provider, asset_id, prompt, script_text,
    aspect_ratio, duration_seconds, estimated_credits, status
  ) VALUES (
    _user_id, _idempotency_key, 'heygen_avatar_iv_photo', _asset_id, _prompt, _script_text,
    _aspect_ratio, _duration_seconds, _estimated_credits, 'awaiting_approval'
  )
  RETURNING * INTO v_job;

  UPDATE public.credit_accounts
  SET purchased_credits = purchased_credits - _estimated_credits,
      reserved_credits = reserved_credits + _estimated_credits,
      updated_at = now()
  WHERE user_id = _user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    _user_id,
    -_estimated_credits,
    'purchased',
    'job_reserve',
    'avatar_job',
    v_job.id::text,
    'job_reserve:' || v_job.id::text,
    jsonb_build_object('asset_id', _asset_id, 'duration_seconds', _duration_seconds)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'job_id', v_job.id,
    'status', v_job.status,
    'estimated_credits', v_job.estimated_credits
  );
END;
$$;

-- 13. Operator approval / rejection (admin-only, single refund on reject)
CREATE OR REPLACE FUNCTION public.decide_avatar_job(
  _admin_id uuid,
  _job_id uuid,
  _decision text,
  _notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.avatar_jobs%ROWTYPE;
  v_account public.credit_accounts%ROWTYPE;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  IF _decision NOT IN ('approve', 'reject') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_job
  FROM public.avatar_jobs
  WHERE id = _job_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'job_not_found');
  END IF;

  IF v_job.status <> 'awaiting_approval' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_status', 'status', v_job.status);
  END IF;

  SELECT * INTO v_account
  FROM public.credit_accounts
  WHERE user_id = v_job.user_id
  FOR UPDATE;

  IF _decision = 'approve' THEN
    IF v_account.billing_blocked THEN
      RETURN jsonb_build_object('ok', false, 'error', 'billing_blocked');
    END IF;

    UPDATE public.avatar_jobs
    SET status = 'approved',
        approved_by = _admin_id,
        approved_at = now(),
        approval_notes = _notes,
        updated_at = now()
    WHERE id = v_job.id;

    RETURN jsonb_build_object('ok', true, 'status', 'approved', 'job_id', v_job.id);
  END IF;

  -- Reject: refund reserved credits strictly once
  IF v_job.refunded_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_refunded');
  END IF;

  UPDATE public.avatar_jobs
  SET status = 'rejected',
      rejected_by = _admin_id,
      rejected_at = now(),
      refunded_at = now(),
      approval_notes = _notes,
      updated_at = now()
  WHERE id = v_job.id;

  UPDATE public.credit_accounts
  SET reserved_credits = GREATEST(0, reserved_credits - v_job.estimated_credits),
      purchased_credits = purchased_credits + v_job.estimated_credits,
      updated_at = now()
  WHERE user_id = v_job.user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    v_job.user_id,
    v_job.estimated_credits,
    'purchased',
    'job_refund',
    'avatar_job',
    v_job.id::text,
    'job_refund:' || v_job.id::text,
    jsonb_build_object('reason', 'operator_rejected', 'admin_id', _admin_id)
  );

  RETURN jsonb_build_object('ok', true, 'status', 'rejected', 'refunded_credits', v_job.estimated_credits, 'job_id', v_job.id);
END;
$$;

-- 14. Atomic dispatch claim (admin-only, approved -> dispatching)
CREATE OR REPLACE FUNCTION public.claim_avatar_dispatch(
  _admin_id uuid,
  _job_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.avatar_jobs%ROWTYPE;
  v_account public.credit_accounts%ROWTYPE;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_job
  FROM public.avatar_jobs
  WHERE id = _job_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'job_not_found');
  END IF;

  IF v_job.status <> 'approved' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_approved', 'status', v_job.status);
  END IF;

  SELECT * INTO v_account
  FROM public.credit_accounts
  WHERE user_id = v_job.user_id
  FOR UPDATE;

  IF v_account.billing_blocked THEN
    RETURN jsonb_build_object('ok', false, 'error', 'billing_blocked');
  END IF;

  UPDATE public.avatar_jobs
  SET status = 'dispatching',
      updated_at = now()
  WHERE id = v_job.id;

  RETURN jsonb_build_object('ok', true, 'status', 'dispatching', 'job_id', v_job.id);
END;
$$;

-- 15. Atomic job settlement (complete or fail with single refund)
CREATE OR REPLACE FUNCTION public.settle_avatar_job(
  _job_id uuid,
  _outcome text,
  _provider_job_id text DEFAULT NULL,
  _output_url text DEFAULT NULL,
  _failure_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.avatar_jobs%ROWTYPE;
BEGIN
  IF _outcome NOT IN ('completed', 'failed') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_outcome');
  END IF;

  SELECT * INTO v_job
  FROM public.avatar_jobs
  WHERE id = _job_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'job_not_found');
  END IF;

  IF v_job.status NOT IN ('dispatching', 'processing') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_status', 'status', v_job.status);
  END IF;

  IF _outcome = 'completed' THEN
    UPDATE public.avatar_jobs
    SET status = 'completed',
        provider_job_id = COALESCE(_provider_job_id, provider_job_id),
        output_url = COALESCE(_output_url, output_url),
        updated_at = now()
    WHERE id = v_job.id;

    UPDATE public.credit_accounts
    SET reserved_credits = GREATEST(0, reserved_credits - v_job.estimated_credits),
        updated_at = now()
    WHERE user_id = v_job.user_id;

    INSERT INTO public.credit_ledger (
      user_id, delta, bucket, kind, reference_type, reference_id, idempotency_key, metadata
    ) VALUES (
      v_job.user_id,
      0,
      'purchased',
      'job_settle',
      'avatar_job',
      v_job.id::text,
      'job_settle:' || v_job.id::text,
      jsonb_build_object('provider_job_id', _provider_job_id, 'settled_credits', v_job.estimated_credits)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object('ok', true, 'status', 'completed', 'job_id', v_job.id);
  END IF;

  -- Failed: refund reserved credits strictly once
  IF v_job.refunded_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already_refunded', true, 'status', 'failed');
  END IF;

  UPDATE public.avatar_jobs
  SET status = 'failed',
      provider_job_id = COALESCE(_provider_job_id, provider_job_id),
      failure_reason = _failure_reason,
      refunded_at = now(),
      updated_at = now()
  WHERE id = v_job.id;

  UPDATE public.credit_accounts
  SET reserved_credits = GREATEST(0, reserved_credits - v_job.estimated_credits),
      purchased_credits = purchased_credits + v_job.estimated_credits,
      updated_at = now()
  WHERE user_id = v_job.user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    v_job.user_id,
    v_job.estimated_credits,
    'purchased',
    'job_refund',
    'avatar_job',
    v_job.id::text,
    'job_refund:' || v_job.id::text,
    jsonb_build_object('reason', COALESCE(_failure_reason, 'provider_failed'))
  );

  RETURN jsonb_build_object('ok', true, 'status', 'failed', 'refunded_credits', v_job.estimated_credits, 'job_id', v_job.id);
END;
$$;

-- Restrict atomic mutating RPCs strictly to service_role
REVOKE ALL ON FUNCTION public.credit_paddle_order(text, text, uuid, text, text, text, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_paddle_order(text, text, uuid, text, text, text, text, integer, integer, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.block_paddle_order_dispute(text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.block_paddle_order_dispute(text, text, text, text, text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.reserve_avatar_job(uuid, text, uuid, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_avatar_job(uuid, text, uuid, text, text, text, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.decide_avatar_job(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decide_avatar_job(uuid, uuid, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.claim_avatar_dispatch(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_avatar_dispatch(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.settle_avatar_job(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_avatar_job(uuid, text, text, text, text) TO service_role;

