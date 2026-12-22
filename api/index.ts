// NOTE: `npm run build` overwrites this file with a self-contained bundle of
// server/vercel-entry.ts (Vercel's ESM loader cannot resolve ../server/*.ts).
// This shim is the source form kept in git.
import { handleApiRequest } from "../server/http.js";

// Vercel Function — region pinned to Mumbai (bom1) in vercel.json so the
// API runs next to the Supabase database in ap-south-1 (Mumbai).
export default async function handler(req: Request): Promise<Response> {
  const raw = req.method === "POST" ? await req.text() : "";
  const { status, body } = await handleApiRequest(req.method, raw);
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
