import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasSupabaseClientConfiguration } from "@/integrations/supabase/client";
import { useAuthSession } from "@/lib/supabase-auth";

describe("public prelaunch pages without Supabase", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("resolves to a signed-out state instead of initializing a missing client", () => {
    expect(hasSupabaseClientConfiguration()).toBe(false);
    const { result } = renderHook(() => useAuthSession());
    expect(result.current).toEqual({ session: null, user: null, ready: true });
  });

  it("does not use server-only environment values in the browser", () => {
    vi.stubEnv("SUPABASE_URL", "https://project.example");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    expect(hasSupabaseClientConfiguration()).toBe(false);
  });

  it("requires a valid URL and a client key", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "not a url");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    expect(hasSupabaseClientConfiguration()).toBe(false);
    vi.stubEnv("VITE_SUPABASE_URL", "https://project.example");
    expect(hasSupabaseClientConfiguration()).toBe(true);
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_secret_test");
    expect(hasSupabaseClientConfiguration()).toBe(false);
  });
});
