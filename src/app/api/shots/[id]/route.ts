import { getUser } from "@/lib/auth/session";
import { forUser } from "@/lib/data/repo";

/**
 * A screenshot's bytes, for its owner only. Anyone else (or a signed-out
 * visitor) gets the same 404, so ids can't be probed. The path has no file
 * extension on purpose: the proxy only skips sign-in for paths that end in one.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/shots/[id]">) {
  const { id } = await ctx.params;
  const user = await getUser();
  const img = user ? await forUser(user.id).getShotImage(id) : undefined;
  if (!img) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(img.bytes), {
    headers: {
      "Content-Type": img.mime,
      "Content-Length": String(img.bytes.length),
      // Ids never change, so the browser can keep it, but no shared cache may.
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
