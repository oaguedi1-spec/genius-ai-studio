import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateAiGatewayGuard } from "./ai-gateway-guard";
import { normalizeUrl, siteName } from "./link-utils";

const imageSchema = z.object({
  data: z.string().min(10).max(3_000_000),
  mime_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

const startSchema = z.object({
  prompt: z.string().trim().min(3).max(2000),
  aspect: z.enum(["16:9", "9:16"]),
  seconds: z.number().int().min(3).max(10),
  ad: z.boolean(),
  avatar: imageSchema.nullable(),
  photos: z.array(imageSchema).max(3),
  link: z.string().trim().max(300).nullable(),
});

type Part =
  | { type: "text"; text: string }
  | { type: "image" | "video"; data: string; mime_type: string };

async function submit(input: Part[], aspect: "16:9" | "9:16", seconds: number) {
  const { generateVideo, GatewayError } = await import("@lovable.dev/ai-gateway");
  try {
    const job = await generateVideo({
      model: "google/gemini-omni-1.1-flash",
      input,
      response_format: { type: "video", aspect_ratio: aspect, duration: `${seconds}s`, resolution: "720p" },
    });
    return { ok: true as const, id: job.id };
  } catch (e) {
    if (e instanceof GatewayError) return { ok: false as const, error: friendly(e.code, e.message) };
    return { ok: false as const, error: "Une erreur inattendue est survenue." };
  }
}

async function checkClientAiGatewayAccess(context: {
  supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" | "user" }) => PromiseLike<{ data: boolean | null }> };
  userId: string;
}) {
  const allowFlag = process.env["ALLOW_CLIENT_AI_GATEWAY"];
  if (allowFlag !== "true") {
    return evaluateAiGatewayGuard({ allowFlag, isAdmin: false });
  }
  const { data: isAdmin } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  return evaluateAiGatewayGuard({ allowFlag, isAdmin: Boolean(isAdmin) });
}

export const startVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => startSchema.parse(d))
  .handler(async ({ data, context }) => {
    const gate = await checkClientAiGatewayAccess(context);
    if (!gate.allowed) {
      return { ok: false as const, error: gate.message };
    }
    const parts: Part[] = [];
    let text = data.prompt;
    if (data.ad) {
      text = `Vidéo publicitaire professionnelle, dynamique et lumineuse, qualité spot TV. ${text}`;
    }
    if (data.avatar) {
      parts.push({ type: "image", ...data.avatar });
      text += " La personne de la première image est le présentateur de la vidéo : garde exactement son visage et son apparence, elle parle face caméra avec enthousiasme.";
    }
    data.photos.forEach((p) => parts.push({ type: "image", ...p }));
    if (data.photos.length) {
      text += " Mets en valeur le ou les produits/lieux montrés dans les photos fournies, fidèles à leur apparence.";
    }
    const link = normalizeUrl(data.link);
    if (link) {
      text += ` Le site à promouvoir est ${link} (${siteName(link)}) : mentionne-le à l'oral avec enthousiasme et termine la vidéo par un appel à l'action invitant à s'y rendre pour acheter le produit.`;
    }
    parts.push({ type: "text", text });
    return submit(parts, data.aspect, data.seconds);
  });

/** Continue an existing clip to reach longer durations (up to 15 s total). */
export const extendVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().min(1).max(200),
      prompt: z.string().trim().min(3).max(2000),
      aspect: z.enum(["16:9", "9:16"]),
      seconds: z.number().int().min(3).max(10),
      link: z.string().trim().max(300).nullable(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const gate = await checkClientAiGatewayAccess(context);
    if (!gate.allowed) {
      return { ok: false as const, error: gate.message };
    }
    const { downloadVideo } = await import("@lovable.dev/ai-gateway");
    const bin = await downloadVideo(data.id);
    const bytes = new Uint8Array(await (await bin.blob()).arrayBuffer());
    let bin64 = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const link = normalizeUrl(data.link);
    const cta = link
      ? ` Termine cette dernière partie par un appel à l'action invitant à se rendre sur ${link} (${siteName(link)}).`
      : "";
    return submit(
      [
        { type: "video", data: btoa(bin64), mime_type: bin.contentType || "video/mp4" },
        { type: "text", text: `Prolonge cette vidéo de façon fluide, en continuant exactement la dernière image, même style et mêmes personnages. ${data.prompt}${cta}` },
      ],
      data.aspect,
      data.seconds,
    );
  });

export const checkVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const gate = await checkClientAiGatewayAccess(context);
    if (!gate.allowed) {
      return { status: "failed" as const, progress: 0, error: gate.message };
    }
    const { getVideo } = await import("@lovable.dev/ai-gateway");
    const job = (await getVideo(data.id)) as {
      status: "queued" | "in_progress" | "completed" | "failed";
      progress?: number;
      error?: { message: string };
    };
    return { status: job.status, progress: job.progress ?? 0, error: job.error?.message ?? null };
  });

function friendly(code: string, msg: string) {
  if (code.includes("payment")) return "Crédits IA épuisés. Rechargez votre espace de travail.";
  if (code.includes("rate")) return "Trop de demandes. Réessayez dans un instant.";
  return msg || "La génération a échoué.";
}

