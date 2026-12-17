import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";

type Entry = { data: unknown; expiresAt: number };
const g = globalThis as unknown as { __tribunaCache?: Map<string, Entry> };
const memory = (g.__tribunaCache ??= new Map());
const inflight = new Map<string, Promise<unknown>>();
const MAX_ENTRIES = 1500;

/** Guarda en memoria sin crecer sin límite: si se pasa, borra vencidos y luego los más viejos. */
function remember(key: string, entry: Entry) {
  memory.delete(key); // reinsertar al final (orden = antigüedad de escritura)
  memory.set(key, entry);
  if (memory.size <= MAX_ENTRIES) return;
  const now = Date.now();
  for (const [k, e] of memory) if (e.expiresAt <= now) memory.delete(k);
  for (const k of memory.keys()) {
    if (memory.size <= MAX_ENTRIES * 0.8) break;
    memory.delete(k);
  }
}

/** Lee un valor guardado (memoria o Neon) sin llamar a la API. */
export async function peek<T>(key: string): Promise<T | undefined> {
  const mem = memory.get(key);
  if (mem && mem.expiresAt > Date.now()) return mem.data as T;
  try {
    const db = await getDb();
    const [row] = await db.select().from(schema.apiCache).where(sql`${schema.apiCache.key} = ${key}`);
    if (row && new Date(row.expiresAt).getTime() > Date.now()) {
      remember(key, { data: row.data, expiresAt: new Date(row.expiresAt).getTime() });
      return row.data as T;
    }
  } catch {
    /* sin base de datos */
  }
  return undefined;
}

/** Guarda un valor en memoria y en Neon. */
export async function put(key: string, data: unknown, ttlSeconds: number) {
  const expiresAt = Date.now() + ttlSeconds * 1000;
  remember(key, { data, expiresAt });
  try {
    const db = await getDb();
    await db
      .insert(schema.apiCache)
      .values({ key, data: data as object, expiresAt: new Date(expiresAt) })
      .onConflictDoUpdate({ target: schema.apiCache.key, set: { data: data as object, expiresAt: new Date(expiresAt) } });
  } catch {
    /* ignorar */
  }
}

/**
 * Caché en dos niveles (memoria del servidor + tabla api_cache en Neon).
 * Si la API falla, devuelve el último valor guardado aunque esté vencido.
 * `ttlSeconds` puede depender del dato (p. ej. un partido en vivo vence antes que uno por jugar).
 */
export async function cached<T>(key: string, ttlSeconds: number | ((data: T) => number), fetcher: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const mem = memory.get(key);
  if (mem && mem.expiresAt > now) return mem.data as T;
  const running = inflight.get(key);
  if (running) return running as Promise<T>;

  let stale: Entry | undefined = mem;
  try {
    const db = await getDb();
    const [row] = await db.select().from(schema.apiCache).where(sql`${schema.apiCache.key} = ${key}`);
    if (row) {
      const entry = { data: row.data, expiresAt: new Date(row.expiresAt).getTime() };
      if (entry.expiresAt > now) {
        remember(key, entry);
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
      const ttl = typeof ttlSeconds === "function" ? ttlSeconds(data) : ttlSeconds;
      const expiresAt = Date.now() + ttl * 1000;
      remember(key, { data, expiresAt });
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
