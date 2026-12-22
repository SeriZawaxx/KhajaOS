import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

const url = process.env.SUPABASE_DATABASE_URL;
if (!url) {
  throw new Error(
    "SUPABASE_DATABASE_URL is not set. In Netlify: Site settings -> Environment variables -> add SUPABASE_DATABASE_URL with your Supabase Transaction pooler connection string, then redeploy.",
  );
}
// Transaction pooler (port 6543) does not support prepared statements.
// max must be > 1: workspace/menu handlers fan out many queries with
// Promise.all, and a single connection serializes them all (the main
// cause of multi-second API responses). The transaction pooler handles
// the real pooling server-side.
const client = postgres(url, { prepare: false, max: 10, idle_timeout: 20, connect_timeout: 10 });
export const db = drizzle(client, { schema });
export type Db = typeof db;
