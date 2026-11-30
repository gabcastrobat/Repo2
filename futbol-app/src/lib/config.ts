/** Error de configuración del despliegue (variables de entorno que faltan). */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function isConfigError(e: unknown): e is ConfigError {
  return e instanceof Error && e.name === "ConfigError";
}

/**
 * URL de Postgres. Acepta los nombres que crean las integraciones de Vercel:
 * DATABASE_URL (Neon), POSTGRES_URL, o los mismos con prefijo (p. ej. STORAGE_DATABASE_URL).
 */
export function databaseUrl(): string | undefined {
  const env = process.env;
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.POSTGRES_URL) return env.POSTGRES_URL;
  const key = Object.keys(env)
    .sort()
    .find((k) => /_(DATABASE_URL|POSTGRES_URL)$/.test(k) && !/UNPOOLED|NON_POOLING/.test(k) && env[k]);
  return key ? env[key] : undefined;
}

/** Mensaje de la causa raíz (Drizzle envuelve el error del driver como "Failed query"). */
export function rootMessage(e: unknown): string {
  let cur: unknown = e;
  for (let i = 0; i < 5 && cur instanceof Error && cur.cause; i++) cur = cur.cause;
  return cur instanceof Error ? cur.message : String(cur);
}

export const DB_UNREACHABLE =
  "No se pudo conectar a la base de datos. Revisa en Vercel que la base Neon esté conectada a este proyecto (Storage → Connect) y haz Redeploy.";

export const isProd = () => process.env.NODE_ENV === "production";

export const MISSING_DB =
  "Falta la base de datos. En Vercel ve a Storage → crea o elige la base Neon → Connect al proyecto, y luego Deployments → ⋯ → Redeploy.";
export const MISSING_SECRET =
  "Falta AUTH_SECRET. En Vercel ve a Settings → Environment Variables, agrega AUTH_SECRET con un texto aleatorio largo y haz Redeploy.";

/** Problemas de configuración que impiden usar cuentas (vacío = todo bien). */
export function configProblems(): string[] {
  const out: string[] = [];
  if (process.env.VERCEL && !databaseUrl()) out.push(MISSING_DB);
  if (isProd() && !process.env.AUTH_SECRET) out.push(MISSING_SECRET);
  return out;
}
