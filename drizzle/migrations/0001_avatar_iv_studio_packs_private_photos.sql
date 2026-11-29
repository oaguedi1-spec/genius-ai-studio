-- 1. Private storage policies on storage.objects for bucket 'product-photos'
CREATE POLICY "Users upload own private product photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'product-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users or admins read private product photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'product-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_role(auth.uid(), 'admin')
    )
  );

CREATE POLICY "Users delete own private product photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'product-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 2. Private per-user product photo registry (forbids arbitrary URLs and cross-user paths)
CREATE TABLE public.product_photo_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_bucket text NOT NULL DEFAULT 'product-photos' CHECK (storage_bucket = 'product-photos'),
  storage_path text NOT NULL UNIQUE
    CHECK (
      storage_path LIKE (user_id::text || '/%')
      AND storage_path NOT LIKE '%..%'
      AND storage_path !~* '^https?://'
      AND storage_path !~* '^data:'
    ),
  original_filename text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, DELETE ON public.product_photo_uploads TO authenticated;
GRANT ALL ON public.product_photo_uploads TO service_role;
ALTER TABLE public.product_photo_uploads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users or admins read product photo uploads"
  ON public.product_photo_uploads FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Users insert own product photo uploads"
  ON public.product_photo_uploads FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own product photo uploads"
  ON public.product_photo_uploads FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX product_photo_uploads_user_idx ON public.product_photo_uploads(user_id, created_at DESC);

-- 3. Non-destructive additive credit columns (never reinterpret legacy balances)
ALTER TABLE public.credit_accounts
  ADD COLUMN IF NOT EXISTS video_credits integer NOT NULL DEFAULT 0 CHECK (video_credits >= 0),
  ADD COLUMN IF NOT EXISTS reserved_video_credits integer NOT NULL DEFAULT 0 CHECK (reserved_video_credits >= 0);

COMMENT ON COLUMN public.credit_accounts.purchased_credits IS 'DEPRECATED: legacy balance unit, never reinterpreted as 15s video credits';
COMMENT ON COLUMN public.credit_accounts.reserved_credits IS 'DEPRECATED: legacy reserved balance unit, never reinterpreted as 15s video credits';

ALTER TABLE public.credit_ledger
  ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'legacy_credit'
    CHECK (unit IN ('legacy_credit', 'video_15s'));

ALTER TABLE public.paddle_orders
  ADD COLUMN IF NOT EXISTS credit_unit text NOT NULL DEFAULT 'legacy_credit'
    CHECK (credit_unit IN ('legacy_credit', 'video_15s'));

-- 4. Additive Avatar IV Studio columns on avatar_jobs
ALTER TABLE public.avatar_jobs
  ADD COLUMN IF NOT EXISTS backdrop_key text,
  ADD COLUMN IF NOT EXISTS product_photo_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS estimated_provider_cost_usd numeric(8,2) NOT NULL DEFAULT 1.21,
  ADD COLUMN IF NOT EXISTS credit_unit text NOT NULL DEFAULT 'legacy_credit'
    CHECK (credit_unit IN ('legacy_credit', 'video_15s')),
  ADD COLUMN IF NOT EXISTS presenter_key text;

-- 5. Update signup trigger to initialize video_credits explicitly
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

  INSERT INTO public.credit_accounts (user_id, purchased_credits, trial_credits, reserved_credits, video_credits, reserved_video_credits)
  VALUES (NEW.id, 0, 0, 0, 0, 0)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 6. Update atomic Paddle credit RPC: credits video_credits strictly for validated packs (no legacy fallback)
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

  -- Explicitly block legacy 12 USD / 300 credits price ID
  IF _price_id = 'pri_01m8ky8036gw3mk9d3sn6sp5ms' THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, NULL, _payload, 'legacy_price_rejected');
    RETURN jsonb_build_object('ok', false, 'error', 'legacy_price_forbidden');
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

  -- Enforce validated pack SKUs and video_15s unit (zero fallback on legacy avatar_starter)
  IF v_order.credit_unit <> 'video_15s'
     OR v_order.sku NOT IN ('decouverte', 'createur', 'pro')
     OR v_order.paddle_price_id = 'pri_01m8ky8036gw3mk9d3sn6sp5ms'
     OR (v_order.sku = 'decouverte' AND (v_order.amount_cents <> 990 OR v_order.credits_to_grant <> 5))
     OR (v_order.sku = 'createur' AND (v_order.amount_cents <> 1890 OR v_order.credits_to_grant <> 10))
     OR (v_order.sku = 'pro' AND (v_order.amount_cents <> 4590 OR v_order.credits_to_grant <> 25)) THEN
    INSERT INTO public.paddle_webhook_events (event_id, event_type, paddle_transaction_id, order_id, payload, processing_status)
    VALUES (_event_id, _event_type, _paddle_transaction_id, v_order.id, _payload, 'invalid_pack_contract');
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_pack_contract');
  END IF;

  IF v_order.paddle_price_id <> _price_id
     OR UPPER(v_order.currency) <> UPPER(_currency)
     OR UPPER(_currency) <> 'USD'
     OR v_order.quantity <> _quantity
     OR _quantity <> 1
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
  SET video_credits = video_credits + v_order.credits_to_grant,
      updated_at = now()
  WHERE user_id = v_order.user_id
  RETURNING video_credits INTO v_new_balance;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, unit, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    v_order.user_id,
    v_order.credits_to_grant,
    'purchased',
    'video_15s',
    'paddle_purchase',
    'paddle_order',
    v_order.id::text,
    'paddle_credit:' || v_order.id::text,
    jsonb_build_object(
      'sku', v_order.sku,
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
    'sku', v_order.sku,
    'credits_granted', v_order.credits_to_grant,
    'new_balance', v_new_balance
  );
END;
$$;

-- 7. Atomic Avatar IV Studio job reservation (1 video_credit = 1 video max 15s, 1-3 private product photos, never trial or legacy credits)
CREATE OR REPLACE FUNCTION public.reserve_studio_avatar_job(
  _user_id uuid,
  _idempotency_key text,
  _asset_id uuid,
  _presenter_key text,
  _backdrop_key text,
  _product_photo_ids uuid[],
  _prompt text,
  _script_text text,
  _aspect_ratio text,
  _duration_seconds integer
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
  v_photo_count integer;
  v_owned_count integer;
  v_distinct_count integer;
BEGIN
  IF _duration_seconds < 4 OR _duration_seconds > 15 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'duration_out_of_range');
  END IF;

  IF _backdrop_key IS NULL OR length(trim(_backdrop_key)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_backdrop');
  END IF;

  v_photo_count := COALESCE(array_length(_product_photo_ids, 1), 0);
  IF v_photo_count < 1 OR v_photo_count > 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_product_photo_count');
  END IF;

  SELECT count(DISTINCT x) INTO v_distinct_count FROM unnest(_product_photo_ids) AS x;
  IF v_distinct_count <> v_photo_count THEN
    RETURN jsonb_build_object('ok', false, 'error', 'duplicate_product_photos');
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
      'estimated_credits', v_existing.estimated_credits,
      'estimated_provider_cost_usd', v_existing.estimated_provider_cost_usd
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
    RETURN jsonb_build_object('ok', false, 'error', 'presenter_not_authorized');
  END IF;

  -- Strictly verify every product photo belongs to this user and lives in private bucket
  SELECT count(*) INTO v_owned_count
  FROM public.product_photo_uploads
  WHERE id = ANY(_product_photo_ids)
    AND user_id = _user_id
    AND storage_bucket = 'product-photos';

  IF v_owned_count <> v_photo_count THEN
    RETURN jsonb_build_object('ok', false, 'error', 'product_photo_not_owned');
  END IF;

  -- Strictly debit video_credits (1 credit = 1 video up to 15s); never trial_credits, never legacy purchased_credits
  IF v_account.video_credits < 1 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'insufficient_video_credits',
      'video_credits', v_account.video_credits,
      'required_credits', 1
    );
  END IF;

  INSERT INTO public.avatar_jobs (
    user_id, idempotency_key, provider, asset_id, presenter_key, backdrop_key,
    product_photo_ids, prompt, script_text, aspect_ratio, duration_seconds,
    estimated_credits, estimated_provider_cost_usd, credit_unit, status
  ) VALUES (
    _user_id, _idempotency_key, 'heygen_avatar_iv_studio', _asset_id,
    COALESCE(NULLIF(trim(_presenter_key), ''), v_asset.asset_key),
    trim(_backdrop_key), _product_photo_ids, _prompt, _script_text,
    _aspect_ratio, _duration_seconds, 1, 1.21, 'video_15s', 'awaiting_approval'
  )
  RETURNING * INTO v_job;

  UPDATE public.credit_accounts
  SET video_credits = video_credits - 1,
      reserved_video_credits = reserved_video_credits + 1,
      updated_at = now()
  WHERE user_id = _user_id;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, unit, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    _user_id,
    -1,
    'purchased',
    'video_15s',
    'job_reserve',
    'avatar_job',
    v_job.id::text,
    'job_reserve:' || v_job.id::text,
    jsonb_build_object(
      'presenter_key', v_job.presenter_key,
      'backdrop_key', v_job.backdrop_key,
      'product_photo_count', v_photo_count,
      'duration_seconds', _duration_seconds,
      'estimated_provider_cost_usd', 1.21
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'job_id', v_job.id,
    'status', v_job.status,
    'estimated_credits', 1,
    'estimated_provider_cost_usd', 1.21
  );
END;
$$;

-- 8. Update operator decision RPC to refund the matching credit unit strictly once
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

  IF v_job.credit_unit = 'video_15s' THEN
    UPDATE public.credit_accounts
    SET reserved_video_credits = GREATEST(0, reserved_video_credits - v_job.estimated_credits),
        video_credits = video_credits + v_job.estimated_credits,
        updated_at = now()
    WHERE user_id = v_job.user_id;
  ELSE
    UPDATE public.credit_accounts
    SET reserved_credits = GREATEST(0, reserved_credits - v_job.estimated_credits),
        purchased_credits = purchased_credits + v_job.estimated_credits,
        updated_at = now()
    WHERE user_id = v_job.user_id;
  END IF;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, unit, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    v_job.user_id,
    v_job.estimated_credits,
    'purchased',
    v_job.credit_unit,
    'job_refund',
    'avatar_job',
    v_job.id::text,
    'job_refund:' || v_job.id::text,
    jsonb_build_object('reason', 'operator_rejected', 'admin_id', _admin_id)
  );

  RETURN jsonb_build_object('ok', true, 'status', 'rejected', 'refunded_credits', v_job.estimated_credits, 'job_id', v_job.id);
END;
$$;

-- 9. Update settlement RPC to settle/refund the matching credit unit strictly once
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

    IF v_job.credit_unit = 'video_15s' THEN
      UPDATE public.credit_accounts
      SET reserved_video_credits = GREATEST(0, reserved_video_credits - v_job.estimated_credits),
          updated_at = now()
      WHERE user_id = v_job.user_id;
    ELSE
      UPDATE public.credit_accounts
      SET reserved_credits = GREATEST(0, reserved_credits - v_job.estimated_credits),
          updated_at = now()
      WHERE user_id = v_job.user_id;
    END IF;

    INSERT INTO public.credit_ledger (
      user_id, delta, bucket, unit, kind, reference_type, reference_id, idempotency_key, metadata
    ) VALUES (
      v_job.user_id,
      0,
      'purchased',
      v_job.credit_unit,
      'job_settle',
      'avatar_job',
      v_job.id::text,
      'job_settle:' || v_job.id::text,
      jsonb_build_object('provider_job_id', _provider_job_id, 'settled_credits', v_job.estimated_credits)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object('ok', true, 'status', 'completed', 'job_id', v_job.id);
  END IF;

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

  IF v_job.credit_unit = 'video_15s' THEN
    UPDATE public.credit_accounts
    SET reserved_video_credits = GREATEST(0, reserved_video_credits - v_job.estimated_credits),
        video_credits = video_credits + v_job.estimated_credits,
        updated_at = now()
    WHERE user_id = v_job.user_id;
  ELSE
    UPDATE public.credit_accounts
    SET reserved_credits = GREATEST(0, reserved_credits - v_job.estimated_credits),
        purchased_credits = purchased_credits + v_job.estimated_credits,
        updated_at = now()
    WHERE user_id = v_job.user_id;
  END IF;

  INSERT INTO public.credit_ledger (
    user_id, delta, bucket, unit, kind, reference_type, reference_id, idempotency_key, metadata
  ) VALUES (
    v_job.user_id,
    v_job.estimated_credits,
    'purchased',
    v_job.credit_unit,
    'job_refund',
    'avatar_job',
    v_job.id::text,
    'job_refund:' || v_job.id::text,
    jsonb_build_object('reason', COALESCE(_failure_reason, 'provider_failed'))
  );

  RETURN jsonb_build_object('ok', true, 'status', 'failed', 'refunded_credits', v_job.estimated_credits, 'job_id', v_job.id);
END;
$$;

-- 10. Restrict all mutating RPCs strictly to service_role
REVOKE ALL ON FUNCTION public.credit_paddle_order(text, text, uuid, text, text, text, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_paddle_order(text, text, uuid, text, text, text, text, integer, integer, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.reserve_studio_avatar_job(uuid, text, uuid, text, text, uuid[], text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_studio_avatar_job(uuid, text, uuid, text, text, uuid[], text, text, text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.decide_avatar_job(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decide_avatar_job(uuid, uuid, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.settle_avatar_job(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_avatar_job(uuid, text, text, text, text) TO service_role;
