import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Customer "Mon espace" data: the signed-in user's finished videos and credit history.
 * Read-only and user-scoped: every query goes through the user's own Supabase client,
 * so row-level security limits results to the user's own rows.
 */
export const getMyLibraryAndHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [{ data: videos }, { data: ledger }] = await Promise.all([
      supabase
        .from("avatar_jobs")
        .select(
          "id, script_text, prompt, aspect_ratio, duration_seconds, backdrop_key, presenter_key, output_url, created_at",
        )
        .eq("user_id", userId)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("credit_ledger")
        .select("id, kind, bucket, delta, unit, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    return {
      videos: videos ?? [],
      ledger: ledger ?? [],
    };
  });
