<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Never trigger a real video generation while testing; stub `@/lib/video.functions` (Playwright route fulfil on the `video.functions` module request) instead of calling the AI gateway, because every real clip burns paid credits.
- Keep Lovable AI Gateway calls blocked by default on the server (`ALLOW_CLIENT_AI_GATEWAY !== 'true'` and admin-only) so customers can never spend workspace credits directly or via RPC.
- Keep all Paddle credit mutations, dispute blocks, avatar job reservations, approvals, and single refunds inside `service_role`-only atomic PostgreSQL RPCs so browsers cannot forge balances or double-credit.
- Keep HeyGen Avatar IV Studio server dispatch (`POST /v3/templates/{template_id}`) OFF by default behind `HEYGEN_STUDIO_CONFIG.providerEnabled`, `providerDurationCapVerified`, `HEYGEN_API_KEY`, and empty-by-default server presenter/template/backdrop mappings; local presenter names/portraits never prove HeyGen IDs, and product photos (1–3 private per-user uploads, no arbitrary URLs) are always side-by-side image slots, never avatars.
- Resolve Paddle Sandbox pack price IDs strictly from dedicated env vars (`PADDLE_PRICE_ID_DECOUVERTE`, `PADDLE_PRICE_ID_CREATEUR`, `PADDLE_PRICE_ID_PRO`) for the 3 validated packs (5/$9.90, 10/$18.90, 25/$45.90 HT USD, 1 credit = 1 video <= 15 s) with zero fallback to legacy prices and never reinterpret legacy balances.
