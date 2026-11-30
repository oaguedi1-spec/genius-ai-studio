import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { hasSupabaseClientConfiguration, supabase } from "@/integrations/supabase/client";
import { PublicPageLayout } from "@/components/SiteChrome";
import { useAuthSession } from "@/lib/supabase-auth";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Connexion — Genius AI Studio" },
      { name: "description", content: "Connectez-vous ou créez un compte sur Genius AI Studio." },
      { property: "og:title", content: "Connexion — Genius AI Studio" },
      { property: "og:description", content: "Accédez à votre solde de crédits et à l'historique de vos demandes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { user, ready } = useAuthSession();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (ready && user) {
      navigate({ to: "/", replace: true });
    }
  }, [ready, user, navigate]);

  if (ready && !hasSupabaseClientConfiguration()) {
    return (
      <PublicPageLayout title="Connexion indisponible" subtitle="La création de comptes n’est pas encore ouverte.">
        <p role="status" className="text-sm text-muted-foreground">
          Vous pouvez consulter les tarifs et les informations du studio en attendant.
        </p>
      </PublicPageLayout>
    );
  }

  async function handleGoogleSignIn() {
    setGoogleBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth`,
      },
    });
    if (error) {
      setGoogleBusy(false);
      setMsg({
        text: `Connexion Google indisponible tant que le fournisseur OAuth Google n'est pas activé dans Supabase Auth (${error.message}).`,
        isError: true,
      });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);

    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false);
      if (error) {
        setMsg({ text: `Connexion impossible : ${error.message}`, isError: true });
      } else {
        navigate({ to: "/", replace: true });
      }
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { full_name: fullName.trim() },
      },
    });
    setBusy(false);
    if (error) {
      setMsg({ text: `Inscription impossible : ${error.message}`, isError: true });
    } else if (!data.session) {
      setMsg({ text: "Compte créé. Vérifiez votre boîte e-mail pour confirmer votre adresse avant de vous connecter.", isError: false });
    } else {
      navigate({ to: "/", replace: true });
    }
  }

  return (
    <PublicPageLayout
      title={mode === "in" ? "Connexion" : "Créer un compte"}
      subtitle="Compte connecté obligatoire pour acheter un pack, stocker vos photos produit privées et soumettre une demande Avatar IV Studio."
    >
      <div className="max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 shadow-glow">
        <div className="space-y-2">
          <button
            type="button"
            disabled={!ready || busy || googleBusy}
            onClick={handleGoogleSignIn}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background py-2.5 text-sm font-medium text-foreground transition hover:border-primary disabled:opacity-50"
          >
            {googleBusy ? "Redirection vers Google…" : "Continuer avec Google"}
          </button>
          <p className="text-[11px] text-muted-foreground">
            Configuration requise pour Google : activer le fournisseur Google OAuth dans Supabase Auth (Client ID / Secret Google Cloud et URL de redirection autorisée).
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          <span>ou par e-mail</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "up" && (
          <div>
            <label htmlFor="auth-name" className="mb-1 block text-xs uppercase tracking-wider text-muted-foreground">Nom complet</label>
            <input id="auth-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)}
              placeholder="Votre nom" className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" />
          </div>
        )}
        <div>
          <label htmlFor="auth-email" className="mb-1 block text-xs uppercase tracking-wider text-muted-foreground">E-mail</label>
          <input id="auth-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="nom@exemple.com" className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" />
        </div>
        <div>
          <label htmlFor="auth-password" className="mb-1 block text-xs uppercase tracking-wider text-muted-foreground">Mot de passe</label>
          <input id="auth-password" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="6 caractères minimum" className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" />
        </div>
        <button type="submit" disabled={!ready || busy}
          className="w-full rounded-full bg-primary py-2.5 font-display text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {busy ? "Traitement…" : mode === "in" ? "Se connecter" : "Créer mon compte"}
        </button>
        {msg && (
          <p role="alert" className={`rounded-xl p-3 text-xs ${msg.isError ? "border border-destructive/40 bg-destructive/10 text-destructive" : "border border-border bg-muted text-foreground"}`}>
            {msg.text}
          </p>
        )}
        <button type="button" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(null); }}
          className="text-xs text-primary underline">
          {mode === "in" ? "Pas encore de compte ? Créer un compte" : "Déjà un compte ? Se connecter"}
        </button>
        </form>
      </div>
    </PublicPageLayout>
  );
}
