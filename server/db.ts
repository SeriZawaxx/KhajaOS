import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.SUPABASE_DATABASE_URL;
if (!url) {
  throw new Error(
    "SUPABASE_DATABASE_URL is not set. In Netlify: Site settings -> Environment variables -> add SUPABASE_DATABASE_URL with your Supabase Transaction pooler connection string, then redeploy.",
  );
}
// Transaction pooler (port 6543) does not support prepared statements.
const client = postgres(url, { prepare: false, max: 1 });
export const db = drizzle(client, { schema });
export type Db = typeof db;
