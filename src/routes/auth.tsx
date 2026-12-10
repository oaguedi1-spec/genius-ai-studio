import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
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

  async function handleGoogleSignIn() {
    setGoogleBusy(true);
    setMsg(null);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.redirected) return;
    setGoogleBusy(false);
    if (result.error) {
      setMsg({
        text: `Connexion Google impossible : ${result.error.message}`,
        isError: true,
      });
      return;
    }
    navigate({ to: "/", replace: true });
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
        <button
          type="button"
          disabled={busy || googleBusy}
          onClick={handleGoogleSignIn}
          className="google-signin-btn flex w-full items-center justify-center rounded-full transition disabled:opacity-50"
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0"
          >
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
            />
          </svg>
          <span>{googleBusy ? "Redirection vers Google…" : "Continuer avec Google"}</span>
        </button>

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
        <button type="submit" disabled={busy}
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