import { createLovableAuth } from "@lovable.dev/cloud-auth-js";
import { supabase } from "../supabase/client";

const lovableAuth = createLovableAuth();

export type LovableOAuthProvider = "google" | "apple" | "microsoft" | "lovable";

export interface LovableSignInOptions {
  redirect_uri?: string;
  extraParams?: Record<string, string>;
}

export const lovable = {
  auth: {
    signInWithOAuth: async (provider: LovableOAuthProvider, opts?: LovableSignInOptions) => {
      const authOpts: LovableSignInOptions = {};
      if (opts?.redirect_uri) authOpts.redirect_uri = opts.redirect_uri;
      if (opts?.extraParams) authOpts.extraParams = opts.extraParams;

      const result = await lovableAuth.signInWithOAuth(provider, authOpts);

      if (result.redirected) {
        return result;
      }

      if (result.error) {
        return result;
      }

      try {
        const { error } = await supabase.auth.setSession(result.tokens);
        if (error) {
          return { error };
        }
      } catch (e) {
        return { error: e instanceof Error ? e : new Error(String(e)) };
      }

      return result;
    },
  },
};