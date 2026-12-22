import { Actions } from "./actions.js";
import { db } from "./db.js";
import type { Ctx } from "./runtime.js";

// Shared API handler used by both the Netlify Function and the Vercel
// Function (Mumbai, bom1) so KhajaOS can run on either host unchanged.
const blobStore = new Map<string, string>();
let seeded = false;

function makeCtx(): Ctx {
  return {
    db: () => db,
    // One-tap demo logins are only exposed when the operator opts in.
    viewer: { isOwner: process.env.ALLOW_DEMO_LOGINS === "true" },
    invalidateQueries: () => undefined,
    blobs: {
      put: async (key, bytes, opts) => {
        blobStore.set(key, `data:${opts.contentType};base64,${Buffer.from(bytes).toString("base64")}`);
      },
      getUrl: async (key) => blobStore.get(key) ?? "",
    },
  };
}

export async function handleApiRequest(method: string, rawBody: string): Promise<{ status: number; body: unknown }> {
  if (method !== "POST") return { status: 405, body: { error: "Method not allowed" } };
  let payload: { action?: string; args?: Record<string, unknown> };
  try {
    payload = JSON.parse(rawBody || "{}");
  } catch {
    return { status: 400, body: { error: "Invalid JSON body" } };
  }
  const def = payload.action ? (Actions as Record<string, (typeof Actions)[keyof typeof Actions]>)[payload.action] : undefined;
  if (!def) return { status: 404, body: { error: `Unknown action: ${payload.action ?? ""}` } };
  try {
    const ctx = makeCtx();
    // Idempotent first-run seed: plans + demo restaurants on a fresh database.
    if (!seeded) {
      seeded = true;
      try { await Actions.seedDemo?.handler(ctx, {}); } catch { /* already seeded */ }
    }
    const args = def.request.parse(payload.args ?? {});
    const result = await def.handler(ctx, args);
    return { status: 200, body: { result } };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Something went wrong";
    return { status: 400, body: { error: message } };
  }
}
