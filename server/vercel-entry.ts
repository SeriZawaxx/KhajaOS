import { handleApiRequest } from "./http.js";

// Vercel Function — region pinned to Mumbai (bom1) in vercel.json so the
// API runs next to the Supabase database in ap-south-1 (Mumbai).
// Named GET/POST exports give us the Web Request/Response API; a default
// export would receive Node's IncomingMessage instead.
async function handler(req: Request): Promise<Response> {
  const raw = req.method === "POST" ? await req.text() : "";
  const { status, body } = await handleApiRequest(req.method, raw);
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const GET = handler;
export const POST = handler;
