import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";

type Entry = { data: unknown; expiresAt: number };
const g = globalThis as unknown as { __tribunaCache?: Map<string, Entry> };
const memory = (g.__tribunaCache ??= new Map());
const inflight = new Map<string, Promise<unknown>>();

/**
 * Caché en dos niveles (memoria del servidor + tabla api_cache en Neon).
 * Si la API falla, devuelve el último valor guardado aunque esté vencido.
 */
export async function cached<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const mem = memory.get(key);
  if (mem && mem.expiresAt > now) return mem.data as T;

  let stale: Entry | undefined = mem;
  try {
    const db = await getDb();
    const [row] = await db.select().from(schema.apiCache).where(sql`${schema.apiCache.key} = ${key}`);
    if (row) {
      const entry = { data: row.data, expiresAt: new Date(row.expiresAt).getTime() };
      if (entry.expiresAt > now) {
        memory.set(key, entry);
        return entry.data as T;
      }
      stale = entry;
    }
  } catch {
    // sin base de datos: seguimos solo con memoria
  }

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const p = (async () => {
    try {
      const data = await fetcher();
      const expiresAt = Date.now() + ttlSeconds * 1000;
      memory.set(key, { data, expiresAt });
      try {
        const db = await getDb();
        await db
          .insert(schema.apiCache)
          .values({ key, data: data as object, expiresAt: new Date(expiresAt) })
          .onConflictDoUpdate({ target: schema.apiCache.key, set: { data: data as object, expiresAt: new Date(expiresAt) } });
      } catch {
        /* ignorar */
      }
      return data;
    } catch (err) {
      if (stale) return stale.data as T;
      throw err;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}
