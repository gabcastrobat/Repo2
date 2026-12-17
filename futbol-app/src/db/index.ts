import { sql } from "drizzle-orm";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import { ConfigError, MISSING_DB, databaseUrl } from "@/lib/config";
import * as schema from "./schema";

export type Db = NeonHttpDatabase<typeof schema>;

// DDL idempotente: permite desplegar en Vercel solo configurando DATABASE_URL.
// (Si prefieres migraciones formales: `npm run db:push`).
const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name text NOT NULL,
     email text NOT NULL UNIQUE,
     password_hash text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS favorites (
     id serial PRIMARY KEY,
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     team_id integer NOT NULL,
     team_name text NOT NULL,
     team_logo text,
     league_id integer NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS favorites_user_team ON favorites (user_id, team_id)`,
  `CREATE TABLE IF NOT EXISTS api_cache (
     key text PRIMARY KEY,
     data jsonb NOT NULL,
     expires_at timestamptz NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS predictions (
     fixture_id integer PRIMARY KEY,
     league_id integer NOT NULL,
     kickoff timestamptz NOT NULL,
     home text NOT NULL,
     away text NOT NULL,
     probs jsonb NOT NULL,
     picks jsonb NOT NULL,
     first_seen_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     result_home integer,
     result_away integer,
     status text,
     closing jsonb,
     settled_at timestamptz
   )`,
  `CREATE INDEX IF NOT EXISTS predictions_pending ON predictions (settled_at, kickoff)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
     key text PRIMARY KEY,
     count integer NOT NULL,
     reset_at timestamptz NOT NULL
   )`,
];

const globalForDb = globalThis as unknown as { __tribunaDb?: Promise<Db> };

async function connect(): Promise<Db> {
  const url = databaseUrl();
  let db: Db;

  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    db = drizzle({ client: neon(url), schema });
  } else {
    if (process.env.VERCEL) {
      throw new ConfigError(MISSING_DB);
    }
    // Desarrollo local sin Neon: Postgres embebido guardado en ./.pglite
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const client = new PGlite(process.env.PGLITE_DIR ?? "./.pglite");
    // Misma API de consultas que neon-http para todo lo que usa la app.
    db = drizzle({ client, schema }) as unknown as Db;
  }

  for (const stmt of DDL) await db.execute(sql.raw(stmt));
  return db;
}

export function getDb(): Promise<Db> {
  if (!globalForDb.__tribunaDb) {
    globalForDb.__tribunaDb = connect().catch((err) => {
      globalForDb.__tribunaDb = undefined; // reintenta en la siguiente petición
      throw err;
    });
  }
  return globalForDb.__tribunaDb;
}

export { schema };
