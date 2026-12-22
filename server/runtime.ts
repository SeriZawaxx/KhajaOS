import type { z } from "zod";
import type { Db } from "./db.js";

export interface Ctx {
  db: <T>() => Db;
  viewer?: { isOwner: boolean };
  invalidateQueries: () => void;
  blobs: {
    put: (key: string, bytes: Uint8Array, opts: { contentType: string }) => Promise<void>;
    getUrl: (key: string) => Promise<string>;
  };
}

export interface ActionDef {
  description: string;
  request: z.ZodType;
  response: z.ZodType;
  handler: (ctx: Ctx, args: any) => Promise<unknown>;
}
export type ActionsModule = Record<string, ActionDef>;
export function defineAction(def: ActionDef): ActionDef {
  return def;
}
