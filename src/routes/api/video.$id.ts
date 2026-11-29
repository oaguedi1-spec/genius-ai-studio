import { createFileRoute } from "@tanstack/react-router";
import { evaluateAiGatewayGuard } from "@/lib/ai-gateway-guard";

export const Route = createFileRoute("/api/video/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const gate = evaluateAiGatewayGuard({
          allowFlag: process.env["ALLOW_CLIENT_AI_GATEWAY"],
          isAdmin: false,
        });
        if (!gate.allowed) {
          return new Response(gate.message, { status: 403 });
        }
        const dl = new URL(request.url).searchParams.get("dl");
        if (!/^[\w-]{1,200}$/.test(params.id)) return new Response("Bad id", { status: 400 });
        const { downloadVideo } = await import("@lovable.dev/ai-gateway");
        const bin = await downloadVideo(params.id);
        return bin.toResponse({
          headers: { "Content-Type": bin.contentType || "video/mp4", "Cache-Control": "private, max-age=3600", "Content-Disposition": `${dl ? "attachment" : "inline"}; filename="lumiere-${dl && /^\d+$/.test(dl) ? dl : params.id}.mp4"` },
        });
      },
    },
  },
});

