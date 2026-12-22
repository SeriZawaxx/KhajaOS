import type { Handler } from "@netlify/functions";
import { Actions } from "../../server/actions";
import { db } from "../../server/db";
import type { Ctx } from "../../server/runtime";

// Uploaded menu images are returned as data URLs and stored on the item row,
// so no separate object storage is required for the export to work.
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

export const handler: Handler = async (event) => {
  const json = (statusCode: number, body: unknown) => ({
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  let payload: { action?: string; args?: Record<string, unknown> };
  try {
    payload = JSON.parse(event.body ?? "{}");
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }
  const def = payload.action ? (Actions as Record<string, (typeof Actions)[keyof typeof Actions]>)[payload.action] : undefined;
  if (!def) return json(404, { error: `Unknown action: ${payload.action ?? ""}` });
  try {
    const ctx = makeCtx();
    // Idempotent first-run seed: plans + demo restaurants on a fresh database.
    if (!seeded) {
      seeded = true;
      try { await Actions.seedDemo?.handler(ctx, {}); } catch { /* already seeded */ }
    }
    const args = def.request.parse(payload.args ?? {});
    const result = await def.handler(ctx, args);
    return json(200, { result });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Something went wrong";
    return json(400, { error: message });
  }
};
