import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ROW_LIMIT = 1000;

/**
 * Admin-only, read-only operator console: customers, balances, requests, orders and
 * recent credit movements. It never changes a balance: every credit mutation stays
 * inside the service_role-only atomic database functions.
 */
export const getAdminConsole = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) {
      return { ok: false as const, error: "Accès réservé à l'exploitant administrateur." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: profiles }, { data: accounts }, { data: jobs }, { data: orders }, { data: ledger }] =
      await Promise.all([
        supabaseAdmin
          .from("profiles")
          .select("id, email, full_name, created_at")
          .order("created_at", { ascending: false })
          .limit(ROW_LIMIT),
        supabaseAdmin
          .from("credit_accounts")
          .select("user_id, video_credits, reserved_video_credits, trial_credits, billing_blocked, billing_block_reason")
          .limit(ROW_LIMIT),
        supabaseAdmin
          .from("avatar_jobs")
          .select("user_id, status, estimated_provider_cost_usd, created_at")
          .order("created_at", { ascending: false })
          .limit(ROW_LIMIT),
        supabaseAdmin
          .from("paddle_orders")
          .select("user_id, status, amount_cents, currency, credits_to_grant, created_at")
          .order("created_at", { ascending: false })
          .limit(ROW_LIMIT),
        supabaseAdmin
          .from("credit_ledger")
          .select("id, user_id, kind, bucket, delta, unit, created_at")
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

    const allProfiles = profiles ?? [];
    const allAccounts = accounts ?? [];
    const allJobs = jobs ?? [];
    const allOrders = orders ?? [];

    const accountByUser = new Map(allAccounts.map((a) => [a.user_id, a]));
    const emailById = new Map(allProfiles.map((p) => [p.id, p.email ?? p.id]));

    const jobsByStatus: Record<string, number> = {};
    const jobsByUser = new Map<string, { total: number; lastAt: string | null }>();
    let completedProviderCostUsd = 0;
    for (const job of allJobs) {
      jobsByStatus[job.status] = (jobsByStatus[job.status] ?? 0) + 1;
      if (job.status === "completed") {
        completedProviderCostUsd += Number(job.estimated_provider_cost_usd) || 0;
      }
      const entry = jobsByUser.get(job.user_id) ?? { total: 0, lastAt: null };
      entry.total += 1;
      if (!entry.lastAt || job.created_at > entry.lastAt) entry.lastAt = job.created_at;
      jobsByUser.set(job.user_id, entry);
    }

    const completedOrders = allOrders.filter((o) => o.status === "completed");
    const revenueCents = completedOrders.reduce((sum, o) => sum + (o.amount_cents ?? 0), 0);
    const creditsSold = completedOrders.reduce((sum, o) => sum + (o.credits_to_grant ?? 0), 0);

    const clients = allProfiles.map((p) => {
      const account = accountByUser.get(p.id);
      const activity = jobsByUser.get(p.id);
      return {
        id: p.id,
        email: p.email ?? "",
        fullName: p.full_name ?? "",
        createdAt: p.created_at,
        videoCredits: account?.video_credits ?? 0,
        reservedVideoCredits: account?.reserved_video_credits ?? 0,
        trialCredits: account?.trial_credits ?? 0,
        billingBlocked: account?.billing_blocked ?? false,
        billingBlockReason: account?.billing_block_reason ?? null,
        requestCount: activity?.total ?? 0,
        lastRequestAt: activity?.lastAt ?? null,
      };
    });

    return {
      ok: true as const,
      stats: {
        clients: allProfiles.length,
        activeClients: jobsByUser.size,
        blockedAccounts: allAccounts.filter((a) => a.billing_blocked).length,
        availableVideoCredits: allAccounts.reduce((sum, a) => sum + (a.video_credits ?? 0), 0),
        reservedVideoCredits: allAccounts.reduce((sum, a) => sum + (a.reserved_video_credits ?? 0), 0),
        totalRequests: allJobs.length,
        jobsByStatus,
        completedOrders: completedOrders.length,
        creditsSold,
        revenueCents,
        completedProviderCostUsd: Math.round(completedProviderCostUsd * 100) / 100,
      },
      clients,
      ledger: (ledger ?? []).map((entry) => ({
        ...entry,
        email: emailById.get(entry.user_id) ?? entry.user_id,
      })),
      rowLimit: ROW_LIMIT,
    };
  });
